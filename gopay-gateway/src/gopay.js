import fs from "node:fs";
import { GoPayMerchant, readCache } from "gobiz-pay";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { SessionInvalidError, UpstreamError } from "./errors.js";
import { txIdOf, parseAmountFromEntry, parseTxTime, withTimeout, sleep } from "./util.js";

const log = logger.child({ mod: "gopay" });

const SESSION_INVALID_PATTERNS = [
  /invalid\/expired token/i,
  /session is revoked/i,
  /token (?:is )?expired/i,
  /unauthenticated/i,
  /invalid token/i,
];

function isAuthFailure(err) {
  if (!err) return false;
  if (err.status === 401 || err.statusCode === 401) return true;
  const text = `${err.message ?? ""} ${err.cause?.message ?? ""}`;
  return SESSION_INVALID_PATTERNS.some((re) => re.test(text));
}

/**
 * Thin, defensive facade over `gobiz-pay`.
 *
 * The upstream SDK keeps module-level state and throws plain errors, so this
 * wrapper owns the retry, timeout, session-recovery and health bookkeeping that
 * a production gateway needs. Nothing else in the codebase talks to the SDK.
 */
export class GoPayClient {
  constructor({ cachePath = config.cachePath } = {}) {
    this.cachePath = cachePath;
    this.merchant = null;
    this.initPromise = null;
    this.health = {
      state: "unknown", // unknown | ok | unauthorized | error
      lastOkAt: null,
      lastErrorAt: null,
      lastError: null,
      tokenLoadedAt: null,
    };
    this.cacheMtimeMs = 0;
  }

  /** Reload the cached token after a fresh OTP login without a restart. */
  refreshFromCache({ force = false } = {}) {
    let stat;
    try {
      stat = fs.statSync(this.cachePath);
    } catch {
      return false;
    }
    if (!force && stat.mtimeMs === this.cacheMtimeMs) return false;

    const cache = readCache(this.cachePath);
    if (!cache.gopay_token) return false;

    this.cacheMtimeMs = stat.mtimeMs;
    if (this.merchant) {
      this.merchant.token = cache.gopay_token;
      // The SDK caches merchantId separately; keep it aligned with the cache.
      if (cache.gopay_merchant_id) this.merchant.merchantId = cache.gopay_merchant_id;
    }
    this.health.tokenLoadedAt = Date.now();
    // A previous 401 must not keep the poller in backoff once a new token lands.
    this.markOk({ reason: "token_reloaded" });
    log.info("Token dimuat ulang dari cache", { cachePath: this.cachePath });
    return true;
  }

  async ensureReady() {
    if (this.merchant) return this.merchant;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.refreshFromCache({ force: true });
      const merchant = new GoPayMerchant({ cachePath: this.cachePath });
      await withTimeout(merchant.init(), config.poll.timeoutMs, "merchant.init");
      this.merchant = merchant;
      this.markOk({ reason: "init" });
      log.info("Merchant siap", { merchantId: merchant.merchantId ?? null });
      return merchant;
    })()
      .catch((err) => {
        this.markError(err);
        throw err;
      })
      .finally(() => {
        this.initPromise = null;
      });

    return this.initPromise;
  }

  markOk(meta = {}) {
    this.health.state = "ok";
    this.health.lastOkAt = Date.now();
    this.health.lastError = null;
    log.debug("Health ok", meta);
  }

  markError(err) {
    this.health.lastErrorAt = Date.now();
    this.health.lastError = err?.message ?? String(err);
    this.health.state = isAuthFailure(err) ? "unauthorized" : "error";
  }

  /**
   * Any call that hits a 401 means the cached token is dead. Dropping the
   * instance forces the next `ensureReady` to re-read the cache file, which is
   * what a fresh `login-otp.js` writes.
   */
  invalidate(reason) {
    if (!this.merchant) return;
    this.merchant = null;
    this.cacheMtimeMs = 0;
    log.warn("Session invalid — merchant dibuang", { reason });
  }

  /**
   * @param {(merchant: GoPayMerchant) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async call(fn, { label = "gopay.call", retries = 1 } = {}) {
    let attempt = 0;
    let lastError;
    while (attempt <= retries) {
      attempt += 1;
      try {
        const merchant = await this.ensureReady();
        const result = await withTimeout(fn(merchant), config.poll.timeoutMs, label);
        this.markOk({ label });
        return result;
      } catch (err) {
        lastError = err;
        if (isAuthFailure(err)) {
          this.markError(err);
          if (attempt <= retries) {
            this.invalidate(`${label}: ${err.message}`);
            // Pick up a token that was refreshed on disk while we were running.
            this.refreshFromCache({ force: true });
            await sleep(200);
            continue;
          }
          throw new SessionInvalidError(
            "Session GoPay kedaluwarsa/dicabut. Login OTP ulang diperlukan."
          );
        }
        this.markError(err);
        if (attempt <= retries) {
          await sleep(300 * attempt);
          continue;
        }
      }
    }
    throw new UpstreamError(`Gagal memanggil GoPay: ${lastError?.message ?? "unknown"}`, {
      cause: lastError?.message,
    });
  }

  /** Normalised transaction feed. */
  async history({ days = 1, size = 20 } = {}) {
    const result = await this.call(
      (merchant) => merchant.getHistory({ days, size }),
      { label: "getHistory" }
    );
    if (!result || result.status !== true) {
      // "No transaction data found." is a legitimate empty feed, not an error.
      if (/no transaction data/i.test(result?.message ?? "")) {
        return { transactions: [], raw: result };
      }
      throw new UpstreamError(result?.message || "Gagal mengambil riwayat transaksi");
    }
    const entries = result.data?.histories ?? [];
    const transactions = entries.map((entry) => {
      const raw = entry.raw ?? {};
      return {
        txId: txIdOf(raw, entry),
        amount: parseAmountFromEntry(entry, config.order.amountDivisor),
        occurredAt: parseTxTime(raw),
        status: raw.transaction_status ?? null,
        paymentType: raw.payment_type ?? null,
        channel: raw.channel_type ?? null,
        issuer: raw.qris_provider_aspi_issuer ?? null,
        orderRef: raw.order_id ?? null,
        raw,
      };
    });
    return { transactions, raw: result };
  }

  async tokenStatus() {
    try {
      const { transactions } = await this.history({ days: 1, size: 1 });
      return {
        status: "valid",
        checked_at: new Date().toISOString(),
        sample_count: transactions.length,
      };
    } catch (err) {
      if (err instanceof SessionInvalidError) {
        return { status: "invalid", checked_at: new Date().toISOString(), reason: err.message };
      }
      throw err;
    }
  }

  snapshot() {
    return {
      ...this.health,
      cacheExists: fs.existsSync(this.cachePath),
      cacheMtime: fs.existsSync(this.cachePath)
        ? fs.statSync(this.cachePath).mtime.toISOString()
        : null,
    };
  }
}

let singleton = null;

export function getGoPayClient() {
  if (!singleton) singleton = new GoPayClient();
  return singleton;
}

export function resetGoPayClient() {
  singleton = null;
}

export { isAuthFailure };