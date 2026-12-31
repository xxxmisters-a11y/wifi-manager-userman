import cron from 'node-cron';
import { prisma } from '../config/database';
import { gopayService } from '../services/gopay.service';
import { logger } from '../utils/logger';
import { settleTransaction } from './payment-handlers';
import { wahaService } from '../services/waha.service';

// Pembayaran yang datang setelah transaksi expired tetap dihormati selama window ini
const RECONCILE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Rekonsiliasi transaksi QRIS yang lewat expiresAt:
 * - PENDING lewat expiry dan tidak ada pembayaran → EXPIRED.
 * - Ada pembayaran di history gateway (belum pernah dikonsumsi) → dilunasi
 *   lewat settleTransaction; kalau transaksinya sudah EXPIRED menjadi PAID_LATE.
 */
async function reconcileExpiredTransactions() {
  const now = new Date();

  const candidates = await prisma.transaction.findMany({
    where: {
      paymentMethod: 'QRIS',
      status: { in: ['PENDING', 'EXPIRED'] },
      gopayTrxId: null,
      expiresAt: { lt: now, gt: new Date(now.getTime() - RECONCILE_WINDOW_MS) },
    },
    orderBy: { expiresAt: 'asc' },
    take: 50,
  });

  if (candidates.length === 0) return;

  logger.info({ count: candidates.length }, 'Reconciliation started');

  let history: Awaited<ReturnType<typeof gopayService.listTransactions>>;
  try {
    history = await gopayService.listTransactions(7, 100);
  } catch (err) {
    logger.error({ err }, 'Gagal ambil /transactions untuk rekonsiliasi');
    return;
  }

  // gopayTrxId yang sudah dikonsumsi transaksi lain — pembayaran tak boleh dipakai 2x
  const usedRows = await prisma.transaction.findMany({
    where: {
      gopayTrxId: { not: null },
      createdAt: { gte: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000) },
    },
    select: { gopayTrxId: true },
  });
  const usedGopayTrxIds = new Set(usedRows.map((r) => r.gopayTrxId!));
  // Fallback untuk gateway yang tidak mengembalikan transaction_id:
  // satu nominal hanya boleh melunasi satu transaksi per siklus rekonsiliasi
  const usedAmounts = new Set<number>();

  for (const trx of candidates) {
    const expected = Number(trx.finalAmount);

    const matched = history.find((h) => {
      if (gopayService.parseAmountString(h.amount) !== expected) return false;
      if (h.transaction_id) return !usedGopayTrxIds.has(h.transaction_id);
      return !usedAmounts.has(expected);
    });

    if (!matched) {
      if (trx.status === 'PENDING') {
        await prisma.transaction.updateMany({
          where: { id: trx.id, status: 'PENDING' },
          data: { status: 'EXPIRED', failureReason: 'Tidak ada pembayaran & lewat expiresAt' },
        });
        logger.info({ transactionId: trx.id }, 'Rekonsiliasi: transaksi EXPIRED');
      }
      continue;
    }

    // ID gateway dipakai apa adanya agar unik antar transaksi; tanpa ID,
    // pakai referenceId transaksi (tetap unik per transaksi)
    const gopayTrxId = matched.transaction_id ?? `reconciled-${trx.referenceId}`;
    if (usedGopayTrxIds.has(gopayTrxId)) continue;
    usedGopayTrxIds.add(gopayTrxId);
    usedAmounts.add(expected);

    logger.info(
      { transactionId: trx.id, amount: expected, type: trx.type },
      'Rekonsiliasi: pembayaran ditemukan'
    );
    try {
      const { outcome, wa } = await settleTransaction({ transactionId: trx.id, gopayTrxId });
      logger.info({ transactionId: trx.id, outcome }, 'Rekonsiliasi: settlement selesai');
      if (outcome === 'SETTLED' && wa) {
        await wahaService.sendToUser(wa.userId, wa.text);
      }
    } catch (err) {
      logger.error({ err, transactionId: trx.id }, 'Gagal reconcile transaksi');
      usedGopayTrxIds.delete(gopayTrxId);
      usedAmounts.delete(expected);
    }
  }

  logger.info({ count: candidates.length }, 'Reconciliation finished');
}

export function registerReconciliationCron() {
  cron.schedule('*/10 * * * *', async () => {
    try {
      await reconcileExpiredTransactions();
    } catch (err) {
      logger.error({ err }, 'Reconciliation cron error');
    }
  });

  logger.info('⏰ Reconciliation cron registered (tiap 10 menit)');
}
