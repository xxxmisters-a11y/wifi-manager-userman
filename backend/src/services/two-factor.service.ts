import crypto from 'crypto';
import { prisma } from '../config/database';
import { whatsappService } from './waha.service';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

/**
 * 2FA admin: kode OTP 6 digit dikirim lewat WhatsApp gateway setelah password benar.
 * OTP disimpan di memori (hash SHA-256) — restart backend = minta OTP baru.
 *
 * Semantik keamanan:
 * - Rate limit penerbitan terlampaui → FAIL-CLOSED (429) agar penyerang tidak
 *   bisa membanjiri permintaan OTP untuk memaksa bypass.
 * - Gateway WhatsApp gagal mengirim / nonaktif → FAIL-OPEN (login lanjut tanpa OTP) dengan
 *   catatan log — kegagalan infrastruktur tidak boleh mengunci admin dari sistem.
 */

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const ISSUE_WINDOW_MS = 10 * 60 * 1000;
const MAX_ISSUES_PER_WINDOW = 5;

interface OtpEntry {
  hash: string;
  expiresAt: number;
  attempts: number;
}

const entries = new Map<string, OtpEntry>();
const issueLog = new Map<string, number[]>();

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export const twoFactorService = {
  /**
   * Terbitkan & kirim OTP ke HP admin.
   * Return `true` bila OTP terkirim (admin wajib verifikasi),
   * `false` bila 2FA tidak dapat ditegakkan (gateway WhatsApp mati/gagal kirim → fail-open).
   * Throw 429 bila melebihi batas penerbitan (fail-closed).
   */
  async issueOtp(userId: string): Promise<boolean> {
    const now = Date.now();

    // Rate limit penerbitan per user
    const log = (issueLog.get(userId) ?? []).filter((t) => now - t < ISSUE_WINDOW_MS);
    if (log.length >= MAX_ISSUES_PER_WINDOW) {
      throw new AppError('Terlalu banyak permintaan OTP. Coba lagi dalam beberapa menit.', 429);
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, fullName: true, username: true },
    });
    if (!user?.phone) return false; // tanpa nomor HP → tidak bisa menegakkan 2FA

    const code = String(Math.floor(100000 + Math.random() * 900000));
    entries.set(userId, { hash: hashCode(code), expiresAt: now + OTP_TTL_MS, attempts: 0 });
    log.push(now);
    issueLog.set(userId, log);

    const sent = await whatsappService
      .sendToPhone(
        user.phone,
        `🔐 Kode login 2FA Anda: *${code}*\n\nBerlaku 5 menit. Jangan bagikan kode ini ke siapa pun.\n\n${user.fullName || user.username}`
      )
      .catch((err) => {
        logger.warn({ err, userId }, '[2fa] gagal kirim OTP via WhatsApp gateway');
        return false;
      });

    if (!sent) {
      // Fail-open: gateway WhatsApp bermasalah — jangan kunci admin, tapi jejak di log
      entries.delete(userId);
      logger.warn({ userId }, '[2fa] OTP tidak terkirim — login dilanjutkan tanpa 2FA (fail-open)');
      return false;
    }

    logger.info({ userId }, '[2fa] OTP terkirim via WhatsApp');
    return true;
  },

  /** Verifikasi OTP; true = sah (entry otomatis dihapus) */
  verifyOtp(userId: string, code: string): void {
    const entry = entries.get(userId);
    if (!entry) {
      throw new AppError('Kode OTP tidak ditemukan atau sudah kedaluwarsa. Silakan login ulang.', 400);
    }
    if (Date.now() > entry.expiresAt) {
      entries.delete(userId);
      throw new AppError('Kode OTP kedaluwarsa. Silakan login ulang.', 400);
    }
    if (entry.attempts >= MAX_ATTEMPTS) {
      entries.delete(userId);
      throw new AppError('Terlalu banyak percobaan salah. Silakan login ulang.', 429);
    }
    if (entry.hash !== hashCode(code.trim())) {
      entry.attempts += 1;
      throw new AppError(`Kode OTP salah. Sisa percobaan: ${MAX_ATTEMPTS - entry.attempts}.`, 400);
    }
    entries.delete(userId);
  },
};
