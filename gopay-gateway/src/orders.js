import { EventEmitter } from "node:events";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { orders, payments, transaction } from "./db.js";
import { requireQrisStatic } from "./runtime.js";
import { buildDynamicQris, renderQrisDataUrl } from "./qris.js";
import { ConflictError, NotFoundError, ValidationError } from "./errors.js";
import { randomId } from "./util.js";

const log = logger.child({ mod: "orders" });

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(0);

const MAX_OFFSET_TRIES = 25;

function pickOffset(baseAmount, taken) {
  const { uniqueOffsetMin: min, uniqueOffsetMax: max } = config.order;
  const span = max - min + 1;
  if (span <= 0) return null;
  const start = Math.floor(Math.random() * span);
  for (let i = 0; i < span; i += 1) {
    const offset = min + ((start + i) % span);
    if (!taken.has(baseAmount + offset)) return offset;
  }
  return null;
}

/**
 * Amount must be unique among open orders.
 *
 * A QRIS carries no order reference visible to us at settlement time — only the
 * amount — so two open orders with the same rupiah value are indistinguishable.
 * Reserving a small offset per order is what makes attribution exact instead of
 * a guess. Clients see `amount` (what the buyer must pay) and
 * `base_amount` (what was requested).
 */
export function createOrder({
  amount,
  ref = null,
  ttlMs = config.order.defaultTtlMs,
  webhookUrl = null,
  metadata = null,
  unique = true,
}) {
  const baseAmount = Number(amount);
  if (!Number.isInteger(baseAmount) || baseAmount < 1) {
    throw new ValidationError("amount wajib bilangan bulat >= 1 (Rupiah)");
  }
  if (baseAmount > 100_000_000) {
    throw new ValidationError("amount melebihi batas wajar (Rp100.000.000)");
  }
  if (ttlMs < 30_000 || ttlMs > 24 * 3600_000) {
    throw new ValidationError("ttl harus antara 30 detik dan 24 jam");
  }
  if (ref && orders.getByRef(ref)) {
    throw new ConflictError("ref sudah dipakai order lain", { ref });
  }

  const qrisStatic = requireQrisStatic();
  const taken = new Set(orders.pendingAmounts());
  const attempts = unique ? MAX_OFFSET_TRIES : 1;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let offset = 0;
    if (unique) {
      offset = pickOffset(baseAmount, taken);
      if (offset === null) continue;
    }
    const total = baseAmount + offset;
    if (taken.has(total)) continue;

    const id = randomId("ord_", 12);
    const qrisCode = buildDynamicQris(qrisStatic, total);
    try {
      const order = orders.create({
        id,
        ref,
        baseAmount,
        uniqueOffset: offset,
        amount: total,
        qrisCode,
        webhookUrl,
        metadata,
        expiresAt: Date.now() + ttlMs,
      });
      log.info("Order dibuat", { id, amount: total, baseAmount, offset, ttlMs });
      return order;
    } catch (err) {
      // The partial unique index is the authority; a concurrent insert on the
      // same amount means we must pick again rather than trust the pre-check.
      if (String(err.message).includes("UNIQUE")) {
        taken.add(total);
        continue;
      }
      throw err;
    }
  }

  throw new ConflictError(
    "Tidak bisa mengalokasikan nominal unik untuk order ini. Coba beberapa saat lagi."
  );
}

export function getOrder(idOrRef) {
  const order = orders.get(idOrRef) ?? orders.getByRef(idOrRef);
  if (!order) throw new NotFoundError("Order tidak ditemukan");
  return order;
}

export async function withQrisImage(order) {
  if (!order) return order;
  const qrisImage = await renderQrisDataUrl(order.qrisCode);
  return { ...order, qrisImage };
}

export function cancelOrder(idOrRef, reason = "cancelled_by_client") {
  const order = getOrder(idOrRef);
  if (order.status !== "pending") {
    throw new ConflictError(`Order sudah berstatus ${order.status}`, { status: order.status });
  }
  orders.cancel(order.id, reason);
  const updated = orders.get(order.id);
  orderEvents.emit(`order:${order.id}`, updated);
  log.info("Order dibatalkan", { id: order.id, reason });
  return updated;
}

/**
 * Expire one order and notify anyone long-polling on it.
 */
export function expireOrder(id, reason = "timeout") {
  if (!orders.expire(id, reason)) return null;
  const updated = orders.get(id);
  orderEvents.emit(`order:${id}`, updated);
  log.info("Order kedaluwarsa", { id, reason });
  return updated;
}

/**
 * Sweep loop: orders past their deadline must stop reserving their amount,
 * otherwise the offset space leaks until the process restarts.
 */
