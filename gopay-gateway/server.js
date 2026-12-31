import express from "express";
import crypto from "node:crypto";
import { config, assertBootConfig } from "./src/config.js";
import { logger, closeLogger } from "./src/logger.js";
import {
  getDb,
  closeDb,
  orders,
  payments,
  webhooks,
  alerts,
  audit,
  apiKeys,
} from "./src/db.js";
import { ConflictError, ValidationError } from "./src/errors.js";
import { requireApiKey, seedEnvKey, fingerprint } from "./src/auth.js";
import { createRateLimiter } from "./src/ratelimit.js";
import {
  accessLog,
  asyncHandler,
  errorHandler,
  notFoundHandler,
  requestContext,
  securityHeaders,
} from "./src/http.js";
import {
  createOrder,
  getOrder,
  withQrisImage,
  cancelOrder,
  waitForOrder,
  orderEvents,
  startExpirySweeper,
  stats as orderStats,
} from "./src/orders.js";
import { inspectQris, renderQrisBuffer } from "./src/qris.js";
import { requireQrisStatic, qrisStatic } from "./src/runtime.js";
import { getGoPayClient } from "./src/gopay.js";
import { getPoller } from "./src/poller.js";
import { enqueueOrderEvent, startWebhookDispatcher, validateWebhookUrl } from "./src/webhook.js";
import { notify, formatRupiah } from "./src/notify.js";
import { clampInt, randomId } from "./src/util.js";

const log = logger.child({ mod: "server" });
const startedAt = Date.now();

assertBootConfig();
getDb();
seedEnvKey();

const app = express();
app.disable("x-powered-by");
if (config.trustProxy) app.set("trust proxy", 1);

app.use(requestContext);
app.use(securityHeaders);
app.use(accessLog);
app.use(express.json({ limit: "64kb" }));

// Health is unauthenticated but deliberately terse: it must not leak internals.
app.get("/health", (req, res) => {
  res.json({ status: "ok", uptime: Math.floor((Date.now() - startedAt) / 1000) });
});

// ============================ v1 REST API ============================
const v1 = express.Router();
v1.use(createRateLimiter({ name: "v1" }));

const readOnly = requireApiKey(["read"]);
const writable = requireApiKey(["write"]);

v1.get("/health", readOnly, (req, res) => {
  const client = getGoPayClient();
  const poller = getPoller();
  const open = alerts.open();
  res.json({
    success: true,
    data: {
      status: open.some((a) => a.level === "critical") ? "degraded" : "ok",
      uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
      upstream: client.snapshot(),
      poller: poller.snapshot(),
      alerts: open,
    },
  });
});

v1.get("/session", readOnly, asyncHandler(async (req, res) => {
  const client = getGoPayClient();
  const status = await client.tokenStatus();
  res.json({ success: true, data: status });
}));

v1.post("/session/reload", writable, asyncHandler(async (req, res) => {
  const client = getGoPayClient();
  const reloaded = client.refreshFromCache({ force: true });
  audit.write({
    actor: `api:${req.apiKeyLabel}`,
    action: "session.reload",
    detail: { reloaded },
    ip: req.ip,
  });
  res.json({
    success: true,
    data: { reloaded, message: reloaded ? "Token dimuat ulang dari cache" : "Cache tidak berubah" },
  });
}));

v1.post("/orders", writable, asyncHandler(async (req, res) => {
  const {
    amount,
    ref,
    ttl,
    ttl_ms,
    webhook_url,
    metadata,
    unique = true,
    include_image = false,
  } = req.body ?? {};

  const ttlMs = ttl_ms ?? (ttl !== undefined ? Number(ttl) * 1000 : undefined);
  let webhookUrl = null;
  if (webhook_url) {
    const check = validateWebhookUrl(webhook_url);
    if (!check.ok) throw new ValidationError(`webhook_url ditolak: ${check.reason}`);
    webhookUrl = check.url;
  }
  if (metadata && (typeof metadata !== "object" || Array.isArray(metadata))) {
    throw new ValidationError("metadata harus berupa objek");
  }
  if (metadata && JSON.stringify(metadata).length > 4096) {
    throw new ValidationError("metadata terlalu besar (maks 4KB)");
  }

  let order = createOrder({
    amount,
    ref: ref ? String(ref).slice(0, 128) : null,
    ttlMs: ttlMs ?? config.order.defaultTtlMs,
    webhookUrl,
    metadata: metadata ?? null,
    unique: unique !== false,
  });
  if (include_image) order = await withQrisImage(order);

  audit.write({
    actor: `api:${req.apiKeyLabel}`,
    action: "order.create",
    detail: { id: order.id, amount: order.amount, ref: order.ref },
    ip: req.ip,
  });

  res.status(201).json({ success: true, data: serializeOrder(order) });
}));

