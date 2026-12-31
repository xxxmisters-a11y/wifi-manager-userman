import { AppError } from "./errors.js";
import { logger } from "./logger.js";
import { randomId } from "./util.js";

const log = logger.child({ mod: "http" });

/**
 * Attach a request id and a high-resolution timer to every request so log lines
 * and error responses can be correlated by a single value.
 */
export function requestContext(req, res, next) {
  req.id = req.get("x-request-id") || randomId("req_", 8);
  req.startedAt = process.hrtime.bigint();
  res.setHeader("X-Request-Id", req.id);
  next();
}

export function accessLog(req, res, next) {
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - req.startedAt) / 1e6;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "debug";
    log[level]("request", {
      id: req.id,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      status: res.statusCode,
      durationMs: Math.round(durationMs),
      ip: req.ip,
    });
  });
  next();
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    code: "not_found",
    message: `Route tidak ditemukan: ${req.method} ${req.originalUrl.split("?")[0]}`,
    request_id: req.id,
  });
}

// eslint-disable-next-line no-unused-vars -- Express identifies error middleware by arity
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return;

  if (err instanceof AppError) {
    if (err.retryAfter) res.setHeader("Retry-After", String(err.retryAfter));
    const body = {
      success: false,
      code: err.code,
      message: err.expose ? err.message : "Terjadi kesalahan internal",
      request_id: req.id,
    };
    if (err.details) body.details = err.details;
    if (err.status >= 500) log.error("Request gagal", { id: req.id, error: err.message });
    else log.debug("Request ditolak", { id: req.id, code: err.code });
    return res.status(err.status).json(body);
  }

  // body-parser surfaces malformed JSON as a SyntaxError with a status.
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      code: "invalid_json",
      message: "Body JSON tidak valid",
      request_id: req.id,
    });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      code: "payload_too_large",
      message: "Body terlalu besar",
      request_id: req.id,
    });
  }

  log.error("Unhandled error", { id: req.id, error: err?.message, stack: err?.stack });
  return res.status(500).json({
    success: false,
    code: "internal_error",
    message: "Terjadi kesalahan internal",
    request_id: req.id,
  });
}

/** Wraps async handlers so rejected promises reach the error middleware. */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
}