import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import express from "express";
import cookieParser from "cookie-parser";
import QRCode from "qrcode";
import { config } from "./src/config.js";
import { logger } from "./src/logger.js";
import {
  getDb,
  orders,
  payments,
  webhooks,
  alerts,
  audit,
  apiKeys,
  sessions,
  loginAttempts,
} from "./src/db.js";
import { ConflictError, NotFoundError, ValidationError } from "./src/errors.js";
import { errorHandler, notFoundHandler } from "./src/http.js";
import { createRateLimiter } from "./src/ratelimit.js";
import * as runtime from "./src/runtime.js";
import {
  COOKIE_NAME,
  cookieOptions,
  destroySession,
  issueSession,
  activePasswordHash,
  verifyPassword,
  setPassword,
  requireAdmin,
  requireCsrfHeader,
} from "./src/adminauth.js";
import { fingerprint } from "./src/auth.js";
import { GoPayMerchant } from "gobiz-pay";
import { inspectQris } from "./src/qris.js";
import { notify, telegramConfig } from "./src/notify.js";
import { getGoPayClient } from "./src/gopay.js";
import { getPoller } from "./src/poller.js";
import { stats as orderStats } from "./src/orders.js";
import { clampInt, maskSecret, withTimeout, randomId } from "./src/util.js";

const execFileAsync = promisify(execFile);
const log = logger.child({ mod: "admin" });

const PORT = Number.parseInt(process.env.ADMIN_PORT || "3045", 10);
const PUBLIC_DIR = path.resolve("public");
const startedAt = Date.now();

getDb();

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'"
  );
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 20,
  name: "admin-login",
});

// --------------------------------------------------------------- auth ----

app.post("/api/login", loginLimiter, (req, res) => {
  const { username, password } = req.body ?? {};
  const ip = req.ip ?? "unknown";

  if (loginAttempts.blocked(ip)) {
    log.warn("Login diblokir sementara", { ip });
    return res.status(429).json({
      success: false,
      code: "too_many_attempts",
      message: "Terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.",
    });
  }

  const expectedUser = runtime.adminUsername();
  const stored = activePasswordHash();
  const ok =
    typeof username === "string" &&
    username === expectedUser &&
    stored.length > 0 &&
    verifyPassword(String(password ?? ""), stored);

  if (!ok) {
    loginAttempts.record(ip, false);
    audit.write({ actor: "anonymous", action: "admin.login_failed", detail: { username }, ip });
    log.warn("Login admin gagal", { ip, username });
    return res.status(401).json({ success: false, message: "Username atau password salah" });
  }

  loginAttempts.record(ip, true);
  const id = issueSession({ username, ip, userAgent: req.get("user-agent") });
  audit.write({ actor: username, action: "admin.login", ip });
  res.cookie(COOKIE_NAME, id, cookieOptions());
  res.json({ success: true, data: { username } });
});

app.post("/api/logout", requireCsrfHeader, (req, res) => {
  const id = req.cookies?.[COOKIE_NAME];
  const session = id ? sessions.get(id) : null;
  destroySession(id);
  res.clearCookie(COOKIE_NAME, { path: "/" });
  if (session) audit.write({ actor: session.username, action: "admin.logout", ip: req.ip });
  res.json({ success: true });
});

app.get("/api/me", requireAdmin, (req, res) => {
  const stored = activePasswordHash();
  res.json({
    success: true,
    data: {
      username: req.admin.username,
      // Distinguishes a first-run install that has no password yet.
      password_configured: stored.length > 0,
      using_env_password: !runtime.get(runtime.KEYS.adminPasswordHash) && stored.length > 0,
    },
  });
});

/**
 * First-run setup: only reachable while no password exists anywhere. Without
 * this, a fresh clone has a panel that nobody can log in to.
 */
app.get("/api/setup/status", (req, res) => {
  res.json({ success: true, data: { configured: activePasswordHash().length > 0 } });
});

