import crypto from "node:crypto";
import { config } from "./config.js";
import { sessions } from "./db.js";
import { ValidationError } from "./errors.js";
import { KEYS, get, set } from "./runtime.js";

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const COOKIE_NAME = "gopay_admin";

const SCRYPT_KEYLEN = 64;

export function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    throw new ValidationError("Password minimal 8 karakter");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

/**
 * Supports both the stored `scrypt$salt$hash` format and the legacy
 * `salt:hash` format from admin-hash.js, so existing deployments keep working.
 */
export function verifyPassword(password, stored) {
  if (!password || !stored) return false;
  const parts = String(stored).includes("$")
    ? String(stored).split("$")
    : ["scrypt", ...String(stored).split(":")];
  const [, salt, hash] = parts;
  if (!salt || !hash) return false;
  let computed;
  try {
    computed = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  } catch {
    return false;
  }
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(computed, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Runtime-stored hash wins over the .env hash so rotation needs no restart. */
export function activePasswordHash() {
  return get(KEYS.adminPasswordHash) || process.env.ADMIN_PASSWORD_HASH || "";
}

export function setPassword(password) {
  set(KEYS.adminPasswordHash, hashPassword(password));
}

export function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET || "";
  if (secret) return secret;

  // A random per-boot secret would log everyone out on restart; persist one.
  const stored = get("admin.session_secret");
  if (stored) return stored;
  const generated = crypto.randomBytes(32).toString("hex");
  set("admin.session_secret", generated);
  return generated;
}

export function issueSession({ username, ip, userAgent }) {
  const id = crypto.randomBytes(32).toString("hex");
  sessions.create({ id, username, ttlMs: SESSION_TTL_MS, ip, userAgent });
  sessions.purgeExpired();
  return id;
}

export function readSession(rawId) {
  if (!rawId || typeof rawId !== "string" || rawId.length < 32) return null;
  const row = sessions.get(rawId);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    sessions.delete(rawId);
    return null;
  }
  sessions.touch(rawId, SESSION_TTL_MS);
  return { id: row.id, username: row.username };
}

export function destroySession(rawId) {
  if (rawId) sessions.delete(rawId);
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: config.isProduction,
    path: "/",
    maxAge: SESSION_TTL_MS,
  };
}

export function requireAdmin(req, res, next) {
  const session = readSession(req.cookies?.[COOKIE_NAME]);
  if (!session) {
    return res.status(401).json({ success: false, code: "unauthenticated", message: "Tidak terautentikasi" });
  }
  req.admin = session;
  next();
}

/**
 * CSRF defence for cookie-authenticated mutations: a custom header cannot be
 * set by a cross-origin form post, and SameSite=strict already blocks the
 * cookie from riding along. This is the belt to that suspenders.
 */
export function requireCsrfHeader(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("x-requested-with") !== "fetch") {
    return res.status(403).json({ success: false, code: "csrf", message: "Header X-Requested-With wajib" });
  }
  next();
}