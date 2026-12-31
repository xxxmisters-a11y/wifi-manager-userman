import crypto from "node:crypto";
import net from "node:net";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The gobiz-pay SDK performs bare `fetch` calls without a timeout. A single
 * stalled socket would otherwise freeze the payment poller forever, so every
 * upstream call is wrapped in a hard deadline.
 */
export function withTimeout(promise, ms, label = "operation") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
    if (typeof timer.unref === "function") timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Backoff with full jitter so a fleet of clients never retries in lockstep. */
export function backoffDelay(attempt, baseMs, maxMs) {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(exp / 2 + Math.random() * (exp / 2));
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/** Constant-time string comparison that tolerates different lengths. */
export function timingSafeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const hb = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function hmacHex(secret, payload) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function base64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

export function randomId(prefix, bytes = 12) {
  return `${prefix}${crypto.randomBytes(bytes).toString("hex")}`;
}

export function maskSecret(value, head = 4, tail = 4) {
  if (!value) return "";
  const str = String(value);
  if (str.length <= head + tail) return "*".repeat(str.length);
  return `${str.slice(0, head)}...${str.slice(-tail)}`;
}

export function clampInt(value, { min, max, fallback }) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * GoPay reports `gross_amount` in the smallest currency unit (1/100 IDR).
 * `displayed_text` is kept as a cross-check for responses that omit the raw
 * numeric field.
 */
export function parseAmountFromEntry(entry, divisor = 100) {
  const raw = entry?.raw ?? {};
  for (const field of ["gross_amount", "real_gross_amount"]) {
    if (Number.isFinite(raw[field])) return Math.round(raw[field] / divisor);
  }
  const digits = String(entry?.amount?.displayed_text ?? "").replace(/[^0-9]/g, "");
  return digits ? Number.parseInt(digits, 10) : Number.NaN;
}

export function parseTxTime(raw, fallbackMs = Date.now()) {
  const value = raw?.transaction_time ?? raw?.settlement_time;
  if (!value) return fallbackMs;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : fallbackMs;
}

export function txIdOf(raw, entry) {
  const id =
    raw?.transaction_id ??
    raw?.wallstreet_transaction_id ??
    raw?.id ??
    raw?.order_id;
  if (id) return String(id);
  return `synthetic:${sha256(`${entry?.time ?? ""}|${entry?.amount?.displayed_text ?? ""}`).slice(0, 32)}`;
}

/** Rejects loopback/link-local/private targets unless explicitly allowed. */
export function isPrivateAddress(hostname) {
  if (!hostname) return true;
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) return true;
  const family = net.isIP(host);
  if (family === 4) {
    const [a, b] = host.split(".").map(Number);
    if (a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 0) return true;
    return false;
  }
  if (family === 6) {
    if (host === "::1" || host === "::") return true;
    if (host.startsWith("fc") || host.startsWith("fd")) return true;
    if (host.startsWith("fe80")) return true;
    return false;
  }
  return false;
}

/** Validate a docs-style qris string (length-prefixed TLV with CRC trailer). */
export function parseQrisTlv(payload) {
  const fields = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) throw new Error("TLV terpotong");
    const id = payload.slice(i, i + 2);
    const len = Number.parseInt(payload.slice(i + 2, i + 4), 10);
    if (!Number.isFinite(len) || len < 0) throw new Error(`Panjang TLV tidak valid pada field ${id}`);
    const value = payload.slice(i + 4, i + 4 + len);
    if (value.length !== len) throw new Error(`Nilai TLV terpotong pada field ${id}`);
    fields.push({ id, value });
    i += 4 + len;
  }
  return fields;
}

export function formatRupiah(value) {
  return `Rp${Math.round(Number(value) || 0).toLocaleString("id-ID")}`;
}

export function jsonTryParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function toBool(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}