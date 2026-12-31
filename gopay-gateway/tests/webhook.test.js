import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";

process.env.NODE_ENV = "test";
process.env.DB_PATH = "data/test-webhook.db";
process.env.LOG_DIR = "logs/test";
process.env.LOG_LEVEL = "silent";
process.env.API_KEY = "test-key-".padEnd(40, "x");
process.env.WEBHOOK_SECRET = "unit-test-secret-value";
process.env.WEBHOOK_TIMEOUT_MS = "2000";
// The local test receiver lives on loopback; the SSRF guard itself is covered in
// tests/ssrf.test.js under the default (production) posture.
process.env.WEBHOOK_ALLOW_PRIVATE = "true";

for (const f of ["data/test-webhook.db", "data/test-webhook.db-wal", "data/test-webhook.db-shm"]) {
  try { fs.unlinkSync(f); } catch { /* first run */ }
}

let server;
let port;
let received = [];
let responseForNext = 200;
let ordersModule;
let webhook;
let db;
let dispatcher;

before(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      received.push({ headers: req.headers, body });
      res.writeHead(responseForNext);
      res.end(responseForNext === 200 ? "ok" : "fail");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;

  ordersModule = await import("../src/orders.js");
  webhook = await import("../src/webhook.js");
  db = await import("../src/db.js");
  // Mirror the production wiring in server.js: settlement enqueues the webhook.
  ordersModule.orderEvents.on("payment.paid", (order) => {
    webhook.enqueueOrderEvent(order, "payment.paid");
  });
  dispatcher = webhook.startWebhookDispatcher({ intervalMs: 50, batch: 10 });
});

after(async () => {
  dispatcher?.stop();
  await new Promise((resolve) => server.close(resolve));
});

const waitFor = async (predicate, timeoutMs = 8000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

describe("webhook delivery", () => {
  test("signs and delivers a paid event", async () => {
    const { hmacHex } = await import("../src/util.js");
    const url = `http://127.0.0.1:${port}/hook`;
    received = [];
    responseForNext = 200;

    const order = ordersModule.createOrder({ amount: 88_000, webhookUrl: url, ref: "WH-UNIT" });
    ordersModule.applyPayment({ txId: "wh-unit-tx", amount: order.amount, occurredAt: Date.now(), raw: {} });

    const delivered = await waitFor(() => db.webhooks.stats().delivered >= 1);
    assert.ok(delivered, "delivery did not complete");

    const hit = received.at(-1);
    const payload = JSON.parse(hit.body);
    assert.equal(payload.event, "payment.paid");
    assert.equal(payload.data.order_id, order.id);
    assert.equal(payload.data.status, "paid");
    assert.equal(hit.headers["x-gateway-event"], "payment");
    assert.equal(
      hit.headers["x-gateway-signature"],
      `sha256=${hmacHex(process.env.WEBHOOK_SECRET, hit.body)}`
    );
  });

  test("retries a 500 and succeeds", async () => {
    const url = `http://127.0.0.1:${port}/hook`;
    received = [];
    responseForNext = 500;

    const order = ordersModule.createOrder({ amount: 89_000, webhookUrl: url, ref: "WH-RETRY" });
    ordersModule.applyPayment({ txId: "wh-retry-tx", amount: order.amount, occurredAt: Date.now(), raw: {} });

    const settled = await waitFor(() => {
      const row = db.webhooks.list({ limit: 50 }).find((w) => w.orderId === order.id);
      if (row && row.attempts >= 1) responseForNext = 200;
      return row?.status === "delivered";
    });
    assert.ok(settled, "retry never succeeded");

    const row = db.webhooks.list({ limit: 50 }).find((w) => w.orderId === order.id);
    assert.ok(row.attempts >= 2, `expected retry, attempts=${row.attempts}`);
  });

  test("no webhook is queued when the order has no url", () => {
    const order = ordersModule.createOrder({ amount: 90_000 });
    assert.equal(webhook.enqueueOrderEvent(order, "payment.paid"), null);
  });
});