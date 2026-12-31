import { prisma } from '../config/database';

/** Statistik penjualan per paket voucher untuk analisis AI */
export async function gatherPackageSales() {
  const profiles = await prisma.voucherProfile.findMany({
    select: {
      id: true,
      name: true,
      priceCustomer: true,
      priceReseller: true,
      validity: true,
      isActive: true,
    },
    orderBy: { priceCustomer: 'asc' },
  });

  const result = [];
  for (const p of profiles) {
    const [sold, used, stock, revenueAgg, lastSale] = await Promise.all([
      prisma.voucherCode.count({ where: { profileId: p.id, status: { in: ['SOLD', 'USED'] } } }),
      prisma.voucherCode.count({ where: { profileId: p.id, status: 'USED' } }),
      prisma.voucherCode.count({ where: { profileId: p.id, status: 'AVAILABLE', isOffline: false } }),
      prisma.transaction.aggregate({
        where: {
          type: 'VOUCHER',
          status: { in: ['PAID', 'PAID_LATE'] },
          voucherProfileId: p.id,
        },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.voucherCode.findFirst({
        where: { profileId: p.id, status: 'USED' },
        orderBy: { usedAt: 'desc' },
        select: { usedAt: true },
      }),
    ]);

    const margin = Math.max(0, Number(p.priceCustomer) - Number(p.priceReseller));
    result.push({
      name: p.name,
      priceCustomer: Number(p.priceCustomer),
      priceReseller: Number(p.priceReseller),
      margin,
      validity: p.validity,
      isActive: p.isActive,
      sold: sold,
      used: used,
      stockOnline: stock,
      revenue: Number(revenueAgg._sum.finalAmount ?? 0),
      lastUsed: lastSale?.usedAt ?? null,
    });
  }
  return result;
}
