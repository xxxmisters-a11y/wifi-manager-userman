import { Queue } from 'bullmq';
import { redis } from '../config/redis';
import { logger } from '../utils/logger';

export const checkPaymentQueue = new Queue('check-payment', {
  connection: redis,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: 100,
    removeOnFail: 100,
  },
});


/**
 * Tambah job cek pembayaran dengan aman: bila Redis mati/hang, jangan
 * gantung request — cron rekonsiliasi (tiap 10 menit) akan mencocokkan
 * pembayaran sebagai cadangan.
 */
export async function addCheckJob(
  data: {
    transactionId: string;
    amount: number;
    profileId?: string;
    topupUserId?: string;
    pppoeSubId?: string;
    pppoeAction?: 'NEW' | 'RENEWAL';
    invoiceId?: string;
  },
  opts?: { jobId?: string; attempts?: number; backoff?: { type: 'exponential'; delay: number } }
): Promise<void> {
  try {
    await Promise.race([
      checkPaymentQueue.add('check', data, {
        jobId: opts?.jobId,
        attempts: opts?.attempts ?? 3,
        backoff: opts?.backoff ?? { type: 'exponential', delay: 5000 },
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('redis timeout')), 3000)
      ),
    ]);
  } catch (err: any) {
    logger.warn(
      { err: err?.message, transactionId: data.transactionId },
      'Gagal antre job cek pembayaran — rekonsiliasi akan menangani'
    );
  }
}