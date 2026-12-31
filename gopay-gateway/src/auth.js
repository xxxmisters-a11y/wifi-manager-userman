import { config } from "./config.js";
import { apiKeys } from "./db.js";
import { activeApiKey } from "./runtime.js";
import { sha256, timingSafeEqual } from "./util.js";
import { UnauthorizedError } from "./errors.js";

const TOUCH_INTERVAL_MS = 60_000;
const lastTouch = new Map();

/**
 * Keys are compared as SHA-256 digests, so timing and length differences in the
 * raw secret never leak through comparison. The env key is seeded as a virtual
 * row with full scopes and short-circuits the database lookup.
 */
export function fingerprint(apiKey) {
  return sha256(`gopay-gateway:v1:${apiKey}`);
}

export function seedEnvKey() {
  const current = activeApiKey();
  const hash = fingerprint(current);
  if (apiKeys.findByHash(hash)) return;
  apiKeys.insert({
    id: "env",
    label: "API_KEY from .env",
    keyHash: hash,
    keyPrefix: current.slice(0, 6),
    scopes: "read,write,admin",
  });
}

export function resolveApiKey(raw) {
  if (!raw) return null;
  const candidate = String(raw).trim();
  if (candidate.length < 8) return null;

  // Rotating the key in the admin panel must take effect immediately, so the
  // active value is read per request rather than captured at boot.
  if (timingSafeEqual(candidate, activeApiKey())) {
    return { id: "env", label: "env", scopes: ["read", "write", "admin"] };
  }

  const row = apiKeys.findByHash(fingerprint(candidate));
  if (!row) return null;

  const now = Date.now();
  const previous = lastTouch.get(row.id) ?? 0;
  if (now - previous > TOUCH_INTERVAL_MS) {
    lastTouch.set(row.id, now);
    apiKeys.touch(row.id);
  }
  return { id: row.id, label: row.label, scopes: row.scopes.split(",") };
}

function extractKey(req) {
  const header = req.get("x-api-key");
  if (header) return header;
  const auth = req.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return req.query.api_key;
}

/**
 * @param {string[]} scopes scopes required for the route
 */
export function requireApiKey(scopes = ["read"]) {
  return (req, res, next) => {
    const raw = extractKey(req);
    if (!raw) return next(new UnauthorizedError("API key wajib disertakan"));

    const identity = resolveApiKey(raw);
    if (!identity) return next(new UnauthorizedError("API key tidak valid"));

    const missing = scopes.filter((scope) => !identity.scopes.includes(scope));
    if (missing.length > 0) {
      const err = new UnauthorizedError(`Scope tidak mencukupi: ${missing.join(", ")}`);
      err.code = "insufficient_scope";
      return next(err);
    }

    req.apiKeyId = identity.id;
    req.apiKeyLabel = identity.label;
    next();
  };
}

export default requireApiKey;