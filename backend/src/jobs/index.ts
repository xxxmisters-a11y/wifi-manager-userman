import cron from 'node-cron';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';
import { pppoeService } from '../services/pppoe.service';
import { voucherService } from '../services/voucher.service';
import { invoiceService } from '../services/invoice.service';
import { aiChat, gatherDashboardData, gatherMonthlyReport } from '../services/ai.service';
import { wahaService } from '../services/waha.service';
import { settingsService } from '../services/settings.service';
import { abuseService } from '../services/abuse.service';
import { churnService } from '../services/churn.service';
import { backupService } from '../services/backup.service';
import { logger as pinoLogger } from '../utils/logger';
import { registerReconciliationCron } from './reconciliation.job';
import { checkPaymentQueue } from './queue';

export function registerCronJobs() {
  // 1. Auto-suspend: setiap hari jam 05:00
  cron.schedule('0 5 * * *', async () => {
    logger.info('⏰ Running auto-suspend cron');
    try {
      const result = await pppoeService.suspendExpired();
      logger.info({ result }, 'Auto-suspend selesai');
    } catch (err) {
      logger.error({ err }, 'Auto-suspend error');
    }
  });

  // 1b. Hentikan otomatis langganan yang tak dibayar > N hari setelah jatuh tempo
  cron.schedule('20 5 * * *', async () => {
    try {
      const result = await pppoeService.autoTerminateOverdue();
      if (result.enabled && result.checked > 0) logger.info(result, 'Auto-terminate PPPoE selesai');
    } catch (err) {
      logger.error({ err }, 'Auto-terminate PPPoE error');
    }
  });

  // 2. Reminder: setiap hari jam 09:00
  cron.schedule('0 9 * * *', async () => {
    logger.info('⏰ Running reminder cron');
    try {
      const result = await pppoeService.sendDueReminders();
      logger.info({ result }, 'Reminder selesai');
    } catch (err) {
      logger.error({ err }, 'Reminder error');
    }
  });

  // 3. Rekonsiliasi
  registerReconciliationCron();

  // 3a2. Laporan bulanan AI ke WA admin (tanggal 1 tiap bulan, 07:15)
  cron.schedule('15 7 1 * *', async () => {
    try {
      const cfg = await settingsService.getAll();
      if (cfg.aiEnabled !== true) return;
      const report = await gatherMonthlyReport();
      const narrative = await aiChat(
        [
          {
            role: 'system',
            content:
              'Kamu analis bisnis ISP kecil. Tulis laporan bulanan Bahasa Indonesia berdasarkan data berikut. ' +
              'Format: ringkasan eksekutif (2-3 kalimat), perbandingan dengan bulan lalu, breakdown per tipe, ' +
              'dan 2-3 rekomendasi bisnis. Maksimal 1200 karakter. Jangan mengarang angka di luar data.',
          },
          { role: 'user', content: JSON.stringify(report).slice(0, 6000) },
        ],
        800
      );
      const phone = await settingsService.getString('businessPhone');
      if (phone) {
        await wahaService.sendToPhone(phone, `📊 *Laporan Bulanan ${report.periode}*\n\n${narrative}`);
      }
      pinoLogger.info({ periode: report.periode }, 'Laporan bulanan AI terkirim');
    } catch (err) {
      pinoLogger.warn({ err: (err as any)?.message }, 'Laporan bulanan AI dilewati');
    }
  });

  // 3a. Deteksi penyalahgunaan voucher (06:30)
  cron.schedule('30 6 * * *', async () => {
    try {
      const result = await abuseService.dailyCheck();
      if ('anomalies' in result && result.anomalies.length > 0) {
        pinoLogger.warn({ count: result.anomalies.length }, 'Anomali voucher terdeteksi');
      }
    } catch (err) {
      pinoLogger.warn({ err: (err as any)?.message }, 'Deteksi anomali dilewati');
    }
  });

  // 3a-1. Backup database otomatis (03:00) — simpan 7 dump terakhir
  cron.schedule('0 3 * * *', async () => {
    try {
      const r = await backupService.runBackup();
      if (!r.ok) pinoLogger.warn({ err: r.error }, 'Backup DB otomatis gagal');
    } catch (err) {
      pinoLogger.warn({ err: (err as any)?.message }, 'Backup DB otomatis dilewati');
    }
  });

  // 3a-2. Prediksi churn mingguan (Senin 07:45) — alert WA daftar risiko tinggi
  cron.schedule('45 7 * * 1', async () => {
    try {
      await churnService.weeklyCheck();
    } catch (err) {
      pinoLogger.warn({ err: (err as any)?.message }, 'Churn mingguan dilewati');
    }
  });

  // 3b. Ringkasan harian AI ke WA admin (07:00)
  cron.schedule('0 7 * * *', async () => {
    try {
      const cfg = await settingsService.getAll();
      if (cfg.aiEnabled !== true) return;
      const data = await gatherDashboardData();
      const answer = await aiChat(
        [
          {
            role: 'system',
            content:
              'Kamu analis bisnis ISP kecil. Tulis ringkasan harian Bahasa Indonesia untuk admin: pendapatan hari ini vs kemarin, stok voucher, tagihan belum bayar, dan 1-2 saran tindakan. Format pesan WhatsApp: baris pendek, emoji secukupnya, maksimal 900 karakter. Jangan mengarang angka.',
          },
          { role: 'user', content: JSON.stringify(data) },
        ],
        700
      );
      const phone = await settingsService.getString('businessPhone');
      if (phone) await wahaService.sendToPhone(phone, `📊 *Ringkasan Harian*

${answer}`);
      pinoLogger.info('Ringkasan AI harian terkirim');
    } catch (err) {
      pinoLogger.warn({ err: (err as any)?.message }, 'Ringkasan AI dilewati');
    }
  });

  // 4. Tagihan PPPoE: buat tagihan mendekati jatuh tempo (06:10) + pengingat (08:00)
  cron.schedule('10 6 * * *', async () => {
    try {
      const result = await invoiceService.generateUpcoming();
      if (result.created > 0) logger.info(result, 'Tagihan dibuat');
    } catch (err) {
      logger.error({ err }, 'Generate tagihan error');
    }
  });
  cron.schedule('0 8 * * *', async () => {
    try {
      const result = await invoiceService.remindUnpaid();
      if (result.reminded > 0) logger.info(result, 'Pengingat tagihan terkirim');
    } catch (err) {
      logger.error({ err }, 'Pengingat tagihan error');
    }
  });

  // 4. Pembersihan voucher terpakai dari router (DB tetap untuk laporan)
  cron.schedule('30 5 * * *', async () => {
    try {
      const result = await voucherService.cleanupRouterVouchers();
      if (!result.skipped && result.removed > 0) {
        logger.info(result, 'Voucher router cleanup');
      }
    } catch (err) {
      logger.error({ err }, 'Voucher router cleanup error');
    }
  });

  // 4. Tandai voucher SOLD -> USED (pernah dipakai login hotspot)
  cron.schedule('*/15 * * * *', async () => {
    try {
      const result = await voucherService.syncUsedStatus();
      if (result.markedUsed > 0) {
        logger.info(result, 'Voucher usage sync');
      }
    } catch (err: any) {
      // Router offline dsb. — cron berikutnya mencoba lagi
      logger.warn({ message: err?.message }, 'Voucher usage sync dilewati');
    }
  });

  // 4. Expire pending (safety net untuk transaksi QRIS yang tidak ditangani worker)
  cron.schedule('*/5 * * * *', async () => {
    try {
      // Grace 2 menit: worker menunggu gateway sampai ~315 detik, melebihi
      // expiresAt 5 menit — jangan expire transaksi yang job-nya masih berjalan
      const cutoff = new Date(Date.now() - 2 * 60 * 1000);
      const stale = await prisma.transaction.findMany({
        where: { status: 'PENDING', expiresAt: { lt: cutoff } },
        select: { id: true },
        take: 200,
      });

      let count = 0;
      for (const t of stale) {
        const job = await checkPaymentQueue.getJob(t.id);
        if (job) {
          const state = await job.getState();
          if (
            state === 'waiting' ||
            state === 'waiting-children' ||
            state === 'prioritized' ||
            state === 'delayed' ||
            state === 'active'
          ) {
            continue; // masih diproses worker, biarkan worker yang memutuskan
          }
        }
        const result = await prisma.transaction.updateMany({
          where: { id: t.id, status: 'PENDING' },
          data: { status: 'EXPIRED', failureReason: 'Auto-expired' },
        });
        count += result.count;
      }

      if (count > 0) {
        logger.info({ count }, 'Auto-expired transactions');
      }
    } catch (err) {
      logger.error({ err }, 'Expire cron error');
    }
  });

  logger.info('⏰ Cron jobs registered (auto-suspend, reminder, rekonsiliasi, expire, voucher-usage)');
}

