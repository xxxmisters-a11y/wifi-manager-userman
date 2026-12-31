import { config } from "./config.js";
import { settings } from "./db.js";
import { ValidationError } from "./errors.js";
import { inspectQris } from "./qris.js";

/**
 * Runtime settings live in SQLite, not .env, because the gateway and the admin
 * panel are separate processes: the panel writes a row and the gateway picks it
 * up on its next read without a restart. A short TTL cache keeps a per-request
 * read from hitting the WAL on every call while staying responsive to changes.
 */
const TTL_MS = 2_000;
let cache = { at: 0, values: {} };

function all() {
  const now = Date.now();
  if (now - cache.at > TTL_MS) {
    cache = { at: now, values: settings.all() };
  }
  return cache.values;
}

export function invalidate() {
  cache = { at: 0, values: {} };
}

export const KEYS = {
  qrisStatic: "qris.static",
  telegramToken: "telegram.token",
  telegramChatId: "telegram.chat_id",
  adminPasswordHash: "admin.password_hash",
  adminUsername: "admin.username",
  webhookSecret: "webhook.secret",
  apiKey: "api.key",
};

export function get(key, fallback = null) {
  const value = all()[key];
  return value === undefined || value === "" ? fallback : value;
}

export function set(key, value) {
  if (value === null || value === undefined || value === "") {
    settings.set(key, "");
  } else {
    settings.set(key, String(value));
  }
  invalidate();
}

/** QRIS payload from runtime settings first, .env second. */
export function qrisStatic() {
  const value = get(KEYS.qrisStatic) || config.qrisStatic;
  return value ? String(value).trim() : null;
}

export function requireQrisStatic() {
  const value = qrisStatic();
  if (!value) {
    throw new ValidationError(
      "QRIS statis belum dikonfigurasi. Isi lewat admin panel → Konfigurasi atau set QRIS_STATIC di .env"
    );
  }
  return value;
}

/** Throws ValidationError with a readable reason when the payload is unusable. */
export function validateAndStoreQris(raw) {
  const value = String(raw ?? "").trim();
  if (!value) throw new ValidationError("QRIS statis kosong");
  const info = inspectQris(value);
  set(KEYS.qrisStatic, value);
  return info;
}

export function activeApiKey() {
  return get(KEYS.apiKey) || config.apiKey;
}

export function adminUsername() {
  return get(KEYS.adminUsername) || process.env.ADMIN_USERNAME || "admin";
}

export default { KEYS, get, set, qrisStatic, requireQrisStatic, validateAndStoreQris, invalidate, activeApiKey, adminUsername };