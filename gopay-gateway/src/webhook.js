import { config } from "./config.js";
import { logger } from "./logger.js";
import { webhooks, orders } from "./db.js";
import { get as getSetting, KEYS } from "./runtime.js";
import { notify } from "./notify.js";
import { backoffDelay, hmacHex, isPrivateAddress, randomId, withTimeout } from "./util.js";

const log = logger.child({ mod: "webhook" });

/**
 * SSRF guard: a webhook URL is attacker-influenced input that the server will
 * happily POST to from inside the network, so private ranges are rejected
 * unless the operator opts in explicitly.
 */
export function validateWebhookUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl));
  } catch {
    return { ok: false, reason: "URL tidak valid" };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { ok: false, reason: "Hanya http/https yang diizinkan" };
  }
  if (config.isProduction && parsed.protocol !== "https:") {
    return { ok: false, reason: "Production mewajibkan https" };
  }
  if (!config.webhook.allowPrivateTargets && isPrivateAddress(parsed.hostname)) {
    return { ok: false, reason: "Target webhook tidak boleh alamat privat/loopback" };
  }
  return { ok: true, url: parsed.toString() };
}

function signatureHeaders(payloadText) {
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": "gopay-gateway/2.0",
    "X-Gateway-Event": "payment",
  };
  const secret = getSetting(KEYS.webhookSecret) || config.webhook.secret;
  if (secret) {
    headers["X-Gateway-Signature"] = `sha256=${hmacHex(secret, payloadText)}`;
    headers["X-Gateway-Timestamp"] = String(Date.now());
  }
  return headers;
}

export function enqueueOrderEvent(order, event) {
  if (!order?.webhookUrl) return null;
  // Re-read so the payload reflects the committed state rather than a caller's
  // possibly stale in-memory copy (e.g. captured before the status update).
  const current = orders.get(order.id) ?? order;
  const check = validateWebhookUrl(current.webhookUrl);
  if (!check.ok) {
    log.warn("Webhook ditolak", { orderId: current.id, reason: check.reason });
    return null;
  }
  const id = randomId("wh_", 10);
  const payload = {
    id,
    event,
    created_at: new Date().toISOString(),
    data: {
      order_id: current.id,
      ref: current.ref,
      base_amount: current.baseAmount,
      amount: current.amount,
      status: current.status,
      paid_amount: current.paidAmount,
      paid_at: current.paidAt ? new Date(current.paidAt).toISOString() : null,
      paid_tx_id: current.paidTxId,
      expires_at: new Date(current.expiresAt).toISOString(),
      metadata: current.metadata,
    },
  };
  webhooks.enqueue({
    id,
    orderId: current.id,
    event,
    url: check.url,
    payload,
    nextAttemptAt: Date.now(),
  });
  log.info("Webhook dijadwalkan", { id, orderId: current.id, event, status: current.status });
  return id;
}

async function deliver(delivery) {
  const payloadText = JSON.stringify(delivery.payload);
  const res = await withTimeout(
    fetch(delivery.url, {
      method: "POST",
      headers: signatureHeaders(payloadText),
      body: payloadText,
      redirect: "manual",
    }),
    config.webhook.timeoutMs,
    "webhook.deliver"
  );
  const body = await res.text().catch(() => "");
  return { status: res.status, body: body.slice(0, 500) };
}

/**
 * Retry loop for webhook deliveries. Backoff is jittered and capped; after the
 * configured attempt budget the delivery is parked as failed and surfaced to the
 * operator instead of retrying forever.
 */
export function startWebhookDispatcher({ intervalMs = 1_000, batch = 20 } = {}) {
  let running = false;
  let stopped = false;
  let timer = null;

  const tick = async () => {
    if (stopped) return;
    let pending = [];
    try {
      pending = webhooks.due(batch);
    } catch (err) {
      log.error("Gagal membaca antrean webhook", { error: err.message });
    }

    for (const delivery of pending) {
      try {
        const { status } = await deliver(delivery);
        if (status >= 200 && status < 300) {
          webhooks.markDelivered(delivery.id, status);
          continue;
        }
        const attempts = delivery.attempts + 1;
        const retryable = status === 408 || status === 429 || status >= 500;
        if (retryable && attempts < config.webhook.maxAttempts) {
          webhooks.markRetry(delivery.id, {
            statusCode: status,
            error: `HTTP ${status}`,
            nextAttemptAt: Date.now() + backoffDelay(attempts, 5_000, 300_000),
          });
        } else {
          webhooks.markFailed(delivery.id, { statusCode: status, error: `HTTP ${status}` });
          await notify.webhookFailed({
            orderId: delivery.orderId,
            url: delivery.url,
            attempts,
            error: `HTTP ${status}`,
          });
        }
      } catch (err) {
        const attempts = delivery.attempts + 1;
        if (attempts < config.webhook.maxAttempts) {
          webhooks.markRetry(delivery.id, {
            error: err.message,
            nextAttemptAt: Date.now() + backoffDelay(attempts, 5_000, 300_000),
          });
        } else {
          webhooks.markFailed(delivery.id, { error: err.message });
          await notify.webhookFailed({
            orderId: delivery.orderId,
            url: delivery.url,
            attempts,
            error: err.message,
          });
        }
      }
    }

    if (!stopped) {
      timer = setTimeout(tick, pending.length > 0 ? 200 : intervalMs);
      timer.unref?.();
    }
  };

  running = true;
  tick();

  return {
    stop() {
      stopped = true;
      running = false;
      if (timer) clearTimeout(timer);
    },
    get running() {
      return running;
    },
  };
}

export default { enqueueOrderEvent, startWebhookDispatcher, validateWebhookUrl };