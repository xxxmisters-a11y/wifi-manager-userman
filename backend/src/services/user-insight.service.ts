import { prisma } from '../config/database';

/** Kumpulkan data perilaku satu user untuk analisis AI (read-only) */
export async function gatherUserData(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      username: true,
      fullName: true,
      role: true,
      balance: true,
      isActive: true,
      createdAt: true,
      phone: true,
    },
  });
  if (!user) return null;

  const [trxCount, trxAgg, recentTrxs, subs, invoices, vouchersBought, vouchersUsed, lastLoginRow] =
    await Promise.all([
      prisma.transaction.count({ where: { userId } }),
      prisma.transaction.aggregate({
        where: { userId, status: { in: ['PAID', 'PAID_LATE'] } },
        _sum: { finalAmount: true },
      }),
      prisma.transaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { type: true, paymentMethod: true, finalAmount: true, status: true, createdAt: true },
      }),
      prisma.pppoeSubscription.findMany({
        where: { userId },
        select: { username: true, status: true, dueDate: true },
      }),
      prisma.pppoeInvoice.findMany({
        where: { userId },
        select: { status: true, dueDate: true, paidAt: true, amount: true },
      }),
      prisma.voucherCode.count({ where: { soldToId: userId } }),
      prisma.voucherCode.count({ where: { soldToId: userId, status: 'USED' } }),
      prisma.auditLog.findFirst({
        where: { userId, action: 'auth.login' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);

  const paidInvoices = invoices.filter((i) => i.paidAt);
  const lateInvoices = paidInvoices.filter((i) => i.paidAt && i.paidAt > i.dueDate);
  const pendingInvoices = invoices.filter((i) => i.status === 'PENDING');

  return {
    user,
    tenureDays: Math.floor((Date.now() - new Date(user.createdAt).getTime()) / 86400000),
    transactions: {
      total: trxCount,
      totalPaid: Number(trxAgg._sum.finalAmount ?? 0),
      recent: recentTrxs,
    },
    pppoe: {
      subscriptions: subs,
      invoices: {
        total: invoices.length,
        paidLate: lateInvoices.length,
        pending: pendingInvoices.length,
      },
    },
    vouchers: { bought: vouchersBought, used: vouchersUsed },
    lastLogin: lastLoginRow?.createdAt ?? null,
  };
}
