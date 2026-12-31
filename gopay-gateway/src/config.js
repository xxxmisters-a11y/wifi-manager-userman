import path from "node:path";
import fs from "node:fs";
import dotenv from "dotenv";
import { ConfigError } from "./errors.js";
import { toBool } from "./util.js";

const ROOT = process.cwd();
dotenv.config({ path: path.join(ROOT, ".env") });

const isProduction = process.env.NODE_ENV === "production";

function required(name, value) {
  if (!value) throw new ConfigError(`${name} wajib diset di .env`);
  return value;
}

function int(name, value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === "") return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new ConfigError(`${name} harus berupa angka ${min}-${max}, diterima: ${value}`);
  }
  return n;
}

const apiKey = required(
  "API_KEY",
  process.env.API_KEY || (isProduction ? "" : "dev-api-key-change-me")
);

if (isProduction && apiKey.length < 32) {
  throw new ConfigError("API_KEY minimal 32 karakter pada mode production");
}

// The downstream SDK reads QRIS_STRING internally, while this gateway reads the
// static payload itself. Accept either name so a half-renamed .env still boots.
const qrisStatic = (
  process.env.QRIS_STATIC ||
  process.env.QRIS_STRING ||
  process.env.GOPAY_QRIS ||
  ""
).trim();

export const config = {
  env: process.env.NODE_ENV || "development",
  isProduction,
  port: int("PORT", process.env.PORT, 3044, { min: 1, max: 65535 }),
  host: process.env.HOST || "0.0.0.0",
  apiKey,
  qrisStatic: qrisStatic || null,

  dataDir: path.resolve(ROOT, process.env.DATA_DIR || "data"),
  dbPath: path.resolve(ROOT, process.env.DB_PATH || "data/gopay.db"),
  logDir: path.resolve(ROOT, process.env.LOG_DIR || "logs"),
  cachePath: path.resolve(ROOT, process.env.GOPAY_CACHE_PATH || ".gobiz-cache.json"),
  logLevel: process.env.LOG_LEVEL || (isProduction ? "info" : "debug"),

  trustProxy: toBool(process.env.TRUST_PROXY, false),
  requestTimeoutMs: int("REQUEST_TIMEOUT_MS", process.env.REQUEST_TIMEOUT_MS, 30_000, {
    min: 1_000,
    max: 600_000,
  }),

  poll: {
    intervalMs: int("POLL_INTERVAL_MS", process.env.POLL_INTERVAL_MS, 7_000, {
      min: 2_000,
      max: 120_000,
    }),
    maxAgeDays: int("POLL_MAX_AGE_DAYS", process.env.POLL_MAX_AGE_DAYS, 2, { min: 1, max: 30 }),
    pageSize: int("POLL_PAGE_SIZE", process.env.POLL_PAGE_SIZE, 50, { min: 10, max: 200 }),
    backoffBaseMs: int("POLL_BACKOFF_BASE_MS", process.env.POLL_BACKOFF_BASE_MS, 5_000, { min: 500 }),
    backoffMaxMs: int("POLL_BACKOFF_MAX_MS", process.env.POLL_BACKOFF_MAX_MS, 180_000, { min: 1_000 }),
    timeoutMs: int("POLL_TIMEOUT_MS", process.env.POLL_TIMEOUT_MS, 20_000, { min: 1_000 }),
  },

  order: {
    // Unique amount offset is chosen from this window so a QRIS can be matched
    // to exactly one open order without relying on payee-side reference text.
    uniqueOffsetMin: int("UNIQUE_OFFSET_MIN", process.env.UNIQUE_OFFSET_MIN, 1, { min: 0, max: 999 }),
    uniqueOffsetMax: int("UNIQUE_OFFSET_MAX", process.env.UNIQUE_OFFSET_MAX, 99, { min: 0, max: 999 }),
    defaultTtlMs: int("ORDER_TTL_MS", process.env.ORDER_TTL_MS, 300_000, {
      min: 30_000,
      max: 24 * 3600 * 1000,
    }),
    amountDivisor: int("AMOUNT_DIVISOR", process.env.AMOUNT_DIVISOR, 100, { min: 1, max: 1000 }),
    // A paid order is auto-expired only after this grace period, so a late
    // settlement still attaches to the order instead of becoming orphaned.
    settleGraceMs: int("SETTLE_GRACE_MS", process.env.SETTLE_GRACE_MS, 24 * 3600 * 1000, {
      min: 60_000,
    }),
  },

  rateLimit: {
    // Unauthenticated requests are cheap to reject, but still bounded.
    windowMs: int("RATE_LIMIT_WINDOW_MS", process.env.RATE_LIMIT_WINDOW_MS, 60_000, { min: 1_000 }),
    max: int("RATE_LIMIT_MAX", process.env.RATE_LIMIT_MAX, 240, { min: 10 }),
  },

  webhook: {
    timeoutMs: int("WEBHOOK_TIMEOUT_MS", process.env.WEBHOOK_TIMEOUT_MS, 10_000, {
      min: 1_000,
      max: 60_000,
    }),
    maxAttempts: int("WEBHOOK_MAX_ATTEMPTS", process.env.WEBHOOK_MAX_ATTEMPTS, 8, {
      min: 1,
      max: 30,
    }),
    allowPrivateTargets: toBool(process.env.WEBHOOK_ALLOW_PRIVATE, false),
    secret: process.env.WEBHOOK_SECRET || "",
  },

  telegram: {
    token: process.env.TELEGRAM_BOT_TOKEN || "",
    chatId: process.env.TELEGRAM_CHAT_ID || "",
  },

  sessionWatch: {
    enabled: toBool(process.env.SESSION_WATCH_ENABLED, true),
    intervalMs: int("SESSION_WATCH_INTERVAL_MS", process.env.SESSION_WATCH_INTERVAL_MS, 15 * 60_000, {
      min: 60_000,
    }),
  },
};

for (const dir of [config.dataDir, path.dirname(config.dbPath), config.logDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Validated lazily: a missing QRIS string must not block OTP login flows. */
export function assertBootConfig() {
  if (!qrisStatic) {
    console.warn("[CONFIG] QRIS_STATIC kosong — atur lewat admin panel atau .env sebelum menerima order.");
  }
  if (config.isProduction && !config.telegram.token) {
    console.warn("[CONFIG] TELEGRAM_BOT_TOKEN kosong — alert hanya tercatat di panel.");
  }
  return config;
}

export default config;