export function startExpirySweeper({ intervalMs = 5_000 } = {}) {
  const tick = () => {
    try {
      const expired = orders.expireDue(200);
      if (expired.length > 0) {
        for (const id of expired) {
          const order = orders.get(id);
          if (order) orderEvents.emit(`order:${id}`, order);
        }
        log.debug("Sweeper mengekspirakan order", { count: expired.length });
      }
    } catch (err) {
      log.error("Sweeper gagal", { error: err.message });
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  tick();
  return () => clearInterval(timer);
}

/**
 * Wait for an order to reach a terminal state.
 *
 * Resolution is event-driven with a DB re-check on wake, so a payment that
 * lands between subscribe and read cannot be missed.
 */
export function waitForOrder(idOrRef, { timeoutMs = config.order.defaultTtlMs } = {}) {
  const initial = getOrder(idOrRef);
  if (initial.status !== "pending") return Promise.resolve(initial);

  return new Promise((resolve) => {
    const key = `order:${initial.id}`;
    let timer = null;

    const finish = (order) => {
      if (timer) clearTimeout(timer);
      orderEvents.off(key, onUpdate);
      resolve(order);
    };

    const onUpdate = (order) => {
      if (order.status !== "pending") finish(order);
    };

    orderEvents.on(key, onUpdate);

    // Re-read after subscribing: status may have flipped in between.
    const current = orders.get(initial.id);
    if (current && current.status !== "pending") {
      finish(current);
      return;
    }

    // Deliberately not unref'd: a waiter must be able to keep the process alive
    // until its deadline, and the timeout is bounded by the caller.
    timer = setTimeout(() => {
      const order = orders.get(initial.id) ?? initial;
      if (order.status === "pending") {
        const expired = expireOrder(order.id, "wait_timeout") ?? order;
        finish(expired);
        return;
      }
      finish(order);
    }, Math.max(1_000, timeoutMs));
  });
}

/**
 * Match an incoming settlement to an open order.
 *
 * Exact amount is authoritative because offsets make it unique. A tolerance
 * window is only consulted for orders created before offsets existed, keeping
 * the legacy contract working without ever double-crediting.
 */
function findOrderForPayment({ amount, occurredAt }) {
  const exact = transaction((conn) =>
    conn
      .prepare("SELECT * FROM orders WHERE amount = ? AND status = 'pending' ORDER BY created_at ASC LIMIT 1")
      .get(amount)
  );
  if (exact) return { orderId: exact.id, kind: "unique_amount" };

  // A settlement that arrives after the customer's window closed still belongs
  // to that order, as long as it is the only recent candidate for the amount.
  const graceStart = occurredAt - config.order.settleGraceMs;
  const recent = transaction((conn) =>
    conn
      .prepare(
        "SELECT * FROM orders WHERE amount = ? AND status IN ('expired','cancelled') AND expires_at >= ? ORDER BY expires_at DESC LIMIT 2"
      )
      .all(amount, graceStart)
  );
  if (recent.length === 1) return { orderId: recent[0].id, kind: "late_settlement" };

  return null;
}

/**
 * Record a settlement and settle its order atomically.
 * Returns null when the tx was already processed (poll overlaps are normal).
 */
export function applyPayment(tx) {
  const existing = payments.get(tx.txId);
  if (existing) return null;

  const match = findOrderForPayment(tx);
  const recorded = payments.record({
    txId: tx.txId,
    amount: tx.amount,
    occurredAt: tx.occurredAt,
    raw: tx.raw,
    orderId: match?.orderId ?? null,
    matchKind: match?.kind ?? "unmatched",
  });
  if (!recorded) return null;

  if (!match) {
    log.warn("Pembayaran tanpa order", { txId: tx.txId, amount: tx.amount });
    return { txId: tx.txId, amount: tx.amount, order: null, matchKind: "unmatched" };
  }

  const paid = orders.markPaid({
    id: match.orderId,
    txId: tx.txId,
    paidAmount: tx.amount,
    paidAt: tx.occurredAt,
  });
  const order = orders.get(match.orderId);
  if (!paid) {
    // Order flipped to another terminal state between match and update.
    log.warn("Order tidak bisa ditandai lunas", { orderId: match.orderId, txId: tx.txId });
    return { txId: tx.txId, amount: tx.amount, order, matchKind: "stale" };
  }

  log.info("Pembayaran cocok", {
    orderId: order.id,
    txId: tx.txId,
    amount: tx.amount,
    kind: match.kind,
  });
  orderEvents.emit(`order:${order.id}`, order);
  // Transport-agnostic hook: whoever cares about settlement (webhooks, metrics)
  // subscribes here instead of being called from this module.
  orderEvents.emit("payment.paid", order);
  return { txId: tx.txId, amount: tx.amount, order, matchKind: match.kind };
}

export function stats() {
  const base = orders.stats();
  return {
    ...base,
    unmatchedPayments: payments.unmatched(1000).length,
    today: orders.todayStats(),
  };
}