v1.get("/orders/:id", readOnly, asyncHandler(async (req, res) => {
  const order = getOrder(req.params.id);
  res.json({ success: true, data: serializeOrder(order) });
}));

v1.get("/orders", readOnly, asyncHandler(async (req, res) => {
  const limit = clampInt(req.query.limit, { min: 1, max: 200, fallback: 50 });
  const offset = clampInt(req.query.offset, { min: 0, max: 1_000_000, fallback: 0 });
  const status = ["pending", "paid", "expired", "cancelled", "all"].includes(req.query.status)
    ? req.query.status
    : "all";
  const search = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : undefined;
  res.json({
    success: true,
    data: {
      items: orders.list({ status, limit, offset, search }).map(serializeOrder),
      total: orders.count({ status, search }),
      limit,
      offset,
    },
  });
}));

v1.post("/orders/:id/cancel", writable, asyncHandler(async (req, res) => {
  const order = cancelOrder(req.params.id, "cancelled_by_client");
  audit.write({
    actor: `api:${req.apiKeyLabel}`,
    action: "order.cancel",
    detail: { id: order.id },
    ip: req.ip,
  });
  res.json({ success: true, data: serializeOrder(order) });
}));

v1.get("/orders/:id/qr.png", readOnly, asyncHandler(async (req, res) => {
  const order = getOrder(req.params.id);
  const width = clampInt(req.query.width, { min: 128, max: 1024, fallback: 512 });
  const png = await renderQrisBuffer(order.qrisCode, { width });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(png);
}));

v1.get("/orders/:id/wait", readOnly, asyncHandler(async (req, res) => {
  const order = getOrder(req.params.id);
  const timeout = clampInt(req.query.timeout_ms, { min: 1_000, max: 900_000, fallback: 120_000 });
  const final = await waitForOrder(order.id, { timeoutMs: timeout });
  res.json({
    success: true,
    paid: final.status === "paid",
    data: serializeOrder(final),
  });
}));

/**
 * Server-sent events: the browser holds one connection and receives the terminal
 * state instead of hammering a polling endpoint. Long-polling is still available
 * for clients that cannot consume SSE.
 */
v1.get("/orders/:id/events", readOnly, asyncHandler(async (req, res) => {
  const order = getOrder(req.params.id);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send("status", serializeOrder(order));
  if (order.status !== "pending") {
    send("done", serializeOrder(order));
    return res.end();
  }

  const key = `order:${order.id}`;
  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    orderEvents.off(key, onUpdate);
    res.end();
  };

  const onUpdate = (updated) => {
    send("status", serializeOrder(updated));
    if (updated.status !== "pending") {
      send("done", serializeOrder(updated));
      cleanup();
    }
  };

  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);
  heartbeat.unref?.();
  orderEvents.on(key, onUpdate);
  req.on("close", cleanup);
}));

v1.get("/payments", readOnly, asyncHandler(async (req, res) => {
  const limit = clampInt(req.query.limit, { min: 1, max: 200, fallback: 50 });
  const offset = clampInt(req.query.offset, { min: 0, max: 1_000_000, fallback: 0 });
  res.json({
    success: true,
    data: { items: payments.list({ limit, offset }), total: payments.count() },
  });
}));

v1.get("/stats", readOnly, asyncHandler(async (req, res) => {
  res.json({ success: true, data: orderStats() });
}));

v1.get("/webhooks", readOnly, asyncHandler(async (req, res) => {
  const limit = clampInt(req.query.limit, { min: 1, max: 200, fallback: 50 });
  res.json({
    success: true,
    data: { items: webhooks.list({ limit, status: req.query.status }), stats: webhooks.stats() },
  });
}));

v1.post("/webhooks/:id/retry", requireApiKey(["write", "admin"]), asyncHandler(async (req, res) => {
  const ok = webhooks.requeue(req.params.id);
  if (!ok) throw new ConflictError("Webhook tidak bisa diantrekan ulang (bukan status failed)");
  res.json({ success: true });
}));

// Key rotation is admin-scoped: a leaked integration key must be revocable
// without restarting the process or rebuilding .env.
v1.get("/keys", requireApiKey(["admin"]), (req, res) => {
  res.json({ success: true, data: apiKeys.list() });
});

