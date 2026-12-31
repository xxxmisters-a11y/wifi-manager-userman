import { prisma } from '../config/database';
import { getWhatsAppConfig, settingsService } from './settings.service';
import { logger } from '../utils/logger';

/** Normalisasi nomor HP Indonesia ke format wa-express (628xxx) */
export function normalizePhone(phone: string): string | null {
  let p = phone.replace(/\D/g, '');
  if (p.startsWith('0')) p = '62' + p.slice(1);
  if (!p.startsWith('62')) p = '62' + p;
  if (p.length < 10) return null;
  return p;
}

function gatewayBase(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/api\/?$/, '');
}

type WhatsAppSendResult = {
  ok: boolean;
  status?: number;
  detail?: string;
};

class WhatsAppService {
  async sendToPhoneDetailed(phone: string, text: string): Promise<WhatsAppSendResult> {
    try {
      const all = await settingsService.getAll();
      const cfg = getWhatsAppConfig(all);
      if (!cfg.enabled) return { ok: false, detail: 'Gateway WhatsApp nonaktif' };

      const to = normalizePhone(phone);
      if (!to) return { ok: false, detail: 'Nomor WhatsApp tidak valid' };
      const session = encodeURIComponent(cfg.session || 'default');
      const url = `${gatewayBase(cfg.url)}/api/messages/${session}/send-text`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.apiKey ? { 'x-api-key': cfg.apiKey } : {}),
        },
        body: JSON.stringify({ to, text }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        const raw = await res.text().catch(() => '');
        let detail = raw.slice(0, 300);
        try {
          const parsed = JSON.parse(raw);
          detail = String(parsed?.error || parsed?.message || detail).slice(0, 300);
        } catch {
          // respons non-JSON tetap aman dipotong untuk pesan diagnostik
        }
        logger.warn({ status: res.status, to, session: cfg.session, detail }, 'wa-express kirim gagal');
        return { ok: false, status: res.status, detail };
      }
      logger.info({ to, session: cfg.session }, 'WhatsApp terkirim via wa-express');
      return { ok: true, status: res.status };
    } catch (err: any) {
      const detail = err?.name === 'TimeoutError' || err?.name === 'AbortError'
        ? 'Gateway timeout setelah 10 detik'
        : String(err?.message || 'Gateway tidak terjangkau').slice(0, 300);
      logger.warn({ err: detail }, 'wa-express tidak terjangkau, WhatsApp dilewati');
      return { ok: false, detail };
    }
  }

  /**
   * Kirim teks lewat wa-express. Nama export lama dipertahankan agar seluruh
   * call site notifikasi tetap kompatibel dan tetap fail-safe.
   */
  async sendToPhone(phone: string, text: string): Promise<boolean> {
    return (await this.sendToPhoneDetailed(phone, text)).ok;
  }

  /** Kirim ke user berdasarkan ID (nomor diambil dari profil user) */
  async sendToUser(userId: string, text: string): Promise<boolean> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });
    if (!user?.phone) return false;
    return this.sendToPhone(user.phone, text);
  }
}

// Alias lama sengaja dipertahankan agar call site tidak perlu berubah.
export const wahaService = new WhatsAppService();
export const whatsappService = wahaService;