app.post("/api/setup", loginLimiter, (req, res) => {
  if (activePasswordHash()) {
    return res.status(409).json({ success: false, message: "Admin sudah dikonfigurasi" });
  }
  const { username, password } = req.body ?? {};
  try {
    if (username) runtime.set(runtime.KEYS.adminUsername, String(username).slice(0, 40));
    setPassword(String(password ?? ""));
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
  audit.write({ actor: "setup", action: "admin.setup", detail: { username }, ip: req.ip });
  res.json({ success: true, message: "Admin berhasil dibuat. Silakan login." });
});

app.post("/api/change-password", requireAdmin, requireCsrfHeader, (req, res) => {
  const { current_password, new_password, confirm_password } = req.body ?? {};
  if (new_password !== confirm_password) {
    return res.status(400).json({ success: false, message: "Konfirmasi password tidak cocok" });
  }
  if (!verifyPassword(String(current_password ?? ""), activePasswordHash())) {
    audit.write({ actor: req.admin.username, action: "admin.password_change_failed", ip: req.ip });
    return res.status(403).json({ success: false, message: "Password saat ini salah" });
  }
  try {
    setPassword(String(new_password ?? ""));
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
  // Other sessions must not survive a credential change.
  sessions.deleteAllFor(req.admin.username);
  audit.write({ actor: req.admin.username, action: "admin.password_change", ip: req.ip });
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.json({ success: true, message: "Password diganti. Silakan login ulang." });
});

// ------------------------------------------------------------- monitor ----

const gatewayBase = `http://127.0.0.1:${config.port}`;

async function gatewayFetch(pathname, { timeoutMs = 5000, method = "GET", body } = {}) {
  const key = runtime.activeApiKey();
  const res = await withTimeout(
    fetch(`${gatewayBase}${pathname}`, {
      method,
      headers: { "X-Api-Key": key, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }),
    timeoutMs,
    `gateway ${pathname}`
  );
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { success: false, message: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

app.get("/api/status", requireAdmin, async (req, res) => {
  const [health, sessionInfo] = await Promise.all([
    gatewayFetch("/v1/health").catch((err) => ({ status: 0, json: { message: err.message } })),
    gatewayFetch("/v1/session", { timeoutMs: 12_000 }).catch((err) => ({
      status: 0,
      json: { success: false, message: err.message },
    })),
  ]);

  const cachePath = path.resolve(config.cachePath);
  const stats = orderStats();

  res.json({
    success: true,
    data: {
      gateway: {
        online: health.status === 200,
        status: health.json?.data?.status ?? "offline",
        uptime_seconds: health.json?.data?.uptime_seconds ?? 0,
        upstream: health.json?.data?.upstream ?? null,
        poller: health.json?.data?.poller ?? null,
      },
      session: {
        token_status:
          sessionInfo.json?.data?.status ?? (sessionInfo.status === 0 ? "unknown" : "invalid"),
        checked_at: sessionInfo.json?.data?.checked_at ?? null,
        reason: sessionInfo.json?.data?.reason ?? sessionInfo.json?.message ?? null,
      },
      cache: {
        exists: fs.existsSync(cachePath),
        mtime: fs.existsSync(cachePath) ? fs.statSync(cachePath).mtime.toISOString() : null,
      },
      orders: stats,
      alerts: health.json?.data?.alerts ?? alerts.open(),
      webhooks: webhooks.stats(),
      telegram: telegramConfig().configured,
      admin_uptime: Math.floor((Date.now() - startedAt) / 1000),
    },
  });
});

app.get("/api/orders", requireAdmin, (req, res) => {
  const limit = clampInt(req.query.limit, { min: 1, max: 100, fallback: 25 });
  const offset = clampInt(req.query.offset, { min: 0, max: 1_000_000, fallback: 0 });
  const status = ["pending", "paid", "expired", "cancelled", "all"].includes(req.query.status)
    ? req.query.status
    : "all";
  const search = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : undefined;
  const items = orders.list({ status, limit, offset, search });
  res.json({
    success: true,
    data: {
      items: items.map((o) => ({
        id: o.id,
        ref: o.ref,
        amount: o.amount,
        base_amount: o.baseAmount,
        status: o.status,
        created_at: o.createdAt,
        expires_at: o.expiresAt,
        paid_at: o.paidAt,
        paid_tx_id: o.paidTxId,
        webhook_url: o.webhookUrl,
      })),
      total: orders.count({ status, search }),
      limit,
      offset,
    },
  });
});

app.get("/api/orders/:id", requireAdmin, async (req, res) => {
  const order = orders.get(req.params.id) ?? orders.getByRef(req.params.id);
  if (!order) throw new NotFoundError("Order tidak ditemukan");
  const qrisImage = await QRCode.toDataURL(order.qrisCode, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 400,
  });
  res.json({
    success: true,
    data: { ...order, qris_image: qrisImage },
  });
});

app.post("/api/orders/:id/cancel", requireAdmin, requireCsrfHeader, (req, res) => {
  const order = orders.get(req.params.id) ?? orders.getByRef(req.params.id);
  if (!order) throw new NotFoundError("Order tidak ditemukan");
  if (!orders.cancel(order.id, "cancelled_by_admin")) {
    throw new ConflictError(`Order berstatus ${order.status}, tidak bisa dibatalkan`);
  }
  audit.write({
    actor: req.admin.username,
    action: "order.cancel",
    detail: { id: order.id },
    ip: req.ip,
  });
  res.json({ success: true, data: orders.get(order.id) });
});

app.get("/api/payments", requireAdmin, (req, res) => {
  const limit = clampInt(req.query.limit, { min: 1, max: 100, fallback: 25 });
  res.json({
    success: true,
    data: { items: payments.list({ limit }), unmatched: payments.unmatched(20) },
  });
});

app.get("/api/webhooks", requireAdmin, (req, res) => {
  const limit = clampInt(req.query.limit, { min: 1, max: 100, fallback: 25 });
  res.json({
    success: true,
    data: {
      items: webhooks.list({ limit, status: req.query.status }),
      stats: webhooks.stats(),
    },
  });
});

app.post("/api/webhooks/:id/retry", requireAdmin, requireCsrfHeader, (req, res) => {
  if (!webhooks.requeue(req.params.id)) {
    throw new ConflictError("Webhook bukan status failed");
  }
  audit.write({
    actor: req.admin.username,
    action: "webhook.retry",
    detail: { id: req.params.id },
    ip: req.ip,
  });
  res.json({ success: true });
});

// ------------------------------------------------------------ settings ----

app.get("/api/config", requireAdmin, (req, res) => {
  const qris = runtime.qrisStatic();
  let qrisInfo = null;
  if (qris) {
    try {
      const info = inspectQris(qris);
      qrisInfo = {
        merchant: info.merchantName,
        city: info.merchantCity,
        length: qris.length,
        source: runtime.get(runtime.KEYS.qrisStatic) ? "panel" : "env",
      };
    } catch (err) {
      qrisInfo = { error: err.message, source: "invalid" };
    }
  }
  const key = runtime.activeApiKey();
  res.json({
    success: true,
    data: {
      port: config.port,
      environment: config.env,
      api_key_masked: maskSecret(key, 4, 4),
      api_key_source: runtime.get(runtime.KEYS.apiKey) ? "panel" : "env",
      qris: qrisInfo,
      telegram: {
        configured: telegramConfig().configured,
        token_masked: maskSecret(telegramConfig().token, 6, 4),
        chat_id: telegramConfig().chatId,
      },
      webhook_secret_configured: Boolean(
        runtime.get(runtime.KEYS.webhookSecret) || config.webhook.secret
      ),
      order: {
        default_ttl_ms: config.order.defaultTtlMs,
        unique_offset_min: config.order.uniqueOffsetMin,
        unique_offset_max: config.order.uniqueOffsetMax,
      },
      poll_interval_ms: config.poll.intervalMs,
    },
  });
});

app.post("/api/config/qris", requireAdmin, requireCsrfHeader, (req, res) => {
  const { qris } = req.body ?? {};
  const info = runtime.validateAndStoreQris(qris);
  alerts.resolve("qris_invalid");
  audit.write({
    actor: req.admin.username,
    action: "config.qris",
    detail: { merchant: info.merchantName, length: String(qris).length },
    ip: req.ip,
  });
  res.json({
    success: true,
    message: "QRIS statis tersimpan dan valid. Berlaku langsung tanpa restart.",
    data: { merchant: info.merchantName, city: info.merchantCity },
  });
});

app.post("/api/config/api-key", requireAdmin, requireCsrfHeader, (req, res) => {
  const { api_key } = req.body ?? {};
  const value = String(api_key ?? "").trim();
  if (value.length < 32) {
    throw new ValidationError("API key minimal 32 karakter");
  }
  if (!/^[A-Za-z0-9._~-]+$/.test(value)) {
    throw new ValidationError("API key hanya boleh huruf, angka, dan . _ ~ -");
  }
  runtime.set(runtime.KEYS.apiKey, value);
  audit.write({ actor: req.admin.username, action: "config.api_key", ip: req.ip });
  res.json({
    success: true,
    message: "API key diganti. Semua klien harus memakai key baru mulai sekarang.",
    data: { api_key_masked: maskSecret(value, 4, 4) },
  });
});

app.post("/api/config/telegram", requireAdmin, requireCsrfHeader, async (req, res) => {
  const { bot_token, chat_id } = req.body ?? {};
  if (bot_token !== undefined && bot_token !== "") {
    const token = String(bot_token).trim();
    if (!/^\d{6,12}:[A-Za-z0-9_-]{30,}$/.test(token)) {
      throw new ValidationError("Format bot token tidak valid");
    }
    runtime.set(runtime.KEYS.telegramToken, token);
  }
  if (chat_id !== undefined && chat_id !== "") {
    const chat = String(chat_id).trim();
    if (!/^-?\d{5,20}$/.test(chat)) {
      throw new ValidationError("chat_id harus berupa angka (boleh diawali -)");
    }
    runtime.set(runtime.KEYS.telegramChatId, chat);
  }
  audit.write({ actor: req.admin.username, action: "config.telegram", ip: req.ip });
  res.json({
    success: true,
    message: "Konfigurasi Telegram tersimpan.",
    data: {
      configured: telegramConfig().configured,
      token_masked: maskSecret(telegramConfig().token, 6, 4),
      chat_id: telegramConfig().chatId,
    },
  });
});

app.post("/api/config/webhook-secret", requireAdmin, requireCsrfHeader, (req, res) => {
  const { secret } = req.body ?? {};
  const value = String(secret ?? "").trim();
  if (value && value.length < 16) {
    throw new ValidationError("Secret minimal 16 karakter");
  }
  runtime.set(runtime.KEYS.webhookSecret, value);
  audit.write({ actor: req.admin.username, action: "config.webhook_secret", ip: req.ip });
  res.json({ success: true, message: value ? "Secret webhook tersimpan." : "Secret webhook dihapus." });
});

app.post("/api/telegram/test", requireAdmin, requireCsrfHeader, async (req, res) => {
  const result = await notify.test();
  if (!result.ok) {
    return res.status(502).json({
      success: false,
      message: result.skipped
        ? "Telegram belum dikonfigurasi (token/chat id kosong)"
        : `Gagal kirim: ${result.error}`,
    });
  }
  res.json({ success: true, message: "Pesan uji terkirim" });
});

app.get("/api/keys", requireAdmin, (req, res) => {
  res.json({ success: true, data: apiKeys.list() });
});

app.post("/api/keys", requireAdmin, requireCsrfHeader, (req, res) => {
  const label = String(req.body?.label ?? "").trim();
  const scopes = Array.isArray(req.body?.scopes) ? req.body.scopes : ["read", "write"];
  if (label.length < 2) throw new ValidationError("Label minimal 2 karakter");
  const allowed = ["read", "write", "admin"];
  if (scopes.length === 0 || scopes.some((s) => !allowed.includes(s))) {
    throw new ValidationError("Scopes tidak valid");
  }
  const secret = `gpk_${crypto.randomBytes(24).toString("hex")}`;
  apiKeys.insert({
    id: randomId(),
    label,
    keyHash: fingerprint(secret),
    keyPrefix: secret.slice(0, 10),
    scopes: scopes.join(","),
  });
  audit.write({ actor: req.admin.username, action: "apikey.create", detail: { label, scopes }, ip: req.ip });
  res.status(201).json({ success: true, data: { key: secret, label, scopes } });
});

app.delete("/api/keys/:id", requireAdmin, requireCsrfHeader, (req, res) => {
  if (req.params.id === "env") throw new ConflictError("Key .env tidak bisa dicabut dari panel");
  if (!apiKeys.revoke(req.params.id)) throw new NotFoundError("Key tidak ditemukan");
  audit.write({ actor: req.admin.username, action: "apikey.revoke", detail: { id: req.params.id }, ip: req.ip });
  res.json({ success: true });
});

// ------------------------------------------------------------------ OTP ----

let pendingOtp = null; // { merchant, phone, createdAt }

app.post("/api/otp/request", requireAdmin, requireCsrfHeader, async (req, res) => {
  const { phone } = req.body ?? {};
  const normalized = String(phone ?? "").replace(/[\s-]/g, "").replace(/^0/, "");
  if (!/^[0-9]{8,15}$/.test(normalized)) {
    throw new ValidationError("Nomor HP tidak valid (8-15 digit, tanpa 0 di depan)");
  }
  if (pendingOtp && Date.now() - pendingOtp.createdAt < 30_000) {
    throw new ConflictError("OTP sudah dikirim baru saja. Tunggu 30 detik sebelum minta ulang.");
  }
  const merchant = new GoPayMerchant({ cachePath: path.resolve(config.cachePath) });
  await withTimeout(merchant.requestPhoneOtp(normalized, "62"), 20_000, "requestOtp");
  pendingOtp = { merchant, phone: normalized, createdAt: Date.now() };
  audit.write({ actor: req.admin.username, action: "otp.request", ip: req.ip });
  res.json({ success: true, message: "OTP terkirim. Cek SMS/WhatsApp." });
});

app.post("/api/otp/verify", requireAdmin, requireCsrfHeader, async (req, res) => {
  const { otp } = req.body ?? {};
  if (!pendingOtp) {
    throw new ConflictError("Belum ada permintaan OTP. Kirim OTP terlebih dahulu.");
  }
  if (Date.now() - pendingOtp.createdAt > 10 * 60_000) {
    pendingOtp = null;
    throw new ConflictError("Permintaan OTP kedaluwarsa. Minta kode baru.");
  }
  if (!/^[0-9]{4,8}$/.test(String(otp ?? ""))) {
    throw new ValidationError("Kode OTP tidak valid");
  }
  await withTimeout(pendingOtp.merchant.loginWithPhone(String(otp)), 20_000, "verifyOtp");
  pendingOtp = null;

  // Pick up the fresh token immediately: no restart, no dropped payments.
  const client = getGoPayClient();
  client.refreshFromCache({ force: true });
  alerts.resolve("session_invalid");

  const poller = getPoller();
  if (!poller.snapshot().running) poller.start();

  audit.write({ actor: req.admin.username, action: "otp.verify", ip: req.ip });
  res.json({
    success: true,
    message: "Login berhasil. Session baru langsung dipakai oleh gateway.",
  });
});

app.get("/api/otp/pending", requireAdmin, (req, res) => {
  res.json({
    success: true,
    data: pendingOtp
      ? { phone: maskSecret(pendingOtp.phone, 2, 2), age_seconds: Math.floor((Date.now() - pendingOtp.createdAt) / 1000) }
      : null,
  });
});

// ------------------------------------------------------------ operation ----

app.post("/api/restart", requireAdmin, requireCsrfHeader, async (req, res) => {
  try {
    await execFileAsync("pm2", ["restart", "gopay-gateway"], { timeout: 20_000 });
    audit.write({ actor: req.admin.username, action: "gateway.restart", ip: req.ip });
    res.json({ success: true, message: "Gateway di-restart" });
  } catch (err) {
    res.status(500).json({ success: false, message: `PM2 gagal: ${err.message}` });
  }
});

app.get("/api/logs", requireAdmin, (req, res) => {
  // Whitelist by filename shape, then resolve inside the log dir: a crafted
  // name like "../../.env" must never escape the directory.
  const requested = String(req.query.file ?? "");
  if (!/^[A-Za-z0-9._-]+\.log$/.test(requested)) {
    throw new ValidationError("Nama file log tidak valid");
  }
  const full = path.resolve(config.logDir, requested);
  if (!full.startsWith(path.resolve(config.logDir) + path.sep) && full !== path.resolve(config.logDir)) {
    throw new ValidationError("Path log di luar direktori");
  }
  if (!fs.existsSync(full)) {
    return res.json({ success: true, data: { file: requested, content: "", exists: false } });
  }
  const stat = fs.statSync(full);
  const maxBytes = 256 * 1024;
  const start = Math.max(0, stat.size - maxBytes);
  const fd = fs.openSync(full, "r");
  const buffer = Buffer.alloc(Math.min(maxBytes, stat.size - start));
  fs.readSync(fd, buffer, 0, buffer.length, start);
  fs.closeSync(fd);

  res.json({
    success: true,
    data: {
      file: requested,
      content: buffer.toString("utf8"),
      size: stat.size,
      mtime: stat.mtime.toISOString(),
      truncated: start > 0,
      exists: true,
    },
  });
});

app.get("/api/logs/files", requireAdmin, (req, res) => {
  const dir = path.resolve(config.logDir);
  if (!fs.existsSync(dir)) return res.json({ success: true, data: [] });
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".log"))
    .map((f) => {
      const stat = fs.statSync(path.join(dir, f));
      return { name: f, size: stat.size, mtime: stat.mtime.toISOString() };
    })
    .sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
  res.json({ success: true, data: files });
});

app.get("/api/audit", requireAdmin, (req, res) => {
  res.json({ success: true, data: audit.list(clampInt(req.query.limit, { min: 1, max: 500, fallback: 100 })) });
});

app.get("/api/alerts", requireAdmin, (req, res) => {
  res.json({ success: true, data: { open: alerts.open(), recent: alerts.recent(30) } });
});

app.get("/api/sessions", requireAdmin, (req, res) => {
  res.json({ success: true, data: sessions.list() });
});

app.post("/api/sessions/revoke-all", requireAdmin, requireCsrfHeader, (req, res) => {
  const count = sessions.deleteAllFor(req.admin.username);
  audit.write({ actor: req.admin.username, action: "admin.revoke_all", detail: { count }, ip: req.ip });
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.json({ success: true, message: `${count} sesi dicabut` });
});

// ----------------------------------------------------------- frontend ----

app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    extensions: ["html"],
    maxAge: config.isProduction ? "1h" : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-store");
    },
  })
);

app.get("/", (req, res) => res.redirect("/dashboard.html"));

app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(PORT, "127.0.0.1", () => {
  log.info("Admin panel listening", { port: PORT, url: `http://127.0.0.1:${PORT}` });
  if (!activePasswordHash()) {
    log.warn("Belum ada password admin — buka panel dan jalankan setup awal.");
  }
});

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  log.info("Admin panel berhenti", { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

export { app };