v1.post("/keys", requireApiKey(["admin"]), asyncHandler(async (req, res) => {
  const label = String(req.body?.label ?? "").trim();
  if (label.length < 2 || label.length > 60) {
    throw new ValidationError("label wajib 2-60 karakter");
  }
  const scopesRaw = Array.isArray(req.body?.scopes) ? req.body.scopes : ["read", "write"];
  const allowed = new Set(["read", "write", "admin"]);
  const scopes = scopesRaw.filter((s) => allowed.has(s));
  if (scopes.length === 0) throw new ValidationError("scopes tidak valid");
  if (scopes.includes("admin") && req.apiKeyId !== "env") {
    throw new ConflictError("Hanya key dari .env yang boleh membuat key ber-scope admin");
  }

  const secret = `gpk_${crypto.randomBytes(24).toString("hex")}`;
  const id = randomId("key_", 8);
  apiKeys.insert({
    id,
    label,
    keyHash: fingerprint(secret),
    keyPrefix: secret.slice(0, 10),
    scopes: scopes.join(","),
  });
  audit.write({
    actor: `api:${req.apiKeyLabel}`,
    action: "apikey.create",
    detail: { id, label, scopes },
    ip: req.ip,
  });
  // The plaintext is returned exactly once; only its hash is stored.
  res.status(201).json({ success: true, data: { id, label, scopes, key: secret } });
}));

v1.delete("/keys/:id", requireApiKey(["admin"]), asyncHandler(async (req, res) => {
  if (req.params.id === "env") {
    throw new ConflictError("Key dari .env tidak bisa dicabut lewat API");
  }
  const ok = apiKeys.revoke(req.params.id);
  if (!ok) throw new ConflictError("Key tidak ditemukan atau sudah dicabut");
  audit.write({
    actor: `api:${req.apiKeyLabel}`,
    action: "apikey.revoke",
    detail: { id: req.params.id },
    ip: req.ip,
  });
  res.json({ success: true });
}));

v1.post("/notifications/test", requireApiKey(["admin"]), asyncHandler(async (req, res) => {
  const result = await notify.test();
  res.json({ success: true, data: result });
}));

app.use("/v1", v1);

// ==================== Backward-compatible legacy API ====================
const legacy = express.Router();
legacy.use(createRateLimiter({ name: "legacy" }));

legacy.get("/token-status", readOnly, asyncHandler(async (req, res) => {
  const client = getGoPayClient();
  const status = await client.tokenStatus();
  res.json({ success: true, data: { token_status: status.status } });
}));

legacy.get("/create-qris", readOnly, asyncHandler(async (req, res) => {
  const amount = Number.parseInt(req.query.amount, 10);
  if (!Number.isFinite(amount) || amount < 1) {
    throw new ValidationError("amount wajib > 0");
  }
  requireQrisStatic();
  // The order owns the QR payload: with a unique offset the payable amount is
  // not the requested amount, so the code must come from the order itself.
  const order = createOrder({ amount, unique: req.query.unique !== "false" });
  res.json({
    success: true,
    data: {
      qris_id: order.id,
      qris_code: order.qrisCode,
      amount: order.amount,
      requested_amount: order.baseAmount,
      expires_in: `${Math.round(config.order.defaultTtlMs / 60_000)} menit`,
    },
  });
}));

/**
 * Legacy blocking check. It now resolves from the shared poller instead of
 * spawning a watcher per request, so parallel callers cost one upstream feed.
 */
legacy.get("/check-payment", readOnly, asyncHandler(async (req, res) => {
  const amount = Number.parseInt(req.query.amount, 10);
  if (!Number.isFinite(amount) || amount < 1) {
    throw new ValidationError("amount wajib");
  }
  const timeout = clampInt(req.query.timeout, { min: 1_000, max: 900_000, fallback: 300_000 });
  const tolerance = clampInt(req.query.tolerance, { min: 0, max: 10_000, fallback: 0 });

  const candidates = orders
    .list({ status: "pending", limit: 200 })
    .filter((o) => Math.abs(o.amount - amount) <= tolerance);

  if (candidates.length === 0) {
    // Nothing open with that amount: report the settlement if it already landed.
    const hit = payments
      .list({ limit: 200 })
      .find((p) => Math.abs(p.amount - amount) <= tolerance);
    if (hit) {
      return res.json({
        success: true,
        paid: true,
        transaction: {
          transaction_id: hit.txId,
          amount: hit.amount,
          time: new Date(hit.occurredAt).toISOString(),
        },
      });
    }
    return res.json({ success: true, paid: false, message: "Tidak ada order terbuka dengan nominal tersebut" });
  }

  const final = await waitForOrder(candidates[0].id, { timeoutMs: timeout });
  if (final.status === "paid") {
    return res.json({
      success: true,
      paid: true,
      transaction: {
        transaction_id: final.paidTxId,
        amount: final.paidAmount,
        time: new Date(final.paidAt).toISOString(),
      },
    });
  }
  return res.json({ success: true, paid: false, message: `Timeout waiting for payment of Rp ${amount}` });
}));

