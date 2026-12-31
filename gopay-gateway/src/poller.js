import { config } from "./config.js";
import { logger } from "./logger.js";
import { alerts } from "./db.js";
import { getGoPayClient } from "./gopay.js";
import { applyPayment } from "./orders.js";
import { notify, formatRupiah } from "./notify.js";
import { backoffDelay } from "./util.js";
import { SessionInvalidError } from "./errors.js";

const log = logger.child({ mod: "poller" });

/**
 * Single-flight settlement poller.
 *
 * One loop owns the upstream feed for the whole process: the SDK's own watcher
 * starts a poller per listener, which multiplies GoBiz traffic by the number of
 * concurrent checkouts and risks account throttling. Deduplication lives in the
 * payments table, so repeating a poll is always safe.
 */
export class PaymentPoller {
  constructor({ client = getGoPayClient() } = {}) {
    this.client = client;
    this.timer = null;
    this.running = false;
    this.stopping = false;
    this.failures = 0;
    this.nextRunAt = 0;
    this.metrics = {
      polls: 0,
      failures: 0,
      lastPollAt: null,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
      consecutiveFailures: 0,
      paymentsSeen: 0,
      paymentsMatched: 0,
      startedAt: null,
    };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.stopping = false;
    this.metrics.startedAt = Date.now();
    log.info("Poller dimulai", { intervalMs: config.poll.intervalMs });
    this.schedule(0);
  }

  stop() {
    this.stopping = true;
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    log.info("Poller dihentikan");
  }

  schedule(delayMs) {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.nextRunAt = Date.now() + delayMs;
    this.timer = setTimeout(() => this.tick(), delayMs);
    this.timer.unref?.();
  }

  async tick() {
    if (!this.running) return;
    let delay = config.poll.intervalMs;
    try {
      const { transactions } = await this.client.history({
        days: config.poll.maxAgeDays,
        size: config.poll.pageSize,
      });
      this.metrics.polls += 1;
      this.metrics.lastPollAt = Date.now();
      this.metrics.lastSuccessAt = this.metrics.lastPollAt;
      this.metrics.consecutiveFailures = 0;
      this.metrics.lastError = null;
      this.failures = 0;
      alerts.resolve("session_invalid");
      alerts.resolve("poll_failing");

      // Oldest first so a burst of settlements settles in FIFO order.
      const sorted = [...transactions].sort((a, b) => a.occurredAt - b.occurredAt);
      for (const tx of sorted) {
        if (!Number.isFinite(tx.amount) || tx.amount <= 0) continue;
        const result = applyPayment(tx);
        if (!result) continue;
        this.metrics.paymentsSeen += 1;
        if (result.order) {
          this.metrics.paymentsMatched += 1;
          await notify.paymentMatched(result);
        } else {
          alerts.raise({
            level: "warn",
            kind: "unmatched_payment",
            message: `Pembayaran ${formatRupiah(result.amount)} tidak cocok dengan order mana pun`,
            detail: { txId: result.txId, amount: result.amount },
          });
          await notify.unmatchedPayment(result);
        }
      }
    } catch (err) {
      this.metrics.polls += 1;
      this.metrics.failures += 1;
      this.metrics.consecutiveFailures += 1;
      this.metrics.lastErrorAt = Date.now();
      this.metrics.lastError = err.message;
      this.failures += 1;

      if (err instanceof SessionInvalidError) {
        delay = config.poll.backoffMaxMs;
        alerts.raise({
          level: "critical",
          kind: "session_invalid",
          message: "Session GoPay tidak valid — login OTP ulang diperlukan",
          detail: { error: err.message },
        });
        await notify.sessionInvalid(err.message);
      } else {
        delay = backoffDelay(this.failures, config.poll.backoffBaseMs, config.poll.backoffMaxMs);
        log.warn("Poll gagal", { error: err.message, attempt: this.failures, retryInMs: delay });
        if (this.failures >= 3) {
          alerts.raise({
            level: "warn",
            kind: "poll_failing",
            message: `Polling GoPay gagal ${this.failures}x berturut-turut`,
            detail: { error: err.message },
          });
        }
        if (this.failures === 3 || this.failures % 20 === 0) {
          await notify.pollFailing(err.message, this.failures);
        }
      }
    }

    this.schedule(delay);
  }

  snapshot() {
    return {
      running: this.running,
      intervalMs: config.poll.intervalMs,
      nextRunAt: this.running ? this.nextRunAt : null,
      ...this.metrics,
    };
  }
}

let poller = null;

export function getPoller() {
  if (!poller) poller = new PaymentPoller();
  return poller;
}

export function resetPoller() {
  poller?.stop();
  poller = null;
}