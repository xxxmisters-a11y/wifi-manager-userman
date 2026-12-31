import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const threshold = LEVELS[config.logLevel] ?? LEVELS.info;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
let stream = null;
let streamBytes = 0;
let streamDay = "";

function today() {
  return new Date().toISOString().slice(0, 10);
}

function rotateIfNeeded() {
  const day = today();
  const file = path.join(config.logDir, `app-${day}.log`);
  if (stream && day === streamDay && streamBytes < MAX_FILE_BYTES) return;

  stream?.end();
  streamDay = day;
  try {
    streamBytes = fs.existsSync(file) ? fs.statSync(file).size : 0;
    stream = fs.createWriteStream(file, { flags: "a", mode: 0o600 });
  } catch (err) {
    stream = null;
    process.stderr.write(`[LOGGER] Tidak bisa membuka ${file}: ${err.message}\n`);
  }
}

const SECRET_KEYS = /token|secret|password|api_key|apikey|authorization|otp|cookie/i;
const SECRET_PATTERNS = [
  /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g, // telegram bot token
  /(Bearer\s+)[A-Za-z0-9._-]{16,}/gi,
  /("(?:access_token|refresh_token|gopay_token)"\s*:\s*")[^"]+(")/gi,
];

function redactValue(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    let out = value;
    for (const re of SECRET_PATTERNS) out = out.replace(re, "$1[REDACTED]");
    return out.length > 2000 ? `${out.slice(0, 2000)}…` : out;
  }
  if (typeof value !== "object") return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (depth > 4) return "[depth-limit]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactValue(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRET_KEYS.test(k) ? "[REDACTED]" : redactValue(v, depth + 1);
  }
  return out;
}

function serialize(meta) {
  if (!meta) return "";
  const parts = [];
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue;
    const safe = redactValue(v);
    parts.push(`${k}=${typeof safe === "object" ? JSON.stringify(safe) : safe}`);
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

function emit(level, message, meta) {
  if (LEVELS[level] < threshold) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${redactValue(String(message))}${serialize(meta)}`;
  const target = LEVELS[level] >= LEVELS.error ? process.stderr : process.stdout;
  target.write(`${line}\n`);
  if (level === "debug" && config.env !== "production") return;
  rotateIfNeeded();
  // Observability must never take the process down.
  try {
    stream?.write(`${line}\n`);
    streamBytes += Buffer.byteLength(line) + 1;
  } catch {
    /* disk full or closed stream: console output still happened */
  }
}

export const logger = {
  debug: (msg, meta) => emit("debug", msg, meta),
  info: (msg, meta) => emit("info", msg, meta),
  warn: (msg, meta) => emit("warn", msg, meta),
  error: (msg, meta) => emit("error", msg, meta),
  child(bindings) {
    return {
      debug: (m, meta) => emit("debug", m, { ...bindings, ...meta }),
      info: (m, meta) => emit("info", m, { ...bindings, ...meta }),
      warn: (m, meta) => emit("warn", m, { ...bindings, ...meta }),
      error: (m, meta) => emit("error", m, { ...bindings, ...meta }),
    };
  },
};

export function closeLogger() {
  stream?.end();
  stream = null;
}

export default logger;