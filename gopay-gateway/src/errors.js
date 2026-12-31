/**
 * Error types with HTTP semantics so the transport layer never has to guess
 * which status code a failure deserves.
 */
export class AppError extends Error {
  constructor(message, { status = 500, code = "internal_error", expose = true, details } = {}) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.expose = expose;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message, details) {
    super(message, { status: 400, code: "validation_error", details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "API key tidak valid") {
    super(message, { status: 401, code: "unauthorized" });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Tidak ditemukan") {
    super(message, { status: 404, code: "not_found" });
  }
}

export class ConflictError extends AppError {
  constructor(message, details) {
    super(message, { status: 409, code: "conflict", details });
  }
}

export class RateLimitError extends AppError {
  constructor(retryAfterSeconds, message = "Terlalu banyak permintaan") {
    super(message, { status: 429, code: "rate_limited" });
    this.retryAfter = retryAfterSeconds;
  }
}

export class UpstreamError extends AppError {
  constructor(message, details) {
    super(message, { status: 502, code: "upstream_error", details });
  }
}

export class SessionInvalidError extends AppError {
  constructor(message = "Session GoPay tidak valid. Login OTP ulang diperlukan.") {
    super(message, { status: 503, code: "session_invalid" });
  }
}

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
}