import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis';
import { prisma } from '../config/database';
import { gopayService } from '../services/gopay.service';
import { logger } from '../utils/logger';
import { settingsService } from '../services/settings.service';
import { wahaService } from '../services/waha.service';
import {
  settleTransaction,
  markPaymentConsumed,
  isGopayTrxConflict,
} from './payment-handlers';

interface JobData {
  transactionId: string;
  amount: number;
  /** Fallback untuk transaksi lama; transaksi baru menyimpan profil di DB */
  profileId?: string;
  topupUserId?: string;
  pppoeSubId?: string;
  pppoeAction?: 'NEW' | 'RENEWAL';
}

export const checkPaymentWorker = new Worker<JobData>(
  'check-payment',
  async (job: Job<JobData>) => {
    const { transactionId, amount, profileId } = job.data;
    logger.info({ transactionId, amount }, 'Worker started');

    // Timeout worker mengikuti umur transaksi QRIS dari pengaturan
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const result = await gopayService.checkPayment(amount, activeMinutes * 60_000);

    if (!result.paid) {
      await prisma.transaction.updateMany({
        where: { id: transactionId, status: 'PENDING' },
        data: { status: 'EXPIRED', failureReason: 'Payment timeout' },
      });
      logger.warn({ transactionId }, 'Payment timeout');
      return;
    }

    const gopayTrxId = result.transaction!.transaction_id;

    // Verifikasi silang ke history gateway (berbasis nominal; konsumsi
    // pembayaran dijaga unique constraint gopayTrxId di database)
    const history = await gopayService.listTransactions(1, 50);
    const matched = history.some(
      (h) => gopayService.parseAmountString(h.amount) === amount
    );
    if (!matched) {
      logger.error({ transactionId, gopayTrxId, expected: amount }, 'Verifikasi gagal');
      // gopayTrxId sengaja tidak disimpan: row FAILED tidak boleh
      // "mengkonsumsi" pembayaran yang mungkin milik transaksi lain
      await prisma.transaction.updateMany({
        where: { id: transactionId, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: 'Verifikasi transaksi gagal' },
      });
      return;
    }

    // Pembayaran ini sudah pernah melunasi transaksi lain → jangan dipakai 2x
    const usedBy = await prisma.transaction.findFirst({
      where: { gopayTrxId, NOT: { id: transactionId } },
      select: { id: true },
    });
    if (usedBy) {
      await markPaymentConsumed(transactionId);
      logger.warn(
        { transactionId, gopayTrxId, usedBy: usedBy.id },
        'Pembayaran sudah dipakai transaksi lain'
      );
      return;
    }

    try {
      const { outcome, wa } = await settleTransaction({
        transactionId,
        gopayTrxId,
        fallbackProfileId: profileId,
      });
      logger.info({ transactionId, outcome }, 'Worker settlement');
      if (outcome === 'SETTLED' && wa) {
        await wahaService.sendToUser(wa.userId, wa.text);
      }
    } catch (err) {
      // Dua transaksi ber-nominal sama race di detik yang sama: pemenang
      // unique constraint dilunasi, yang kalah tidak boleh ikut lunas
      if (isGopayTrxConflict(err)) {
        await markPaymentConsumed(transactionId);
        logger.warn({ transactionId, gopayTrxId }, 'gopayTrxId bentrok, transaksi tidak dilunasi');
        return;
      }
      throw err;
    }
  },
  {
    connection: redis,
    concurrency: 5,
    limiter: { max: 20, duration: 60_000 },
  }
);

checkPaymentWorker.on('completed', (job) => logger.info({ jobId: job.id }, 'Job completed'));
checkPaymentWorker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'Job failed'));
