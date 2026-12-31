import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

process.env.NODE_ENV = "test";
process.env.DB_PATH = "data/test-orders.db";
process.env.LOG_DIR = "logs/test";
process.env.LOG_LEVEL = "silent";
process.env.API_KEY = "test-key-".padEnd(40, "x");
process.env.QRIS_STATIC = "00020101021126610014COM.GO-JEK.WWW01189360091439268600600210G9268600600303UMI51440014ID.CO.QRIS.WWW0215ID10266190596310303UMI5204899953033605802ID5914DEFFUL RICHARD6007BANDUNG61054021862070703A016304E3B3";

for (const f of ["data/test-orders.db", "data/test-orders.db-wal", "data/test-orders.db-shm"]) {
  try { fs.unlinkSync(f); } catch { /* first run */ }
}

let ordersModule;
let db;

before(async () => {
  ordersModule = await import("../src/orders.js");
  db = await import("../src/db.js");
});

const paidEvent = (txId, amount) => ({ txId, amount, occurredAt: Date.now(), raw: {} });

describe("order creation", () => {
  test("allocates a unique payable amount per concurrent order", async () => {
    const created = [];
    for (let i = 0; i < 12; i += 1) created.push(ordersModule.createOrder({ amount: 10_000 }));
    const amounts = new Set(created.map((o) => o.amount));
    assert.equal(amounts.size, created.length);
    for (const o of created) {
      assert.ok(o.amount >= 10_000 && o.amount <= 10_099);
      assert.equal(o.status, "pending");
    }
  });

  test("honours unique=false for clients that manage their own amounts", () => {
    const order = ordersModule.createOrder({ amount: 55_555, unique: false });
    assert.equal(order.amount, 55_555);
    assert.equal(order.uniqueOffset, 0);
  });

  test("rejects invalid amounts", () => {
    for (const amount of [0, -5, 1.5, Number.NaN, 200_000_000]) {
      assert.throws(() => ordersModule.createOrder({ amount }), /amount/);
    }
  });

  test("rejects a duplicate ref", () => {
    ordersModule.createOrder({ amount: 31_000, ref: "DUP-1" });
    assert.throws(() => ordersModule.createOrder({ amount: 31_001, ref: "DUP-1" }), /ref sudah dipakai/);
  });

  test("embeds the payable amount in the QRIS", async () => {
    const { inspectQris } = await import("../src/qris.js");
    const order = ordersModule.createOrder({ amount: 12_500 });
    const fields = inspectQris(order.qrisCode, { allowDynamic: true }).fields;
    const amountField = fields.find((f) => f.id === "54");
    assert.equal(amountField.value, String(order.amount));
  });
});

describe("payment matching", () => {
  test("matches an exact settlement to its order", () => {
    const order = ordersModule.createOrder({ amount: 20_000 });
    const result = ordersModule.applyPayment(paidEvent("tx-match-1", order.amount));
    assert.equal(result.matchKind, "unique_amount");
    assert.equal(result.order.id, order.id);
    assert.equal(db.orders.get(order.id).status, "paid");
    assert.equal(db.orders.get(order.id).paidTxId, "tx-match-1");
  });

  test("is idempotent for a repeated settlement", () => {
    const order = ordersModule.createOrder({ amount: 21_000 });
    ordersModule.applyPayment(paidEvent("tx-idem", order.amount));
    const before = db.payments.count();
    assert.equal(ordersModule.applyPayment(paidEvent("tx-idem", order.amount)), null);
    assert.equal(db.payments.count(), before);
  });

  test("records an unmatched settlement instead of dropping it", () => {
    const result = ordersModule.applyPayment(paidEvent("tx-orphan", 999_999));
    assert.equal(result.matchKind, "unmatched");
    assert.equal(result.order, null);
    assert.ok(db.payments.unmatched(50).some((p) => p.txId === "tx-orphan"));
  });

  test("attributes a late settlement to the expired order", () => {
    const order = ordersModule.createOrder({ amount: 42_000, ttlMs: 30_000 });
    ordersModule.expireOrder(order.id, "timeout");
    const result = ordersModule.applyPayment(paidEvent("tx-late", order.amount));
    assert.equal(result.matchKind, "late_settlement");
    assert.equal(db.orders.get(order.id).status, "paid");
  });

  test("emits a payment.paid event exactly once", () => {
    const seen = [];
    const handler = (order) => seen.push(order.id);
    ordersModule.orderEvents.on("payment.paid", handler);

    const order = ordersModule.createOrder({ amount: 43_000 });
    ordersModule.applyPayment(paidEvent("tx-event", order.amount));
    ordersModule.applyPayment(paidEvent("tx-event", order.amount));

    ordersModule.orderEvents.off("payment.paid", handler);
    assert.deepEqual(seen, [order.id]);
  });
});

describe("expiry", () => {
  test("frees the amount for reuse after expiry", () => {
    const first = ordersModule.createOrder({ amount: 60_000, unique: false });
    assert.equal(db.orders.isAmountAvailable(60_000), false);
    ordersModule.expireOrder(first.id, "timeout");
    assert.equal(db.orders.isAmountAvailable(60_000), true);
    const second = ordersModule.createOrder({ amount: 60_000, unique: false });
    assert.equal(second.status, "pending");
  });

  test("sweeper expires overdue orders", () => {
    const order = ordersModule.createOrder({ amount: 61_000, ttlMs: 30_000 });
    db.getDb()
      .prepare("UPDATE orders SET expires_at = ? WHERE id = ?")
      .run(Date.now() - 1000, order.id);
    const expired = db.orders.expireDue(100);
    assert.ok(expired.includes(order.id));
    assert.equal(db.orders.get(order.id).status, "expired");
  });

  test("cancelling is idempotent-safe", () => {
    const order = ordersModule.createOrder({ amount: 62_000 });
    assert.equal(ordersModule.cancelOrder(order.id).status, "cancelled");
    assert.throws(() => ordersModule.cancelOrder(order.id), /sudah berstatus/);
  });
});

describe("waitForOrder", () => {
  test("resolves when the order is paid", async () => {
    const order = ordersModule.createOrder({ amount: 70_000 });
    const pending = ordersModule.waitForOrder(order.id, { timeoutMs: 5000 });
    setTimeout(() => ordersModule.applyPayment(paidEvent("tx-wait", order.amount)), 50);
    const resolved = await pending;
    assert.equal(resolved.status, "paid");
    assert.equal(resolved.paidTxId, "tx-wait");
  });

  test("resolves as expired when nothing arrives in time", async () => {
    const order = ordersModule.createOrder({ amount: 71_000 });
    const started = Date.now();
    const resolved = await ordersModule.waitForOrder(order.id, { timeoutMs: 1200 });
    assert.equal(resolved.status, "expired");
    assert.ok(Date.now() - started >= 1000);
  });

  test("returns immediately for an already-terminal order", async () => {
    const order = ordersModule.createOrder({ amount: 72_000 });
    ordersModule.cancelOrder(order.id);
    const resolved = await ordersModule.waitForOrder(order.id, { timeoutMs: 5000 });
    assert.equal(resolved.status, "cancelled");
  });
});

describe("stats", () => {
  test("aggregates order states", () => {
    const stats = ordersModule.stats();
    assert.equal(typeof stats.paid, "number");
    assert.ok(stats.paid >= 1);
    assert.ok(stats.paidTotal > 0);
    assert.ok(stats.today.orders >= 1);
  });
});