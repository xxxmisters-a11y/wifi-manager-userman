import { prisma } from '../config/database';
import { settingsService } from './settings.service';
import { wahaService } from './waha.service';
import { logger } from '../utils/logger';

/**
 * R2 — Alert stok voucher menipis.
 * Dipanggil setelah sebuah voucher terjual (SALDO & QRIS). Bila stok online
 * sebuah profil turun di bawah `lowStockThreshold` → WA ke admin SEKALI,
 * lalu senyap sampai stok diisi ulang di atas ambang (re-arm otomatis).
 */

const alerted = new Map<string, true>();

export const stockAlertService = {
  async checkAndAlert(profileId: string): Promise<void> {
    try {
      const threshold = await settingsService.getNumber('lowStockThreshold');
      if (threshold <= 0) return;

      const profile = await prisma.voucherProfile.findUnique({
        where: { id: profileId },
        select: { name: true },
      });
      if (!profile) return;

      const stock = await prisma.voucherCode.count({
        where: { profileId, status: 'AVAILABLE', isOffline: false },
      });

      if (stock >= threshold) {
        alerted.delete(profileId); // restock — izinkan alert berikutnya
        return;
      }
      if (alerted.has(profileId)) return; // sudah diperingatkan, tunggu restock
      alerted.set(profileId, true);

      const appName = await settingsService.getString('appName');
      const phone = await settingsService.getString('businessPhone');
      if (phone) {
        await wahaService
          .sendToPhone(
            phone,
            `⚠️ *Stok Voucher Menipis*\n\nPaket "${profile.name}" tersisa ${stock} voucher (ambang ${threshold}).\nSegera generate batch baru agar penjualan online tidak berhenti.\n\n— ${appName}`
          )
          .catch(() => {});
      }
      logger.warn({ profileId, profile: profile.name, stock, threshold }, 'Stok voucher menipis');
    } catch (err) {
      logger.warn({ err }, 'Stock alert gagal (fail-safe)');
    }
  },
};
