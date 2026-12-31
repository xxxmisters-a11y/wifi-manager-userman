import { prisma } from '../config/database';
import { settingsService } from './settings.service';

/** Statistik ringkas untuk dashboard admin — semua dari data nyata */
export const statsService = {
  async getAdminDashboard() {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      voucherAvailable,
      pppoeActive,
      pendingCash,
      totalUsers,
      activeResellers,
      todayAgg,
      recentTransactions,
    ] = await Promise.all([
      prisma.voucherCode.count({ where: { status: 'AVAILABLE' } }),
      prisma.pppoeSubscription.count({ where: { status: 'ACTIVE' } }),
      prisma.transaction.count({ where: { paymentMethod: 'CASH', status: 'PENDING' } }),
      prisma.user.count(),
      prisma.user.count({ where: { role: 'RESELLER', isActive: true } }),
      prisma.transaction.aggregate({
        where: {
          status: { in: ['PAID', 'PAID_LATE'] },
          paidAt: { gte: startOfToday },
        },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.transaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: {
          id: true,
          referenceId: true,
          type: true,
          paymentMethod: true,
          finalAmount: true,
          status: true,
          createdAt: true,
          user: { select: { username: true, fullName: true } },
        },
      }),
    ]);

    // R2: profil voucher dengan stok di bawah ambang (untuk badge dashboard)
    const threshold = await settingsService.getNumber('lowStockThreshold');
    let lowStockProfiles: Array<{ name: string; stock: number }> = [];
    if (threshold > 0) {
      const profiles = await prisma.voucherProfile.findMany({ where: { isActive: true }, select: { id: true, name: true } });
      for (const pr of profiles) {
        const stock = await prisma.voucherCode.count({
          where: { profileId: pr.id, status: 'AVAILABLE', isOffline: false },
        });
        if (stock < threshold) lowStockProfiles.push({ name: pr.name, stock });
      }
    }

    return {
      voucherAvailable,
      pppoeActive,
      pendingCash,
      totalUsers,
      activeResellers,
      revenueToday: Number(todayAgg._sum.finalAmount ?? 0),
      transactionsToday: todayAgg._count,
      recentTransactions,
      lowStockProfiles,
    };
  },

  /** Statistik dashboard milik user sendiri (customer / reseller) */
  async getMyStats(userId: string, role: string) {
    const paidWhere = {
      userId,
      status: { in: ['PAID', 'PAID_LATE'] as any },
    };
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [vouchersBought, vouchersSold, activePppoe, pppoeCount, spendAgg, trxCount, topupAgg, monthSpendAgg, soldThisMonth] =
      await Promise.all([
        prisma.voucherCode.count({ where: { soldToId: userId } }),
        // Terjual = voucher milik reseller yang sudah dipakai pelanggan
        prisma.voucherCode.count({ where: { soldToId: userId, status: 'USED' } }),
        prisma.pppoeSubscription.count({ where: { userId, status: 'ACTIVE' } }),
        prisma.pppoeSubscription.count({ where: { userId } }),
        prisma.transaction.aggregate({
          where: paidWhere,
          _sum: { finalAmount: true },
        }),
        prisma.transaction.count({ where: { userId } }),
        prisma.transaction.aggregate({
          where: { userId, type: 'TOPUP', status: { in: ['PAID', 'PAID_LATE'] as any } },
          _sum: { finalAmount: true },
        }),
        prisma.transaction.aggregate({
          where: {
            userId,
            type: 'VOUCHER',
            status: { in: ['PAID', 'PAID_LATE'] as any },
            paidAt: { gte: monthStart },
          },
          _sum: { finalAmount: true },
        }),
        // Margin reseller bulan ini: selisih harga customer - harga reseller
        // untuk voucher miliknya yang sudah terjual (USED) bulan ini
        prisma.voucherCode.findMany({
          where: { soldToId: userId, status: 'USED', soldAt: { gte: monthStart } },
          select: { profile: { select: { priceCustomer: true, priceReseller: true } } },
        }),
      ]);

    const monthRevenue = soldThisMonth.reduce(
      (sum, v) =>
        sum + Math.max(0, Number(v.profile.priceCustomer) - Number(v.profile.priceReseller)),
      0
    );

    // ===== Peringkat (gamifikasi) =====
    let rank: number | null = null;
    let rankOf: number | null = null;
    let rankLabel = '';

    if (role === 'RESELLER') {
      // Peringkat berdasarkan komisi bulan ini (margin voucher terjual)
      const board = await this.getResellerLeaderboard();
      const sorted = [...board].sort((a, b) => b.monthCommission - a.monthCommission);
      rankOf = sorted.length;
      rank = sorted.findIndex((r) => r.id === userId) + 1 || null;
      rankLabel = 'Komisi Bulan Ini';
    } else if (role === 'CUSTOMER') {
      // Peringkat berdasarkan total belanja (semua transaksi lunas antar customer)
      const customers = await prisma.user.findMany({
        where: { role: 'CUSTOMER' },
        select: { id: true },
      });
      const spendRows = await prisma.transaction.groupBy({
        by: ['userId'],
        where: {
          userId: { in: customers.map((c) => c.id) },
          status: { in: ['PAID', 'PAID_LATE'] },
        },
        _sum: { finalAmount: true },
      });
      const sorted = spendRows
        .map((r) => ({ userId: r.userId, spent: Number(r._sum.finalAmount ?? 0) }))
        .sort((a, b) => b.spent - a.spent);
      rankOf = sorted.length;
      rank = sorted.findIndex((r) => r.userId === userId) + 1 || null;
      rankLabel = 'Total Belanja';
    }

    return {
      role,
      vouchersBought,
      vouchersSold,
      activePppoe,
      pppoeCount,
      totalSpent: Number(spendAgg._sum.finalAmount ?? 0),
      transactionsCount: trxCount,
      totalTopup: Number(topupAgg._sum.finalAmount ?? 0),
      monthRevenue,
      monthSpend: Number(monthSpendAgg._sum.finalAmount ?? 0),
      rank,
      rankOf,
      rankLabel,
    };
  },

  /** Deret pendapatan per hari untuk grafik laporan */
  async getRevenueSeries(days = 30) {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - (days - 1));

    const rows = await prisma.transaction.findMany({
      where: {
        status: { in: ['PAID', 'PAID_LATE'] as any },
        paidAt: { gte: from },
      },
      select: { finalAmount: true, paidAt: true, createdAt: true, type: true },
    });

    // kelompokkan per tanggal lokal (bukan UTC agar tidak geser timezone)
    const localKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;

    const map = new Map<string, { date: string; revenue: number; count: number }>();
    for (let i = 0; i < days; i++) {
      const d = new Date(from);
      d.setDate(d.getDate() + i);
      const key = localKey(d);
      map.set(key, { date: key, revenue: 0, count: 0 });
    }
    for (const r of rows) {
      const key = localKey(r.paidAt ?? r.createdAt);
      const entry = map.get(key);
      if (entry) {
        entry.revenue += Number(r.finalAmount);
        entry.count += 1;
      }
    }
    return Array.from(map.values());
  },

  /** Transaksi untuk laporan + ringkasan per tipe & metode */
  async getReportTransactions(opts: {
    from?: Date;
    to?: Date;
    type?: string;
    status?: string;
  }) {
    const where: any = {};
    if (opts.from || opts.to) {
      where.createdAt = {};
      if (opts.from) where.createdAt.gte = opts.from;
      if (opts.to) where.createdAt.lte = opts.to;
    }
    if (opts.type) where.type = opts.type;
    if (opts.status) where.status = opts.status;

    const [items, summary] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 1000,
        include: {
          user: { select: { username: true, fullName: true, role: true } },
          voucherCode: { select: { code: true } },
          pppoeSub: { select: { username: true } },
        },
      }),
      prisma.transaction.groupBy({
        by: ['type', 'paymentMethod'],
        where,
        _sum: { finalAmount: true },
        _count: true,
      }),
    ]);

    return { items, summary };
  },

  /** Leaderboard reseller: komisi (margin) & penjualan per reseller */
  async getResellerLeaderboard() {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const resellers = await prisma.user.findMany({
      where: { role: 'RESELLER' },
      select: { id: true, username: true, fullName: true, isActive: true },
      orderBy: { username: 'asc' },
    });
    const ids = resellers.map((r) => r.id);
    if (ids.length === 0) return [];

    const [boughtRows, spentRows, usedVouchers] = await Promise.all([
      prisma.voucherCode.groupBy({
        by: ['soldToId'],
        where: { soldToId: { in: ids } },
        _count: true,
      }),
      prisma.transaction.groupBy({
        by: ['userId'],
        where: {
          userId: { in: ids },
          type: 'VOUCHER',
          status: { in: ['PAID', 'PAID_LATE'] },
        },
        _sum: { finalAmount: true },
      }),
      // voucher milik reseller yang sudah dipakai pelanggan (= terjual)
      prisma.voucherCode.findMany({
        where: { soldToId: { in: ids }, status: 'USED' },
        select: {
          soldToId: true,
          soldAt: true,
          profile: { select: { priceCustomer: true, priceReseller: true } },
        },
      }),
    ]);

    const boughtMap = new Map(boughtRows.map((r) => [r.soldToId!, r._count]));
    const spentMap = new Map(spentRows.map((r) => [r.userId!, Number(r._sum.finalAmount ?? 0)]));

    const totalCommission = new Map<string, number>();
    const monthCommission = new Map<string, number>();
    const soldCount = new Map<string, number>();
    for (const v of usedVouchers) {
      if (!v.soldToId) continue;
      const margin = Math.max(0, Number(v.profile.priceCustomer) - Number(v.profile.priceReseller));
      totalCommission.set(v.soldToId, (totalCommission.get(v.soldToId) ?? 0) + margin);
      soldCount.set(v.soldToId, (soldCount.get(v.soldToId) ?? 0) + 1);
      if (v.soldAt && v.soldAt >= monthStart) {
        monthCommission.set(v.soldToId, (monthCommission.get(v.soldToId) ?? 0) + margin);
      }
    }

    return resellers.map((r) => ({
      id: r.id,
      username: r.username,
      fullName: r.fullName,
      isActive: r.isActive,
      vouchersBought: boughtMap.get(r.id) ?? 0,
      vouchersSold: soldCount.get(r.id) ?? 0,
      totalSpent: spentMap.get(r.id) ?? 0,
      totalCommission: totalCommission.get(r.id) ?? 0,
      monthCommission: monthCommission.get(r.id) ?? 0,
    }));
  },
};

