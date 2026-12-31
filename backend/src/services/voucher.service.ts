import { prisma } from '../config/database';
import { settingsService } from './settings.service';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { userManagerService } from './usermanager.service';
import { generateVoucherCode } from '../utils/voucherCode';
import { generateReferenceId } from '../utils/referenceId';

interface CreateProfileInput {
  name: string;
  umProfileName: string;
  priceCustomer: number;
  priceReseller: number;
  validity: string;
  timeLimit?: string;
  dataLimit?: string;
}

interface GenerateBatchInput {
  profileId: string;
  quantity: number;
  batchLabel?: string;
  /** Batch untuk dijual fisik (dicetak) — tidak bisa dibeli online */
  isOffline?: boolean;
}

export const voucherService = {
  // ===== Profil Voucher =====
  async listProfiles(activeOnly = true) {
    return prisma.voucherProfile.findMany({
      where: activeOnly ? { isActive: true } : {},
      orderBy: { priceCustomer: 'asc' },
    });
  },

  async getProfile(id: string) {
    const profile = await prisma.voucherProfile.findUnique({ where: { id } });
    if (!profile) throw new AppError('Profil voucher tidak ditemukan', 404);
    return profile;
  },

  async createProfile(input: CreateProfileInput) {
    // Pastikan profil ada di MikroTik
    const exists = await userManagerService.profileExists(input.umProfileName);
    if (!exists) {
      throw new AppError(
        `Profil "${input.umProfileName}" tidak ditemukan di MikroTik. Buat dulu di CHR.`,
        400
      );
    }

    let profile;
    try {
      profile = await prisma.voucherProfile.create({
        data: {
          name: input.name,
          umProfileName: input.umProfileName,
          priceCustomer: input.priceCustomer,
          priceReseller: input.priceReseller,
          validity: input.validity,
          timeLimit: input.timeLimit,
          dataLimit: input.dataLimit,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(
          `Profil MikroTik "${input.umProfileName}" sudah dipakai profil voucher lain`,
          409
        );
      }
      throw err;
    }
    logger.info({ profileId: profile.id, um: input.umProfileName }, 'Voucher profile created');
    return profile;
  },

  async updateProfile(id: string, input: Partial<CreateProfileInput> & { isActive?: boolean }) {
    await this.getProfile(id);
    return prisma.voucherProfile.update({
      where: { id },
      data: {
        name: input.name,
        priceCustomer: input.priceCustomer,
        priceReseller: input.priceReseller,
        validity: input.validity,
        timeLimit: input.timeLimit,
        dataLimit: input.dataLimit,
        isActive: input.isActive,
      },
    });
  },

  // ===== Generate Batch =====
  async generateBatch(input: GenerateBatchInput, createdById: string) {
    const profile = await this.getProfile(input.profileId);
    if (!profile.isActive) throw new AppError('Profil tidak aktif', 400);

    const quantity = input.quantity;
    if (quantity < 1 || quantity > 1000) {
      throw new AppError('Jumlah harus antara 1 dan 1000', 400);
    }

    const batchId = generateReferenceId('BATCH');
    const label = input.batchLabel ?? batchId;

    // Generate kode unik (hindari duplikat)
    const codes = new Set<string>();
    while (codes.size < quantity) {
      codes.add(generateVoucherCode(8));
    }
    const codeList = Array.from(codes);

    // Simpan semua voucher ke DB dulu (status PENDING_UM)
    // Kita pakai status AVAILABLE tapi tandai umUserId null sampai berhasil di UM
    const created: string[] = [];
    const failed: Array<{ code: string; reason: string }> = [];

    for (const code of codeList) {
      try {
        // Push ke UM
        const umUser = await userManagerService.createUser({
          username: code,
          password: code,
          profile: profile.umProfileName,
          comment: `batch=${batchId}|profile=${profile.umProfileName}|price=${profile.priceCustomer}|created=${new Date().toISOString()}`,
        });

        // Simpan ke DB setelah berhasil di UM
        await prisma.voucherCode.create({
          data: {
            code,
            profileId: profile.id,
            batchId,
            status: 'AVAILABLE',
            isOffline: input.isOffline ?? false,
            umUserId: umUser['.id'],
          },
        });
        created.push(code);
      } catch (err: any) {
        logger.error({ err, code, batchId }, 'Gagal membuat voucher di UM');
        failed.push({ code, reason: err?.message ?? 'unknown' });
      }
    }

    logger.info(
      { batchId, total: quantity, success: created.length, failed: failed.length },
      'Batch generated'
    );

    return {
      batchId,
      label,
      profileId: profile.id,
      profileName: profile.name,
      totalRequested: quantity,
      totalCreated: created.length,
      totalFailed: failed.length,
      failed,
    };
  },


  /**
   * Tandai voucher menjadi USED bila username voucher-nya pernah
   * membuat sesi di User Manager (artinya kode sudah dipakai login hotspot).
   *
   * Kandidat:
   * - SOLD  → terjual online lewat transaksi
   * - AVAILABLE + isOffline → voucher fisik (dicetak untuk dijual tunai,
   *   tidak pernah lewat transaksi online sehingga statusnya tidak pernah SOLD)
   * Pencocokan case-insensitive karena username di sesi RouterOS bisa tersimpan
   * dalam huruf kecil.
   */
  async syncUsedStatus() {
    const sessions = await userManagerService.listSessions();
    const usedNames = new Set(
      sessions
        .map((r) => r.user)
        .filter((u: unknown): u is string => typeof u === 'string')
        .map((u) => u.trim().toUpperCase())
    );

    const candidates = await prisma.voucherCode.findMany({
      where: {
        OR: [
          { status: 'SOLD' },
          { isOffline: true, status: 'AVAILABLE' },
        ],
      },
      select: { id: true, code: true, status: true, isOffline: true },
    });

    let marked = 0;
    for (const v of candidates) {
      if (usedNames.has(v.code.trim().toUpperCase())) {
        await prisma.voucherCode.update({
          where: { id: v.id },
          data: { status: 'USED', usedAt: new Date() },
        });
        marked++;
      }
    }

    const soldChecked = candidates.filter((v) => v.status === 'SOLD').length;
    return {
      sessionsChecked: sessions.length,
      soldChecked,
      physicalChecked: candidates.length - soldChecked,
      markedUsed: marked,
    };
  },


  /**
   * Voucher yang sedang dipakai online: sesi aktif di User Manager yang
   * user-nya cocok dengan kode voucher terdaftar. Termasuk info pembeli.
   */
  async getActiveUsage() {
    const sessions = await userManagerService.listActiveSessions();
    if (sessions.length === 0) return [];

    const users = sessions
      .map((r) => r.user)
      .filter((u: unknown): u is string => typeof u === 'string');

    const vouchers = await prisma.voucherCode.findMany({
      where: { code: { in: users } },
      include: {
        profile: { select: { name: true, priceCustomer: true, validity: true } },
        soldTo: { select: { username: true, fullName: true, phone: true } },
      },
    });
    const byCode = new Map(vouchers.map((v) => [v.code.toUpperCase(), v]));

    return sessions
      .filter((r) => typeof r.user === 'string' && byCode.has(r.user.toUpperCase()))
      .map((r) => {
        const v = byCode.get(r.user.toUpperCase())!;
        return {
          sessionId: r['.id'],
          code: v.code,
          profileName: v.profile.name,
          profileValidity: v.profile.validity,
          price: v.profile.priceCustomer,
          status: v.status,
          buyer: v.soldTo
            ? { username: v.soldTo.username, fullName: v.soldTo.fullName, phone: v.soldTo.phone }
            : null,
          soldAt: v.soldAt,
          address: r.address,
          mac: r['mac-address'] ?? r.macAddress ?? null,
          uptime: r.uptime,
          sessionTimeLeft: r['session-time-left'] ?? r.sessionTimeLeft ?? null,
          startedAt: r.started ?? null,
        };
      });
  },


  /** R7: sesi hotspot aktif milik user sendiri (berdasarkan voucher yang dibelinya) */
  async getMyUsage(userId: string) {
    // kode voucher milik user ini
    const mine = await prisma.voucherCode.findMany({
      where: { soldToId: userId },
      select: { code: true, profile: { select: { name: true, validity: true } } },
    });
    if (mine.length === 0) return [];

    let sessions: Awaited<ReturnType<typeof userManagerService.listActiveSessions>> = [];
    try {
      sessions = await userManagerService.listActiveSessions();
    } catch {
      return []; // router offline — tampilkan kosong, bukan error
    }

    const byCode = new Map(mine.map((v) => [v.code.toUpperCase(), v]));
    return sessions
      .filter((r) => typeof r.user === 'string' && byCode.has(r.user.toUpperCase()))
      .map((r) => {
        const v = byCode.get(r.user.toUpperCase())!;
        return {
          code: v.code,
          profileName: v.profile.name,
          validity: v.profile.validity,
          address: r.address ?? null,
          mac: r['mac-address'] ?? r.macAddress ?? null,
          uptime: r.uptime ?? null,
          sessionTimeLeft: r['session-time-left'] ?? r.sessionTimeLeft ?? null,
          startedAt: r.started ?? null,
        };
      });
  },

  /**
   * Hapus user voucher dari User Manager router bila voucher sudah USED
   * lebih dari N hari (diatur admin). Record database TETAP disimpan
   * untuk laporan — hanya ditandai umDeleted agar tidak diulang.
   */
  async cleanupRouterVouchers() {
    const cfg = await settingsService.getAll();
    if (cfg.voucherCleanupEnabled !== true) {
      return { skipped: true as const, removed: 0, days: Number(cfg.voucherCleanupDays) };
    }
    const days = Number(cfg.voucherCleanupDays) || 30;
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const targets = await prisma.voucherCode.findMany({
      where: {
        status: 'USED',
        umDeleted: false,
        OR: [
          { usedAt: { lte: cutoff } },
          { usedAt: null, soldAt: { lte: cutoff } },
        ],
      },
      select: { id: true, code: true },
    });

    let removed = 0;
    for (const v of targets) {
      try {
        await userManagerService.removeUser(v.code);
      } catch (err) {
        // Router offline dsb. — dicoba lagi di siklus cron berikutnya
        logger.warn({ err, code: v.code }, 'Gagal hapus voucher dari router, diulang nanti');
        continue;
      }
      await prisma.voucherCode.update({
        where: { id: v.id },
        data: { umDeleted: true },
      });
      removed++;
    }

    logger.info({ removed, candidates: targets.length, days }, 'Pembersihan voucher dari router selesai');
    return { skipped: false as const, removed, candidates: targets.length, days };
  },


  /** Voucher milik user (sudah dibeli) beserta detail pembeliannya */
  async listMine(userId: string) {
    return prisma.voucherCode.findMany({
      where: { soldToId: userId },
      orderBy: [{ soldAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        profile: { select: { name: true, validity: true } },
        transaction: { select: { finalAmount: true, createdAt: true, referenceId: true } },
      },
    });
  },


  /**
   * Tandai seluruh voucher AVAILABLE dalam batch sebagai penjualan fisik.
   * Voucher bertanda tidak bisa dibeli online oleh customer/reseller.
   */
  async markBatchOffline(batchId: string) {
    const batch = await prisma.voucherCode.findFirst({ where: { batchId } });
    if (!batch) throw new AppError('Batch tidak ditemukan', 404);

    const result = await prisma.voucherCode.updateMany({
      where: { batchId, status: 'AVAILABLE' },
      data: { isOffline: true },
    });

    logger.info({ batchId, marked: result.count }, 'Batch ditandai penjualan fisik');
    return { marked: result.count };
  },

  // ===== List Batch =====
  async listBatches() {
    // Group by batchId
    const rows = await prisma.voucherCode.groupBy({
      by: ['batchId', 'profileId'],
      _count: { _all: true },
      _min: { createdAt: true },
    });

    const profileIds = Array.from(new Set(rows.map((r) => r.profileId)));
    const profiles = await prisma.voucherProfile.findMany({
      where: { id: { in: profileIds } },
      select: { id: true, name: true, umProfileName: true },
    });
    const profileMap = new Map(profiles.map((p) => [p.id, p]));

    return rows.map((r) => ({
      batchId: r.batchId,
      profileId: r.profileId,
      profileName: profileMap.get(r.profileId)?.name ?? '-',
      total: r._count._all,
      createdAt: r._min.createdAt,
    }));
  },

  // ===== List Voucher per Batch =====
  async listVouchersByBatch(batchId: string, status?: string) {    return prisma.voucherCode.findMany({
      where: {
        batchId,
        ...(status ? { status: status as any } : {}),
      },
      orderBy: { createdAt: 'asc' },
      include: {
        profile: {
          select: { name: true, umProfileName: true, priceCustomer: true, validity: true, timeLimit: true, dataLimit: true },
        },
        soldTo: { select: { id: true, username: true } },
      },
    });
  },

  // ===== Cari voucher lintas batch (untuk kotak pencarian admin) =====
  async searchVouchers(query: string) {
    const q = query.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (q.length < 2) return [];
    return prisma.voucherCode.findMany({
      where: { code: { contains: q } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        profile: { select: { name: true, priceCustomer: true, validity: true } },
        soldTo: { select: { id: true, username: true, fullName: true } },
      },
    });
  },

  /** R6: ambil satu voucher tepat berdasarkan kode (untuk cetak ulang satuan) */
  async getByCode(code: string) {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return null;
    return prisma.voucherCode.findUnique({
      where: { code: clean },
      include: {
        profile: { select: { name: true, priceCustomer: true, validity: true, timeLimit: true, dataLimit: true } },
        soldTo: { select: { id: true, username: true } },
      },
    });
  },

  // ===== Hapus Voucher (Admin) =====
  async deleteVoucher(codeId: string) {
    const voucher = await prisma.voucherCode.findUnique({ where: { id: codeId } });
    if (!voucher) throw new AppError('Voucher tidak ditemukan', 404);
    if (voucher.status === 'SOLD') {
      throw new AppError('Voucher sudah terjual, tidak bisa dihapus', 400);
    }

    // Hapus dari UM
    try {
      await userManagerService.removeUser(voucher.code);
    } catch (err) {
      logger.warn({ err, code: voucher.code }, 'Gagal hapus user di UM, lanjut hapus DB');
    }

    await prisma.voucherCode.delete({ where: { id: codeId } });
    logger.info({ codeId, code: voucher.code }, 'Voucher deleted');
  },
};