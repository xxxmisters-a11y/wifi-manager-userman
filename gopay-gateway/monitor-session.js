/**
 * Session health probe.
 *
 * Runs as a short-lived process (PM2 cron or system cron). It exits non-zero when
 * the gateway cannot confirm a valid GoPay session, so an external monitor can
 * alert on it, and it sends a Telegram message directly when credentials are
 * present — independent of the gateway process being healthy.
 */
import "dotenv/config";
import path from "node:path";
import { logger, closeLogger } from "./src/logger.js";
import { config } from "./src/config.js";
import { get as getSetting, KEYS } from "./src/runtime.js";
import { alerts } from "./src/db.js";
import { withTimeout } from "./src/util.js";

const log = logger.child({ mod: "monitor" });

const BASE = `http://127.0.0.1:${config.port}`;
const API_KEY = getSetting(KEYS.apiKey) || config.apiKey;

async function sendTelegram(text) {
  const token = getSetting(KEYS.telegramToken) || config.telegram.token;
  const chatId = getSetting(KEYS.telegramChatId) || config.telegram.chatId;
  if (!token || !chatId) return false;
  try {
    const res = await withTimeout(
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
      }),
      8000,
      "telegram"
    );
    return res.ok;
  } catch (err) {
    log.warn("Gagal kirim Telegram", { error: err.message });
    return false;
  }
}

async function probe() {
  const res = await withTimeout(
    fetch(`${BASE}/v1/session`, { headers: { "X-Api-Key": API_KEY } }),
    15_000,
    "session probe"
  );
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Respons tidak valid (HTTP ${res.status})`);
  }
  if (!body.success) throw new Error(body.message || `HTTP ${res.status}`);
  return body.data;
}

try {
  const status = await probe();

  if (status.status === "valid") {
    alerts.resolve("session_invalid");
    log.info("Session valid");
    process.exitCode = 0;
  } else {
    alerts.raise({
      level: "critical",
      kind: "session_invalid",
      message: "Session GoPay tidak valid — login OTP ulang diperlukan",
      detail: { reason: status.reason ?? null },
    });
    // Dedupe is handled at the notification layer; a 15-minute cadence is fine.
    await sendTelegram(
      `🔴 <b>Session GoPay tidak valid</b>\n${status.reason ?? ""}\n\n` +
        `Login ulang: buka admin panel → Login Session, atau <code>node login-otp.js</code> ` +
        `lalu <code>pm2 restart gopay-gateway</code>.`
    );
    log.error("Session tidak valid", { reason: status.reason });
    process.exitCode = 1;
  }
} catch (err) {
  log.error("Probe gagal", { error: err.message });
  await sendTelegram(`⚠️ <b>Gateway tidak bisa dihubungi</b>\n${err.message}`);
  process.exitCode = 1;
} finally {
  closeLogger();
}