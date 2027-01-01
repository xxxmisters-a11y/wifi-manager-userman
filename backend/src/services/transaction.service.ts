import { prisma } from '../config/database';
import { stockAlertService } from './stock-alert.service';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { gopayService } from './gopay.service';
import { generateUniqueCode } from '../utils/uniqueCode';
import { generateReferenceId } from '../utils/referenceId';
import { addCheckJob } from '../jobs/queue';
import { userManagerService } from './usermanager.service';
import { settingsService } from './settings.service';
import { invoiceService } from './invoice.service';

interface BuyVoucherInput {
  profileId: string;
  paymentMethod: 'QRIS' | 'SALDO';
}

export const transactionService = {
  // ===== VOUCHER =====
  async buyVoucher(userId: string, input: BuyVoucherInput) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User tidak ditemukan', 404);

    const profile = await prisma.voucherProfile.findUnique({
      where: { id: input.profileId },
    });
    if (!profile || !profile.isActive) {
      throw new AppError('Profil voucher tidak tersedia', 404);
    }

    const stock = await prisma.voucherCode.count({
      where: { profileId: profile.id, status: 'AVAILABLE', isOffline: false },
    });
    if (stock < 1) throw new AppError('Stok voucher habis', 400);

    const baseAmount = Number(
      user.role === 'RESELLER' ? profile.priceReseller : profile.priceCustomer
    );

    if (baseAmount <= 0) {
      throw new AppError('Harga voucher tidak valid (0)', 400);
    }

    if (input.paymentMethod === 'SALDO') {
      if (user.role !== 'RESELLER') {
        throw new AppError('Saldo hanya untuk reseller', 403);
      }
      return this.payVoucherWithBalance(user, profile, baseAmount);
    }

    return this.createVoucherQrisTransaction(user, profile, baseAmount);
  },

  async payVoucherWithBalance(user: any, profile: any, baseAmount: number) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<any[]>`
        SELECT id, balance FROM User WHERE id = ${user.id} FOR UPDATE
      `;
      const currentBalance = Number(locked[0]?.balance ?? 0);
      if (currentBalance < baseAmount) {
        throw new AppError('Saldo tidak cukup', 400);
      }

      const voucher = await tx.$queryRaw<any[]>`
        SELECT id, code FROM VoucherCode
        WHERE profileId = ${profile.id} AND status = 'AVAILABLE' AND isOffline = 0
        LIMIT 1 FOR UPDATE
      `;
      if (!voucher[0]) throw new AppError('Stok voucher habis', 400);

      const referenceId = generateReferenceId('TRX');
      const newBalance = currentBalance - baseAmount;

      await tx.user.update({
        where: { id: user.id },
        data: { balance: newBalance },
      });

      await tx.balanceMutation.create({
        data: {
          userId: user.id,
          amount: -baseAmount,
          balanceBefore: currentBalance,
          balanceAfter: newBalance,
          type: 'VOUCHER_PURCHASE',
          referenceId,
          description: `Beli voucher ${profile.name}`,
        },
      });

      const trx = await tx.transaction.create({
        data: {
          referenceId,
          userId: user.id,
          type: 'VOUCHER',
          paymentMethod: 'SALDO',
          baseAmount,
          uniqueCode: 0,
          finalAmount: baseAmount,
          balanceUsed: baseAmount,
          status: 'PAID',
          paidAt: new Date(),
          expiresAt: new Date(),
        },
      });

      await tx.voucherCode.update({
        where: { id: voucher[0].id },
        data: {
          status: 'SOLD',
          soldToId: user.id,
          soldAt: new Date(),
          transactionId: trx.id,
        },
      });

      await tx.notification.create({
        data: {
          userId: user.id,
          type: 'VOUCHER_PURCHASED',
          title: 'Pembelian Voucher Berhasil',
          message: `Voucher ${profile.name} berhasil dibeli. Kode: ${voucher[0].code}`,
          data: { voucherCode: voucher[0].code, transactionId: trx.id },
        },
      });

    // R2: cek stok menipis (fail-safe, fire-and-forget)
    void stockAlertService.checkAndAlert(profile.id);

      return {
        transactionId: trx.id,
        referenceId,
        status: 'PAID',
        paymentMethod: 'SALDO',
        amount: baseAmount,
        voucherCode: voucher[0].code,
        profileName: profile.name,
      };
    }, { isolationLevel: 'Serializable' });
  },

  async createVoucherQrisTransaction(user: any, profile: any, baseAmount: number) {
    const uniqueCode = await generateUniqueCode(baseAmount);
    const finalAmount = baseAmount + uniqueCode;
    const referenceId = generateReferenceId('TRX');
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const expiresAt = new Date(Date.now() + activeMinutes * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId: user.id,
        type: 'VOUCHER',
        paymentMethod: 'QRIS',
        baseAmount,
        uniqueCode,
        finalAmount,
        voucherProfileId: profile.id,
        status: 'PENDING',
        expiresAt,
      },
    });

    const qris = await gopayService.createQris(finalAmount);
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { qrisCode: qris.qris_code, qrisId: qris.qris_id },
    });

    await addCheckJob({ transactionId: trx.id, amount: finalAmount, profileId: profile.id }, { jobId: trx.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });

    return {
      transactionId: trx.id,
      referenceId,
      status: 'PENDING',
      paymentMethod: 'QRIS',
      baseAmount,
      uniqueCode,
      finalAmount,
      qrisCode: qris.qris_code,
      expiresAt,
      profileName: profile.name,
    };
  },

  // ===== TOPUP SALDO =====
  async topup(userId: string, input: { amount: number; paymentMethod: 'QRIS' | 'CASH'; note?: string }) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.role !== 'RESELLER') {
      throw new AppError('Hanya reseller dapat top up', 403);
    }
    const minTopup = await settingsService.getNumber('minTopupAmount');
    if (input.amount < minTopup) {
      throw new AppError(`Minimal top up Rp${minTopup.toLocaleString('id-ID')}`, 400);
    }

    if (input.paymentMethod === 'CASH') {
      return this.createCashTransaction({
        userId,
        type: 'TOPUP',
        baseAmount: input.amount,
        cashNote: input.note,
      });
    }

    // QRIS
    const uniqueCode = await generateUniqueCode(input.amount);
    const finalAmount = input.amount + uniqueCode;
    const referenceId = generateReferenceId('TOPUP');
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const expiresAt = new Date(Date.now() + activeMinutes * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId,
        type: 'TOPUP',
        paymentMethod: 'QRIS',
        baseAmount: input.amount,
        uniqueCode,
        finalAmount,
        status: 'PENDING',
        expiresAt,
      },
    });

    const qris = await gopayService.createQris(finalAmount);
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { qrisCode: qris.qris_code, qrisId: qris.qris_id },
    });

    await addCheckJob({ transactionId: trx.id, amount: finalAmount, topupUserId: userId }, { jobId: trx.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });

    return {
      transactionId: trx.id,
      referenceId,
      status: 'PENDING',
      paymentMethod: 'QRIS',
      baseAmount: input.amount,
      uniqueCode,
      finalAmount,
      qrisCode: qris.qris_code,
      expiresAt,
    };
  },

  // ===== PPPOE RENEWAL =====
  async renewPppoe(userId: string, subscriptionId: string, paymentMethod: 'QRIS' | 'CASH', note?: string) {
    const sub = await prisma.pppoeSubscription.findUnique({
      where: { id: subscriptionId },
      include: { profile: true },
    });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);
    if (sub.userId !== userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user?.role !== 'ADMIN') throw new AppError('Akses ditolak', 403);
    }

    const baseAmount = Number(sub.profile.price);

    if (paymentMethod === 'CASH') {
      return this.createCashTransaction({
        userId,
        type: 'PPPOE_RENEWAL',
        baseAmount,
        cashNote: note,
        pppoeSubId: sub.id,
      });
    }

    // QRIS
    const uniqueCode = await generateUniqueCode(baseAmount);
    const finalAmount = baseAmount + uniqueCode;
    const referenceId = generateReferenceId('RENEW');
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const expiresAt = new Date(Date.now() + activeMinutes * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId,
        type: 'PPPOE_RENEWAL',
        paymentMethod: 'QRIS',
        baseAmount,
        uniqueCode,
        finalAmount,
        status: 'PENDING',
        expiresAt,
        pppoeSubId: sub.id,
      },
    });

    const qris = await gopayService.createQris(finalAmount);
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { qrisCode: qris.qris_code, qrisId: qris.qris_id },
    });

    await addCheckJob({ transactionId: trx.id, amount: finalAmount, pppoeSubId: sub.id, pppoeAction: 'RENEWAL' }, { jobId: trx.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });

    return {
      transactionId: trx.id,
      referenceId,
      status: 'PENDING',
      paymentMethod: 'QRIS',
      baseAmount,
      uniqueCode,
      finalAmount,
      qrisCode: qris.qris_code,
      expiresAt,
      subscriptionId: sub.id,
      username: sub.username,
    };
  },

  // ===== PPPOE BARU (ADMIN) =====
  async createPppoeNew(userId: string, subscriptionId: string, paymentMethod: 'QRIS' | 'CASH', adminId: string, note?: string) {
    const sub = await prisma.pppoeSubscription.findUnique({
      where: { id: subscriptionId },
      include: { profile: true },
    });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);

    const baseAmount = Number(sub.profile.price);

    if (paymentMethod === 'CASH') {
      // Admin langsung konfirmasi
      const cashTrx = await this.createCashTransaction({
        userId,
        type: 'PPPOE_NEW',
        baseAmount,
        cashNote: note,
        pppoeSubId: sub.id,
      });

      // Langsung konfirmasi karena admin yang buat
      await this.confirmCash(cashTrx.transactionId, adminId, 'Dibuat langsung oleh admin');
      return { ...cashTrx, status: 'PAID' };
    }

    // QRIS
    const uniqueCode = await generateUniqueCode(baseAmount);
    const finalAmount = baseAmount + uniqueCode;
    const referenceId = generateReferenceId('NEWPPP');
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const expiresAt = new Date(Date.now() + activeMinutes * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId,
        type: 'PPPOE_NEW',
        paymentMethod: 'QRIS',
        baseAmount,
        uniqueCode,
        finalAmount,
        status: 'PENDING',
        expiresAt,
        pppoeSubId: sub.id,
      },
    });

    // Disable user di UM dulu, aktif setelah bayar
    await userManagerService.disableUser(sub.username);

    const qris = await gopayService.createQris(finalAmount);
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { qrisCode: qris.qris_code, qrisId: qris.qris_id },
    });

    await addCheckJob({ transactionId: trx.id, amount: finalAmount, pppoeSubId: sub.id, pppoeAction: 'NEW' }, { jobId: trx.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });

    return {
      transactionId: trx.id,
      referenceId,
      status: 'PENDING',
      paymentMethod: 'QRIS',
      baseAmount,
      uniqueCode,
      finalAmount,
      qrisCode: qris.qris_code,
      expiresAt,
      subscriptionId: sub.id,
      username: sub.username,
    };
  },

  // ===== CASH HELPER =====
  async createCashTransaction(input: {
    userId: string;
    type: 'TOPUP' | 'PPPOE_RENEWAL' | 'PPPOE_NEW';
    baseAmount: number;
    cashNote?: string;
    pppoeSubId?: string;
  }) {
    const referenceId = generateReferenceId('CASH');
    const cashDays = await settingsService.getNumber('cashExpiresDays');
    const expiresAt = new Date(Date.now() + cashDays * 24 * 60 * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId: input.userId,
        type: input.type,
        paymentMethod: 'CASH',
        baseAmount: input.baseAmount,
        uniqueCode: 0,
        finalAmount: input.baseAmount,
        status: 'PENDING',
        expiresAt,
        cashNote: input.cashNote,
        pppoeSubId: input.pppoeSubId,
      },
    });

    return {
      transactionId: trx.id,
      referenceId,
      status: 'PENDING',
      paymentMethod: 'CASH',
      amount: input.baseAmount,
      expiresAt,
      message: 'Silakan upload bukti setor tunai',
    };
  },

  async confirmCash(transactionId: string, adminId: string, extraNote?: string) {
    return prisma.$transaction(async (tx) => {
      const trxRows = await tx.$queryRaw<any[]>`
        SELECT * FROM Transaction WHERE id = ${transactionId} FOR UPDATE
      `;
      const trx = trxRows[0];
      if (!trx) throw new AppError('Transaksi tidak ditemukan', 404);
      if (trx.paymentMethod !== 'CASH') throw new AppError('Bukan transaksi tunai', 400);
      if (trx.status !== 'PENDING') throw new AppError('Transaksi sudah diproses', 400);

      let invoiceWa: { userId: string; text: string } | undefined;
      if (trx.type === 'INVOICE') {
        if (!trx.invoiceId) throw new AppError('Transaksi tagihan tanpa invoice terkait', 500);
        invoiceWa = (await invoiceService.markPaidInTx(tx, trx.invoiceId))?.wa;
      } else if (trx.type === 'TOPUP') {
        const userRows = await tx.$queryRaw<any[]>`
          SELECT id, balance FROM User WHERE id = ${trx.userId} FOR UPDATE
        `;
        const user = userRows[0];
        const before = Number(user.balance);
        const after = before + Number(trx.finalAmount);
        await tx.user.update({ where: { id: user.id }, data: { balance: after } });
        await tx.balanceMutation.create({
          data: {
            userId: user.id,
            amount: Number(trx.finalAmount),
            balanceBefore: before,
            balanceAfter: after,
            type: 'TOPUP_CASH',
            referenceId: trx.referenceId,
            description: `Top up tunai dikonfirmasi admin`,
          },
        });
      } else if (trx.type === 'PPPOE_RENEWAL' || trx.type === 'PPPOE_NEW') {
        if (!trx.pppoeSubId) throw new AppError('Transaksi tidak terkait langganan', 400);
        await this.handlePppoeActivation(tx, trx.pppoeSubId, trx.type);
      }

      await tx.transaction.update({
        where: { id: transactionId },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          confirmedById: adminId,
          confirmedAt: new Date(),
          cashNote: extraNote ?? trx.cashNote,
        },
      });

      await tx.notification.create({
        data: {
          userId: trx.userId,
          type: trx.type === 'TOPUP' ? 'TOPUP_SUCCESS' : 'PPPOE_RENEWED',
          title: 'Pembayaran Dikonfirmasi',
          message: `Pembayaran tunai Rp${trx.finalAmount} telah dikonfirmasi.`,
          data: { transactionId, type: trx.type },
        },
      });

      return { success: true, wa: invoiceWa };
    }, { isolationLevel: 'Serializable' });
  },

  async rejectCash(transactionId: string, adminId: string, reason: string) {
    if (!reason?.trim()) throw new AppError('Alasan penolakan wajib diisi', 400);

    return prisma.$transaction(async (tx) => {
      const trx = await tx.transaction.findUnique({ where: { id: transactionId } });
      if (!trx) throw new AppError('Transaksi tidak ditemukan', 404);
      if (trx.paymentMethod !== 'CASH') throw new AppError('Bukan transaksi tunai', 400);
      if (trx.status !== 'PENDING') throw new AppError('Transaksi sudah diproses', 400);

      await tx.transaction.update({
        where: { id: transactionId },
        data: {
          status: 'CANCELLED',
          rejectionReason: reason,
          confirmedById: adminId,
          confirmedAt: new Date(),
        },
      });

      await tx.notification.create({
        data: {
          userId: trx.userId,
          type: 'SYSTEM',
          title: 'Pembayaran Tunai Ditolak',
          message: `Pembayaran tunai ditolak: ${reason}`,
          data: { transactionId },
        },
      });

      return { success: true };
    });
  },

  async handlePppoeActivation(tx: any, pppoeSubId: string, type: string) {
    const sub = await tx.pppoeSubscription.findUnique({
      where: { id: pppoeSubId },
      include: { profile: true },
    });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);

    // Enable di UM
    await userManagerService.enableUser(sub.username);

    if (type === 'PPPOE_RENEWAL') {
      const now = new Date();
      const baseDate = sub.dueDate > now ? sub.dueDate : now;
      const newDueDate = new Date(baseDate);
      newDueDate.setDate(newDueDate.getDate() + sub.profile.validityDays);

      await tx.pppoeSubscription.update({
        where: { id: pppoeSubId },
        data: { status: 'ACTIVE', dueDate: newDueDate, suspendedAt: null, terminatedAt: null, terminationReason: null },
      });
    } else if (type === 'PPPOE_NEW') {
      const newDueDate = new Date();
      newDueDate.setDate(newDueDate.getDate() + sub.profile.validityDays);

      await tx.pppoeSubscription.update({
        where: { id: pppoeSubId },
        data: { status: 'ACTIVE', dueDate: newDueDate, suspendedAt: null, terminatedAt: null, terminationReason: null },
      });
    }
  },

  // ===== QUERY =====
  async getTransaction(userId: string, transactionId: string) {
    const trx = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: {
        voucherCode: {
          include: { profile: { select: { name: true, validity: true } } },
        },
        pppoeSub: { include: { profile: { select: { name: true } } } },
      },
    });
    if (!trx) throw new AppError('Transaksi tidak ditemukan', 404);
    if (trx.userId !== userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user?.role !== 'ADMIN') throw new AppError('Akses ditolak', 403);
    }
    return trx;
  },

  async listUserTransactions(userId: string, page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;
    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          voucherCode: {
            include: { profile: { select: { name: true } } },
          },
          pppoeSub: { select: { username: true } },
        },
      }),
      prisma.transaction.count({ where: { userId } }),
    ]);
    return { items, total, page, pageSize };
  },
    async listAllTransactions(page = 1, pageSize = 50) {
    const skip = (page - 1) * pageSize;
    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          user: { select: { id: true, username: true, fullName: true, role: true } },
          voucherCode: { select: { code: true } },
          pppoeSub: { select: { username: true } },
        },
      }),
      prisma.transaction.count(),
    ]);
    return { items, total, page, pageSize };
  },
};