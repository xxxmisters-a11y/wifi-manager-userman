import { config } from "./config.js";
import { logger } from "./logger.js";
import { alerts, settings } from "./db.js";
import { withTimeout, formatRupiah } from "./util.js";

const log = logger.child({ mod: "notify" });

const DEDUP_WINDOW_MS = 5 * 60_000;
const recent = new Map();

export { formatRupiah };

/**
 * Telegram credentials live in the settings table so the admin panel can rotate
 * them at runtime; .env stays the fallback for first boot and headless setups.
 */
export function telegramConfig() {
  const token = settings.get("telegram.token") || config.telegram.token;
  const chatId = settings.get("telegram.chat_id") || config.telegram.chatId;
  return { token, chatId, configured: Boolean(token && chatId) };
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * @returns {Promise<{ok: boolean, skipped?: boolean, error?: string}>}
 */
export async function sendTelegram(text, { dedupeKey, force = false } = {}) {
  if (dedupeKey && !force) {
    const last = recent.get(dedupeKey) ?? 0;
    if (Date.now() - last < DEDUP_WINDOW_MS) return { ok: false, skipped: true };
    recent.set(dedupeKey, Date.now());
    if (recent.size > 200) {
      const cutoff = Date.now() - DEDUP_WINDOW_MS;
      for (const [k, ts] of recent) if (ts < cutoff) recent.delete(k);
    }
  }

  const { token, chatId, configured } = telegramConfig();
  if (!configured) {
    log.debug("Telegram tidak dikonfigurasi, notifikasi dilewati");
    return { ok: false, skipped: true };
  }

  try {
    const res = await withTimeout(
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
      }),
      8_000,
      "telegram.send"
    );
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const detail = body.slice(0, 200);
      if (res.status === 401 || res.status === 400) {
        alerts.raise({
          level: "warn",
          kind: "telegram_auth",
          message: "Telegram menolak kredensial (token/chat id salah)",
          detail: { status: res.status, body: detail },
        });
      }
      throw new Error(`HTTP ${res.status} ${detail}`);
    }
    alerts.resolve("telegram_failing");
    return { ok: true };
  } catch (err) {
    log.warn("Gagal kirim Telegram", { error: err.message });
    alerts.raise({
      level: "warn",
      kind: "telegram_failing",
      message: "Gagal mengirim notifikasi Telegram",
      detail: { error: err.message },
    });
    return { ok: false, error: err.message };
  }
}

export const notify = {
  async paymentMatched({ txId, amount, order }) {
    alerts.resolve("unmatched_payment");
    return sendTelegram(
      `✅ <b>Pembayaran diterima</b>\n` +
        `Nominal: <b>${formatRupiah(amount)}</b>\n` +
        `Order: <code>${escapeHtml(order.ref || order.id)}</code>\n` +
        `TxID: <code>${escapeHtml(txId)}</code>`,
      { dedupeKey: `paid:${txId}` }
    );
  },

  async unmatchedPayment({ txId, amount }) {
    return sendTelegram(
      `⚠️ <b>Pembayaran tanpa order</b>\n` +
        `Nominal: <b>${formatRupiah(amount)}</b>\n` +
        `TxID: <code>${escapeHtml(txId)}</code>\n\n` +
        `Dana masuk tanpa order yang cocok — perlu tindak manual.`,
      { dedupeKey: `unmatched:${txId}` }
    );
  },

  async sessionInvalid(reason) {
    return sendTelegram(
      `🔴 <b>Session GoPay tidak valid</b>\n${escapeHtml(reason)}\n\n` +
        `Pembayaran berhenti diproses sampai login ulang.\n` +
        `Buka admin panel → Login Session, atau jalankan <code>node login-otp.js</code> ` +
        `lalu <code>pm2 restart gopay-gateway</code>.`,
      { dedupeKey: "session_invalid" }
    );
  },

  async pollFailing(error, attempts) {
    return sendTelegram(
      `⚠️ <b>Polling GoPay gagal</b> (${attempts}x)\n${escapeHtml(error)}`,
      { dedupeKey: "poll_failing" }
    );
  },

  async webhookFailed({ orderId, url, attempts, error }) {
    return sendTelegram(
      `⚠️ <b>Webhook gagal</b>\nOrder: <code>${escapeHtml(orderId)}</code>\n` +
        `URL: ${escapeHtml(url)}\nPercobaan: ${attempts}\nError: ${escapeHtml(error ?? "-")}`,
      { dedupeKey: `webhook:${orderId}` }
    );
  },

  async test(text) {
    return sendTelegram(
      text ??
        `🔔 <b>Test notifikasi</b>\nGateway aktif pada ${new Date().toLocaleString("id-ID")}`,
      { force: true }
    );
  },
};

export default notify;