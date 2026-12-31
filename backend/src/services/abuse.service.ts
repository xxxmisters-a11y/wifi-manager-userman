import { prisma } from '../config/database';
import { userManagerService } from './usermanager.service';
import { settingsService } from './settings.service';
import { wahaService } from './waha.service';
import { logger } from '../utils/logger';
import { failureSummary } from './login-failures';

/**
 * Deteksi penyalahgunaan voucher: satu kode voucher dipakai oleh
 * BANYAK perangkat (MAC berbeda) di router — indikasi voucher dijual
 * ulang / dibagikan ke tetangga. Data diambil langsung dari sesi
 * User Manager, lalu dicocokkan dengan voucher terdaftar.
 */

export interface VoucherAbuseItem {
  code: string;
  profileName: string;
  macCount: number;
  macs: string[];
  lastUptime: string | null;
  status: string;
  buyer: { username: string; fullName: string | null; phone: string | null } | null;
}

export const abuseService = {
  /** Analisis sesi router → temukan voucher yang dipakai > maxMacs perangkat */
  async detect(maxMacs = 2): Promise<{
    checkedCodes: number;
    activeSessions: number;
    anomalies: VoucherAbuseItem[];
  }> {
    const sessions = await userManagerService.listActiveSessions();

    // kelompokkan sesi per user voucher
    const byCode = new Map<string, { macs: Set<string>; lastUptime: string | null }>();
    for (const s of sessions) {
      const code = s.user;
      if (typeof code !== 'string' || !/^[A-Z0-9]{4,16}$/.test(code.toUpperCase())) continue;
      const entry = byCode.get(code.toUpperCase()) ?? {
        macs: new Set<string>(),
        lastUptime: null,
      };
      if (typeof s['mac-address'] === 'string' && s['mac-address']) {
        entry.macs.add(s['mac-address']);
      } else if (typeof s.address === 'string') {
        entry.macs.add(`ip:${s.address}`);
      }
      if (typeof s.uptime === 'string') entry.lastUptime = s.uptime;
      byCode.set(code.toUpperCase(), entry);
    }

    const suspiciousCodes = Array.from(byCode.entries())
      .filter(([, v]) => v.macs.size > maxMacs)
      .map(([code]) => code);

    if (suspiciousCodes.length === 0) {
      return { checkedCodes: byCode.size, activeSessions: sessions.length, anomalies: [] };
    }

    const vouchers = await prisma.voucherCode.findMany({
      where: { code: { in: suspiciousCodes } },
      include: {
        profile: { select: { name: true } },
        soldTo: { select: { username: true, fullName: true, phone: true } },
      },
    });
    const byCodeDb = new Map(vouchers.map((v) => [v.code, v]));

    const anomalies: VoucherAbuseItem[] = [];
    for (const code of suspiciousCodes) {
      const v = byCodeDb.get(code);
      if (!v) continue; // bukan voucher terdaftar (mungkin user manual) — abaikan
      const entry = byCode.get(code)!;
      anomalies.push({
        code,
        profileName: v.profile.name,
        macCount: entry.macs.size,
        macs: Array.from(entry.macs),
        lastUptime: entry.lastUptime,
        status: v.status,
        buyer: v.soldTo
          ? {
              username: v.soldTo.username,
              fullName: v.soldTo.fullName,
              phone: v.soldTo.phone,
            }
          : null,
      });
    }

    anomalies.sort((a, b) => b.macCount - a.macCount);
    return { checkedCodes: byCode.size, activeSessions: sessions.length, anomalies };
  },

  /** Cron harian: deteksi + alert WA ke admin bila ada anomali baru */
  async dailyCheck() {
    const result = await this.detect(2);
    if (result.anomalies.length === 0) return result;

    const phone = await settingsService.getString('businessPhone');
    if (phone) {
      const lines = result.anomalies
        .slice(0, 5)
        .map(
          (a) =>
            `• ${a.code} (${a.profileName}) dipakai ${a.macCount} perangkat`
        );
      await wahaService
        .sendToPhone(
          phone,
          `⚠️ *Peringatan Penyalahgunaan*\n\n${result.anomalies.length} voucher dipakai lebih dari 2 perangkat:\n\n${lines.join('\n')}\n\nCek detail di menu Deteksi Penyalahgunaan.`
        )
        .catch(() => {});
    }

    logger.warn(
      { count: result.anomalies.length, codes: result.anomalies.map((a) => a.code) },
      'Anomali pemakaian voucher terdeteksi'
    );
    return result;
  },

  /**
   * Deteksi anomali lanjutan (dipakai endpoint /admin/ai/anomalies):
   * 1. Voucher terjual tak pernah dipakai (> idleDays sejak terjual)
   * 2. Pola top-up mencurigakan dalam 24 jam (banyak bukti tunai menggantung
   *    per user, atau nilai top-up user melonjak)
   * 3. Lonjakan login gagal (30 menit terakhir, dari catatan in-memory)
   */
  async detectAdvanced(): Promise<{
    unusedSoldVouchers: {
      count: number;
      items: Array<{ code: string; profileName: string; buyer: string | null; soldAt: Date }>;
    };
    suspiciousTopups: {
      pendingCash: Array<{ username: string; fullName: string | null; pendingCount: number; totalAmount: number }>;
      highVolume: Array<{ username: string; fullName: string | null; count: number; totalAmount: number }>;
    };
    failedLogins: {
      total: number;
      topIdentifiers: Array<{ identifier: string; count: number }>;
      topIps: Array<{ ip: string; count: number }>;
    };
  }> {
    // 1. Voucher terjual yang menganggur > 7 hari
    const idleCutoff = new Date(Date.now() - 7 * 86_400_000);
    const idleVouchers = await prisma.voucherCode.findMany({
      where: { status: 'SOLD', isOffline: false, soldAt: { lt: idleCutoff } },
      orderBy: { soldAt: 'asc' },
      take: 10,
      include: {
        profile: { select: { name: true } },
        soldTo: { select: { username: true } },
      },
    });

    // 2a. Banyak bukti tunai PENDING dari user yang sama (24 jam)
    const dayAgo = new Date(Date.now() - 24 * 3600_000);
    const pendingCash = await prisma.transaction.groupBy({
      by: ['userId'],
      where: { type: 'TOPUP', paymentMethod: 'CASH', status: 'PENDING', createdAt: { gte: dayAgo } },
      _count: true,
      _sum: { finalAmount: true },
    });
    const pendingCashFlagged = pendingCash.filter((g) => g._count >= 3);
    const usersForPending = await prisma.user.findMany({
      where: { id: { in: pendingCashFlagged.map((g) => g.userId) } },
      select: { id: true, username: true, fullName: true },
    });
    const userById = new Map(usersForPending.map((u) => [u.id, u]));

    // 2b. Volume top-up melonjak: total > Rp300.000 atau ≥5x dalam 24 jam
    const topups24h = await prisma.transaction.groupBy({
      by: ['userId'],
      where: { type: 'TOPUP', status: 'PAID', createdAt: { gte: dayAgo } },
      _count: true,
      _sum: { finalAmount: true },
    });
    const highVolume = topups24h.filter(
      (g) => Number(g._sum.finalAmount ?? 0) > 300_000 || g._count >= 5
    );
    const usersForVolume = await prisma.user.findMany({
      where: { id: { in: highVolume.map((g) => g.userId) } },
      select: { id: true, username: true, fullName: true },
    });
    const userById2 = new Map(usersForVolume.map((u) => [u.id, u]));

    // 3. Lonjakan login gagal (30 menit terakhir)
    const failed = failureSummary(3);

    return {
      unusedSoldVouchers: {
        count: idleVouchers.length,
        items: idleVouchers.map((v) => ({
          code: v.code,
          profileName: v.profile.name,
          buyer: v.soldTo?.username ?? null,
          soldAt: v.soldAt ?? v.createdAt,
        })),
      },
      suspiciousTopups: {
        pendingCash: pendingCashFlagged.map((g) => ({
          username: userById.get(g.userId)?.username ?? '?',
          fullName: userById.get(g.userId)?.fullName ?? null,
          pendingCount: g._count,
          totalAmount: Number(g._sum.finalAmount ?? 0),
        })),
        highVolume: highVolume.map((g) => ({
          username: userById2.get(g.userId)?.username ?? '?',
          fullName: userById2.get(g.userId)?.fullName ?? null,
          count: g._count,
          totalAmount: Number(g._sum.finalAmount ?? 0),
        })),
      },
      failedLogins: failed,
    };
  },
};
