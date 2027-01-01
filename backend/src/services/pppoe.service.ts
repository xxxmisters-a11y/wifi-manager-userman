import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { userManagerService } from './usermanager.service';
import { hashPassword } from '../utils/password';
import { settingsService } from './settings.service';
import { wahaService } from './waha.service';

interface CreateSubscriptionInput {
  userId: string;
  profileId: string;
  username: string;
  password: string;
}

export const pppoeService = {
  // ===== Profil PPPoE =====
  async listProfiles(activeOnly = true) {
    return prisma.pppoeProfile.findMany({
      where: activeOnly ? { isActive: true } : {},
      orderBy: { price: 'asc' },
    });
  },

  async getProfile(id: string) {
    const profile = await prisma.pppoeProfile.findUnique({ where: { id } });
    if (!profile) throw new AppError('Profil PPPoE tidak ditemukan', 404);
    return profile;
  },

  async createProfile(input: {
    name: string;
    umProfileName: string;
    price: number;
    rateLimit: string;
    validityDays: number;
  }) {
    const exists = await userManagerService.profileExists(input.umProfileName);
    if (!exists) {
      throw new AppError(
        `Profil "${input.umProfileName}" tidak ditemukan di MikroTik. Buat dulu di CHR.`,
        400
      );
    }

    let profile;
    try {
      profile = await prisma.pppoeProfile.create({
        data: {
          name: input.name,
          umProfileName: input.umProfileName,
          price: input.price,
          rateLimit: input.rateLimit,
          validityDays: input.validityDays,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(
          `Profil MikroTik "${input.umProfileName}" sudah dipakai paket PPPoE lain`,
          409
        );
      }
      throw err;
    }
    logger.info({ profileId: profile.id, um: input.umProfileName }, 'PPPoE profile created');
    return profile;
  },

  async updateProfile(id: string, input: Partial<{
    name: string;
    umProfileName: string;
    price: number;
    rateLimit: string;
    validityDays: number;
    isActive: boolean;
  }>) {
    const existing = await prisma.pppoeProfile.findUnique({ where: { id } });
    if (!existing) throw new AppError('Profil PPPoE tidak ditemukan', 404);
    return prisma.pppoeProfile.update({ where: { id }, data: input });
  },

  // ===== Langganan =====
  async createSubscription(input: CreateSubscriptionInput) {
    const user = await prisma.user.findUnique({ where: { id: input.userId } });
    if (!user) throw new AppError('User tidak ditemukan', 404);

    const profile = await this.getProfile(input.profileId);

    const existing = await prisma.pppoeSubscription.findUnique({
      where: { username: input.username },
    });
    if (existing) {
      throw new AppError(`Username PPPoE "${input.username}" sudah digunakan`, 409);
    }

    // Buat user di MikroTik (UM)
    const umUser = await userManagerService.createUser({
      username: input.username,
      password: input.password,
      profile: profile.umProfileName,
      comment: `pppoe|user=${input.userId}|profile=${profile.umProfileName}|created=${new Date().toISOString()}`,
    });

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + profile.validityDays);

    const subscription = await prisma.pppoeSubscription.create({
      data: {
        userId: input.userId,
        username: input.username,
        passwordHash: await hashPassword(input.password),
        profileId: profile.id,
        umUserId: umUser['.id'],
        dueDate,
        status: 'ACTIVE',
      },
      include: {
        user: { select: { username: true, fullName: true } },
        profile: true,
      },
    });

    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: 'PPPOE_ACTIVATED',
        title: 'Langganan PPPoE Aktif',
        message: `Langganan PPPoE ${profile.name} aktif. Username: ${input.username}. Jatuh tempo: ${dueDate.toLocaleDateString('id-ID')}`,
        data: { subscriptionId: subscription.id, username: input.username },
      },
    });

    logger.info(
      { subscriptionId: subscription.id, username: input.username },
      'PPPoE subscription created'
    );
    return subscription;
  },

  async listSubscriptions(filter?: { userId?: string; status?: string }) {
    return prisma.pppoeSubscription.findMany({
      where: {
        ...(filter?.userId ? { userId: filter.userId } : {}),
        ...(filter?.status ? { status: filter.status as any } : {}),
      },
      orderBy: { dueDate: 'asc' },
      include: {
        user: { select: { id: true, username: true, fullName: true, email: true } },
        profile: { select: { name: true, price: true } },
      },
    });
  },

  async getSubscription(id: string, userId?: string) {
    const sub = await prisma.pppoeSubscription.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, username: true, fullName: true, email: true } },
        profile: true,
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);
    if (userId && sub.userId !== userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user?.role !== 'ADMIN') throw new AppError('Akses ditolak', 403);
    }
    return sub;
  },

  // ===== Auto-Suspend & Re-enable =====
  async suspendExpired() {
    const now = new Date();
    const expired = await prisma.pppoeSubscription.findMany({
      where: {
        status: 'ACTIVE',
        dueDate: { lt: now },
      },
    });

    let suspended = 0;
    for (const sub of expired) {
      try {
        await userManagerService.disableUser(sub.username);
        await prisma.pppoeSubscription.update({
          where: { id: sub.id },
          data: { status: 'SUSPENDED', suspendedAt: new Date() },
        });

        await prisma.notification.create({
          data: {
            userId: sub.userId,
            type: 'PPPOE_SUSPENDED',
            title: 'Langganan PPPoE Ditangguhkan',
            message: `Langganan ${sub.username} telah ditangguhkan karena melewati jatuh tempo. Silakan perpanjang.`,
            data: { subscriptionId: sub.id },
          },
        });
        suspended++;
        wahaService
          .sendToUser(
            sub.userId,
            `Halo! Langganan PPPoE ${sub.username} ditangguhkan karena melewati jatuh tempo ⚠️
Perpanjang di aplikasi untuk mengaktifkan kembali.`
          )
          .catch(() => {});
        logger.info({ username: sub.username }, 'PPPoE suspended');
      } catch (err) {
        logger.error({ err, username: sub.username }, 'Gagal suspend PPPoE');
      }
    }

    return { total: expired.length, suspended };
  },

  // ===== Hentikan / hapus / aktifkan ulang =====
  /**
   * Hentikan langganan: akun di router dinonaktifkan, semua tagihan PENDING dibatalkan
   * (sehingga reminder WA berhenti), status → TERMINATED. Record tetap disimpan.
   */
  async terminateSubscription(id: string, reason: string) {
    const sub = await prisma.pppoeSubscription.findUnique({ where: { id } });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);
    if (sub.status === 'TERMINATED') throw new AppError('Langganan sudah dihentikan', 409);

    // User UM yang sudah tidak ada di router tidak menghalangi penghentian
    try {
      await userManagerService.disableUser(sub.username);
    } catch (err: any) {
      if (err?.statusCode !== 404) throw err;
      logger.warn({ username: sub.username }, 'User UM tidak ditemukan saat terminate — lanjut');
    }

    const cancelled = await prisma.pppoeInvoice.updateMany({
      where: { subscriptionId: id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });

    // Transaksi yang masih menunggu (tunai belum dikonfirmasi / QRIS aktif) ikut dibatalkan
    // agar tidak ada pembayaran yang dikonfirmasi untuk layanan yang sudah dihentikan.
    const cancelledTrx = await prisma.transaction.updateMany({
      where: { pppoeSubId: id, status: 'PENDING' },
      data: { status: 'CANCELLED', failureReason: 'Langganan dihentikan' },
    });

    const now = new Date();
    await prisma.pppoeSubscription.update({
      where: { id },
      data: { status: 'TERMINATED', terminatedAt: now, terminationReason: reason.slice(0, 191) },
    });

    await prisma.notification.create({
      data: {
        userId: sub.userId,
        type: 'SYSTEM',
        title: 'Langganan PPPoE Dihentikan',
        message: `Langganan ${sub.username} telah dihentikan. Tagihan yang belum dibayar dibatalkan dan tidak ada lagi pengingat.`,
        data: { subscriptionId: id, reason },
      },
    });
    wahaService
      .sendToUser(
        sub.userId,
        `Halo! Layanan PPPoE ${sub.username} telah dihentikan.\nTagihan yang belum dibayar dibatalkan. Jika ingin berlangganan lagi, silakan hubungi admin. Terima kasih. 🙏`
      )
      .catch(() => {});

    logger.info({ subscriptionId: id, username: sub.username, reason, cancelled: cancelled.count, cancelledTrx: cancelledTrx.count }, 'PPPoE terminated');
    return { subscriptionId: id, username: sub.username, cancelledInvoices: cancelled.count, cancelledTransactions: cancelledTrx.count };
  },

  /**
   * Hapus langganan permanen: user dihapus dari router + record DB.
   * Riwayat transaksi tetap disimpan (pppoeSubId di-null-kan); tagihan ikut terhapus.
   */
  async deleteSubscription(id: string) {
    const sub = await prisma.pppoeSubscription.findUnique({ where: { id } });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);

    await userManagerService.removeUser(sub.username);
    await prisma.pppoeSubscription.delete({ where: { id } });

    logger.info({ subscriptionId: id, username: sub.username }, 'PPPoE subscription deleted');
    return { subscriptionId: id, username: sub.username };
  },

  /** Aktifkan ulang langganan yang ditangguhkan/dihentikan: masa aktif baru dari sekarang */
  async reactivateSubscription(id: string) {
    const sub = await prisma.pppoeSubscription.findUnique({
      where: { id },
      include: { profile: { select: { name: true, validityDays: true } } },
    });
    if (!sub) throw new AppError('Langganan tidak ditemukan', 404);
    if (sub.status === 'ACTIVE') throw new AppError('Langganan sudah aktif', 409);

    await userManagerService.enableUser(sub.username);

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + sub.profile.validityDays);
    await prisma.pppoeSubscription.update({
      where: { id },
      data: { status: 'ACTIVE', dueDate, suspendedAt: null, terminatedAt: null, terminationReason: null },
    });

    await prisma.notification.create({
      data: {
        userId: sub.userId,
        type: 'PPPOE_ACTIVATED',
        title: 'Langganan PPPoE Aktif Kembali',
        message: `Langganan ${sub.username} aktif kembali hingga ${dueDate.toLocaleDateString('id-ID')}.`,
        data: { subscriptionId: id },
      },
    });
    logger.info({ subscriptionId: id, username: sub.username }, 'PPPoE reactivated');
    return { subscriptionId: id, username: sub.username, dueDate };
  },

  /**
   * Hentikan otomatis langganan yang lewat jatuh tempo lebih dari
   * `pppoeAutoTerminateDays` hari (0 = fitur mati). Dijalankan cron harian.
   */
  async autoTerminateOverdue() {
    const days = await settingsService.getNumber('pppoeAutoTerminateDays');
    if (days <= 0) return { enabled: false, checked: 0, terminated: 0, failed: 0 };

    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const subs = await prisma.pppoeSubscription.findMany({
      where: { status: { not: 'TERMINATED' }, dueDate: { lt: cutoff } },
      select: { id: true },
    });

    const reason = `Tidak dibayar lebih dari ${days} hari setelah jatuh tempo`;
    let terminated = 0;
    let failed = 0;
    for (const sub of subs) {
      try {
        await this.terminateSubscription(sub.id, reason);
        terminated++;
      } catch (err) {
        failed++;
        logger.error({ err, subscriptionId: sub.id }, 'Gagal auto-terminate PPPoE');
      }
    }
    return { enabled: true, checked: subs.length, terminated, failed };
  },

  // ===== Reminder Jatuh Tempo =====
  async sendDueReminders() {
    const now = new Date();
    const reminderDays = await settingsService.getNumber('pppoeReminderDays');
    const inNDays = new Date(now.getTime() + reminderDays * 24 * 60 * 60 * 1000);

    const subs = await prisma.pppoeSubscription.findMany({
      where: {
        status: 'ACTIVE',
        dueDate: { gte: now, lte: inNDays },
      },
    });

    let sent = 0;
    for (const sub of subs) {
      const daysLeft = Math.ceil(
        (sub.dueDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
      );

      await prisma.notification.create({
        data: {
          userId: sub.userId,
          type: 'PPPOE_DUE_SOON',
          title: 'Pengingat Jatuh Tempo',
          message: `Langganan ${sub.username} akan jatuh tempo dalam ${daysLeft} hari. Silakan perpanjang.`,
          data: { subscriptionId: sub.id, dueDate: sub.dueDate.toISOString() },
        },
      });
      sent++;
      wahaService
        .sendToUser(
          sub.userId,
          `Halo! Pengingat ⏰
Langganan PPPoE ${sub.username} akan jatuh tempo dalam ${daysLeft} hari (${sub.dueDate.toLocaleDateString('id-ID')}).
Perpanjang di aplikasi ya.`
        )
        .catch(() => {});
    }

    return { total: subs.length, sent };
  },
};