legacy.get("/transactions", readOnly, asyncHandler(async (req, res) => {
  const days = clampInt(req.query.days, { min: 1, max: 30, fallback: 1 });
  const size = clampInt(req.query.size, { min: 1, max: 200, fallback: 20 });
  const client = getGoPayClient();
  const { transactions } = await client.history({ days, size });
  res.json({
    success: true,
    data: transactions.map((tx) => ({
      time: new Date(tx.occurredAt).toISOString(),
      amount: formatRupiah(tx.amount),
      transaction_id: tx.txId,
      status: tx.status,
    })),
  });
}));

app.use(legacy);

app.use(notFoundHandler);
app.use(errorHandler);

function serializeOrder(order) {
  if (!order) return null;
  const base = {
    id: order.id,
    ref: order.ref,
    amount: order.amount,
    base_amount: order.baseAmount,
    unique_offset: order.uniqueOffset,
    status: order.status,
    qris_code: order.qrisCode,
    expires_at: new Date(order.expiresAt).toISOString(),
    created_at: new Date(order.createdAt).toISOString(),
    paid_at: order.paidAt ? new Date(order.paidAt).toISOString() : null,
    paid_amount: order.paidAmount,
    paid_tx_id: order.paidTxId,
    metadata: order.metadata,
    cancel_reason: order.cancelReason,
    urls: {
      self: `/v1/orders/${order.id}`,
      qr_png: `/v1/orders/${order.id}/qr.png`,
      wait: `/v1/orders/${order.id}/wait`,
      events: `/v1/orders/${order.id}/events`,
    },
  };
  if (order.qrisImage) base.qris_image = order.qrisImage;
  return base;
}

// ============================== lifecycle ==============================
const poller = getPoller();
const webhookDispatcher = startWebhookDispatcher();
const stopSweeper = startExpirySweeper();

// Paid orders queue their webhook here so the order service stays transport-free.
orderEvents.on("payment.paid", (order) => {
  try {
    enqueueOrderEvent(order, "payment.paid");
  } catch (err) {
    log.error("Gagal menjadwalkan webhook", { orderId: order.id, error: err.message });
  }
});

const server = app.listen(config.port, config.host, () => {
  log.info("Gateway listening", {
    port: config.port,
    host: config.host,
    env: config.env,
    db: config.dbPath,
  });
  poller.start();
  getGoPayClient()
    .ensureReady()
    .catch((err) => log.warn("Inisialisasi awal gagal", { error: err.message }));
});

if (qrisStatic()) {
  try {
    const info = inspectQris(qrisStatic());
    log.info("QRIS statis valid", {
      merchant: info.merchantName,
      city: info.merchantCity,
    });
  } catch (err) {
    log.error("QRIS statis tidak valid — perbaiki lewat admin panel", { error: err.message });
    alerts.raise({
      level: "critical",
      kind: "qris_invalid",
      message: "QRIS statis tidak valid",
      detail: { error: err.message },
    });
  }
}

server.on("error", (err) => {
  log.error("Server error", { error: err.message, code: err.code });
  process.exitCode = 1;
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info("Menerima signal, mematikan dengan rapi", { signal });

  const forceExit = setTimeout(() => {
    log.error("Shutdown melewati batas waktu, keluar paksa");
    process.exit(1);
  }, 15_000);
  forceExit.unref();

  poller.stop();
  webhookDispatcher.stop();
  stopSweeper();
  server.close(() => {
    try {
      closeDb();
      closeLogger();
    } finally {
      clearTimeout(forceExit);
      process.exit(0);
    }
  });
  // Idle keep-alive sockets would keep `server.close` waiting.
  server.closeIdleConnections?.();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  log.error("Unhandled rejection", { error: reason instanceof Error ? reason.message : reason });
});

process.on("uncaughtException", (err) => {
  log.error("Uncaught exception", { error: err.message, stack: err.stack });
  // An unknown process state is not trustworthy: stop accepting work and exit so
  // the supervisor restarts a clean instance.
  shutdown("uncaughtException");
});

export { app, server };