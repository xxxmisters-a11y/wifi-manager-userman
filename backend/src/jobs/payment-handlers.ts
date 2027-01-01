import { prisma } from '../config/database';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';
import { userManagerService } from '../services/usermanager.service';
import { stockAlertService } from '../services/stock-alert.service';

export type SettleOutcome = 'SETTLED' | 'CONSUMED' | 'IGNORED';

export interface PendingWa {
  userId: string;
  text: string;
}

/** Pelanggaran unique constraint Prisma (dipakai guard gopayTrxId) */
export function isGopayTrxConflict(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === 'P2002'
  );
}

/**
 * Tandai transaksi LUNAS dan deliver barangnya (voucher / saldo / PPPoE).
 * Satu-satunya jalur pelunasan QRIS — dipanggil worker dan reconciliation.
 *
 * Jaminan anti double-payment:
 * - Baris transaksi dikunci FOR UPDATE; status di luar PENDING/EXPIRED diabaikan.
 * - Sebelum menulis, dicek apakah gopayTrxId sudah dipakai transaksi lain;
 *   unique constraint di DB menjadi pengunci terakhir jika dua worker race.
 * - Transaksi yang terlanhur EXPIRED oleh cron tetap dilunasi sebagai PAID_LATE.
 */
export async function settleTransaction(opts: {
  transactionId: string;
  gopayTrxId: string;
  /** Fallback profil voucher dari job data worker (transaksi lama tanpa kolom) */
  fallbackProfileId?: string;
}): Promise<{ outcome: SettleOutcome; wa?: PendingWa }> {
  const { transactionId, gopayTrxId } = opts;

  return prisma.$transaction(
    async (tx) => {
      const trxRows = await tx.$queryRaw<any[]>`
        SELECT * FROM Transaction WHERE id = ${transactionId} FOR UPDATE
      `;
      const trx = trxRows[0];
      if (!trx) return { outcome: 'IGNORED' };
      if (trx.status !== 'PENDING' && trx.status !== 'EXPIRED') return { outcome: 'IGNORED' };

      // Pembayaran gateway ini sudah melunasi transaksi lain?
      const dup = await tx.transaction.findFirst({
        where: { gopayTrxId, NOT: { id: transactionId } },
        select: { id: true },
      });
      if (dup) return { outcome: 'CONSUMED' };

      const paidStatus: 'PAID' | 'PAID_LATE' =
        trx.status === 'EXPIRED' ? 'PAID_LATE' : 'PAID';
      const paidAt = new Date();
      const lateNote = paidStatus === 'PAID_LATE' ? ' (pembayaran terlambat)' : '';

      if (trx.type === 'VOUCHER') {
        const profileId: string | undefined =
          trx.voucherProfileId ?? opts.fallbackProfileId;
        if (!profileId) {
          throw new AppError(
            'Transaksi voucher tanpa profil voucher, tidak bisa assign voucher',
            500
          );
        }

        const voucherRows = await tx.$queryRaw<any[]>`
          SELECT id, code FROM VoucherCode
          WHERE profileId = ${profileId} AND status = 'AVAILABLE' AND isOffline = 0
          LIMIT 1 FOR UPDATE
        `;
        if (!voucherRows[0]) {
          await tx.transaction.update({
            where: { id: transactionId },
            data: { status: 'FAILED', failureReason: 'Stok habis saat pelunasan' },
          });
          logger.warn({ transactionId }, 'Pelunasan voucher: stok habis');
          return { outcome: 'IGNORED' };
        }

        const voucher = voucherRows[0];
        const prof = profileId
          ? await tx.voucherProfile.findUnique({ where: { id: profileId }, select: { name: true, validity: true } })
          : null;
        const wa: PendingWa = {
          userId: trx.userId,
          text: `Halo! Pembayaran voucher ${prof?.name ?? ''} diterima 🎉
Kode voucher: ${voucher.code}
Masa aktif: ${prof?.validity ?? '-'}

Terima kasih!`,
        };
        await tx.voucherCode.update({
          where: { id: voucher.id },
          data: {
            status: 'SOLD',
            soldToId: trx.userId,
            soldAt: paidAt,
            transactionId,
          },
        });
        await tx.transaction.update({
          where: { id: transactionId },
          data: { status: paidStatus, paidAt, gopayTrxId },
        });
        await tx.notification.create({
          data: {
            userId: trx.userId,
            type: 'VOUCHER_PURCHASED',
            title: 'Pembayaran Voucher Berhasil',
            message: `Pembayaran diterima${lateNote}. Kode voucher: ${voucher.code}`,
            data: { voucherCode: voucher.code, transactionId },
          },
        });
        // R2: cek stok menipis (fail-safe, fire-and-forget)
        if (profileId) void stockAlertService.checkAndAlert(profileId);
        return { outcome: 'SETTLED', wa };
      }

      if (trx.type === 'TOPUP') {
        const userRows = await tx.$queryRaw<any[]>`
          SELECT id, balance FROM User WHERE id = ${trx.userId} FOR UPDATE
        `;
        const user = userRows[0];
        if (!user) throw new AppError('User top up tidak ditemukan', 404);

        const before = Number(user.balance);
        const after = before + Number(trx.finalAmount);
        await tx.user.update({ where: { id: trx.userId }, data: { balance: after } });
        await tx.balanceMutation.create({
          data: {
            userId: trx.userId,
            amount: Number(trx.finalAmount),
            balanceBefore: before,
            balanceAfter: after,
            type: 'TOPUP_QRIS',
            referenceId: trx.referenceId,
            description: `Top up via QRIS${lateNote}`,
          },
        });
        await tx.transaction.update({
          where: { id: transactionId },
          data: { status: paidStatus, paidAt, gopayTrxId },
        });
        await tx.notification.create({
          data: {
            userId: trx.userId,
            type: 'TOPUP_SUCCESS',
            title: 'Top Up Berhasil',
            message: `Saldo bertambah Rp${trx.finalAmount}${lateNote}.`,
            data: { transactionId },
          },
        });
        return {
          outcome: 'SETTLED',
          wa: {
            userId: trx.userId,
            text: `Halo! Top up saldo Rp${trx.finalAmount} berhasil ✅
Saldo sekarang: Rp${after}.

Terima kasih!`,
          },
        };
      }

      if (trx.type === 'PPPOE_RENEWAL' || trx.type === 'PPPOE_NEW') {
        if (!trx.pppoeSubId) {
          throw new AppError('Transaksi tidak terkait langganan', 500);
        }
        const sub = await tx.pppoeSubscription.findUnique({
          where: { id: trx.pppoeSubId },
          include: { profile: true },
        });
        if (!sub) throw new AppError('Langganan tidak ditemukan', 404);

        await userManagerService.enableUser(sub.username);

        let newDueDate: Date;
        if (trx.type === 'PPPOE_RENEWAL') {
          const now = new Date();
          const baseDate = sub.dueDate > now ? sub.dueDate : now;
          newDueDate = new Date(baseDate);
          newDueDate.setDate(newDueDate.getDate() + sub.profile.validityDays);
        } else {
          newDueDate = new Date();
          newDueDate.setDate(newDueDate.getDate() + sub.profile.validityDays);
        }

        await tx.pppoeSubscription.update({
          where: { id: sub.id },
          data: { status: 'ACTIVE', dueDate: newDueDate, suspendedAt: null, terminatedAt: null, terminationReason: null },
        });
        await tx.transaction.update({
          where: { id: transactionId },
          data: { status: paidStatus, paidAt, gopayTrxId },
        });
        await tx.notification.create({
          data: {
            userId: trx.userId,
            type: trx.type === 'PPPOE_RENEWAL' ? 'PPPOE_RENEWED' : 'PPPOE_ACTIVATED',
            title:
              trx.type === 'PPPOE_RENEWAL'
                ? 'Langganan PPPoE Diperpanjang'
                : 'Langganan PPPoE Aktif',
            message: `Langganan ${sub.username} telah aktif. Jatuh tempo: ${newDueDate.toLocaleDateString('id-ID')}`,
            data: { transactionId, subscriptionId: sub.id },
          },
        });
        const wa: PendingWa = {
          userId: trx.userId,
          text: `Halo! Pembayaran diterima ✅
Langganan PPPoE ${sub.username} aktif hingga ${newDueDate.toLocaleDateString('id-ID')}.

Terima kasih!`,
        };
        return { outcome: 'SETTLED', wa };
      }

      if (trx.type === 'INVOICE') {
        if (!trx.invoiceId) {
          throw new AppError('Transaksi tagihan tanpa invoice terkait', 500);
        }
        const invoice = await tx.pppoeInvoice.findUnique({
          where: { id: trx.invoiceId },
          include: { subscription: true },
        });
        if (!invoice) throw new AppError('Invoice tidak ditemukan', 404);

        const sub2 = invoice.subscription;
        await userManagerService.enableUser(sub2.username);

        const now = new Date();
        const baseDate = sub2.dueDate > now ? sub2.dueDate : now;
        const newDueDate = new Date(baseDate);
        newDueDate.setDate(newDueDate.getDate() + 30);

        await tx.pppoeSubscription.update({
          where: { id: sub2.id },
          data: { status: 'ACTIVE', dueDate: newDueDate, suspendedAt: null, terminatedAt: null, terminationReason: null },
        });
        await tx.pppoeInvoice.update({
          where: { id: invoice.id },
          data: { status: 'PAID', paidAt: paidAt },
        });
        await tx.transaction.update({
          where: { id: transactionId },
          data: { status: paidStatus, paidAt, gopayTrxId },
        });
        await tx.notification.create({
          data: {
            userId: trx.userId,
            type: 'TOPUP_SUCCESS',
            title: 'Tagihan Lunas',
            message: `Tagihan PPPoE ${sub2.username} periode ${invoice.period.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })} telah lunas. Langganan aktif hingga ${newDueDate.toLocaleDateString('id-ID')}.`,
            data: { transactionId, invoiceId: invoice.id },
          },
        });
        const wa: PendingWa = {
          userId: trx.userId,
          text: `Halo! Tagihan PPPoE ${sub2.username} (periode ${invoice.period.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}) telah LUNAS ✅
Langganan aktif hingga ${newDueDate.toLocaleDateString('id-ID')}.

Terima kasih!`,
        };
        return { outcome: 'SETTLED', wa };
      }

      return { outcome: 'IGNORED' };
    },
    { isolationLevel: 'Serializable' }
  );
}

/**
 * Transaksi PENDING tidak dilunasi karena nominalnya sudah dipakai transaksi
 * lain (satu pembayaran gateway hanya boleh melunasi satu transaksi).
 */
export async function markPaymentConsumed(transactionId: string): Promise<void> {
  await prisma.transaction.updateMany({
    where: { id: transactionId, status: 'PENDING' },
    data: { status: 'EXPIRED', failureReason: 'Pembayaran cocok dengan transaksi lain' },
  });
}
