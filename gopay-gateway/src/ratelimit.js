import { config } from "./config.js";
import { RateLimitError } from "./errors.js";

/**
 * Fixed-window limiter keyed by IP.
 *
 * In-process is deliberate: this gateway is a single PM2 fork, and a shared
 * store would add a dependency without changing the protection level. Entries
 * are swept lazily so a long-running process does not leak memory.
 */
export function createRateLimiter({
  windowMs = config.rateLimit.windowMs,
  max = config.rateLimit.max,
  keyFn,
  name = "global",
} = {}) {
  const hits = new Map();
  let lastSweep = Date.now();

  const sweep = (now) => {
    if (now - lastSweep < windowMs) return;
    lastSweep = now;
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
    // Hard cap: a spoofed-IP flood must not grow the map without bound.
    if (hits.size > 50_000) hits.clear();
  };

  return function rateLimit(req, res, next) {
    const now = Date.now();
    sweep(now);
    const key = keyFn ? keyFn(req) : req.ip;
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader("X-RateLimit-Limit", String(max));
      res.setHeader("X-RateLimit-Remaining", String(max - 1));
      return next();
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return next(new RateLimitError(retryAfter));
    }
    return next();
  };
}

export default createRateLimiter;