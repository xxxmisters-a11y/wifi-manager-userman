import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { generateReferenceId } from '../utils/referenceId';
import { generateUniqueCode } from '../utils/uniqueCode';
import { settingsService } from './settings.service';
import { wahaService } from './waha.service';
import { addCheckJob } from '../jobs/queue';
import { userManagerService } from './usermanager.service';

export const invoiceService = {
  /**
   * Buat tagihan untuk langganan ACTIVE yang jatuh temponya mendekat.
   * Dijalankan cron harian; unik per langganan + periode (bulan jatuh tempo).
   */
  async generateUpcoming() {
    const days = await settingsService.getNumber('invoiceGenerateDays');
    const now = new Date();
    const horizon = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const subs = await prisma.pppoeSubscription.findMany({
      where: { status: 'ACTIVE', dueDate: { gte: now, lte: horizon } },
      include: { profile: { select: { price: true } } },
    });

    let created = 0;
    for (const sub of subs) {
      // periode = bulan dari jatuh tempo (unik per langganan+bulan)
      const period = new Date(sub.dueDate.getFullYear(), sub.dueDate.getMonth(), 1);

      const existing = await prisma.pppoeInvoice.findUnique({
        where: { subscriptionId_period: { subscriptionId: sub.id, period } },
      });
      if (existing) continue;

      const invoice = await prisma.pppoeInvoice.create({
        data: {
          userId: sub.userId,
          subscriptionId: sub.id,
          period,
          amount: sub.profile.price,
          status: 'PENDING',
          dueDate: sub.dueDate,
        },
      });

      created++;
      const periodeLabel = period.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      wahaService
        .sendToUser(
          sub.userId,
          `Halo! Tagihan PPPoE ${sub.username} periode ${periodeLabel}:\nRp${Number(invoice.amount).toLocaleString('id-ID')} — jatuh tempo ${sub.dueDate.toLocaleDateString('id-ID')}.\nBayar via aplikasi (QRIS) atau hubungi admin.`
        )
        .catch(() => {});
    }

    return { checked: subs.length, created };
  },

  /**
   * Pengingat WA untuk tagihan PENDING yang mendekati/lewat jatuh tempo.
   * Dibatasi `invoiceMaxReminders` kali per tagihan (0 = tanpa batas), dan tidak dikirim
   * untuk langganan yang sudah dihentikan — supaya pelanggan tidak dibanjiri tagihan lama.
   */
  async remindUnpaid() {
    const now = new Date();
    const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const max = await settingsService.getNumber('invoiceMaxReminders');

    const pending = await prisma.pppoeInvoice.findMany({
      where: {
        status: 'PENDING',
        dueDate: { lte: soon },
        subscription: { status: { not: 'TERMINATED' } },
        ...(max > 0 ? { remindCount: { lt: max } } : {}),
      },
      include: {
        subscription: { select: { username: true } },
      },
      take: 100,
    });

    let reminded = 0;
    for (const inv of pending) {
      const overdue = inv.dueDate < now;
      const periodeLabel = inv.period.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      let sent = false;
      try {
        sent = await wahaService.sendToUser(
          inv.userId,
          overdue
            ? `⚠️ Tagihan PPPoE ${inv.subscription.username} periode ${periodeLabel} (Rp${Number(inv.amount).toLocaleString('id-ID')}) telah lewat jatuh tempo. Segera bayar agar layanan tidak ditangguhkan.`
            : `Pengingat 💡 Tagihan PPPoE ${inv.subscription.username} periode ${periodeLabel} (Rp${Number(inv.amount).toLocaleString('id-ID')}) jatuh tempo ${inv.dueDate.toLocaleDateString('id-ID')}. Bayar via aplikasi ya.`
        );
      } catch {
        sent = false;
      }
      if (!sent) continue;
      reminded++;
      await prisma.pppoeInvoice.update({
        where: { id: inv.id },
        data: { remindCount: { increment: 1 }, lastRemindedAt: now },
      });
    }

    return { reminded, skipped: pending.length - reminded };
  },

  /** R3: ringkasan tagihan lewat tempo (untuk dialog konfirmasi reminder massal) */
  async overdueSummary() {
    const now = new Date();
    const overdue = await prisma.pppoeInvoice.findMany({
      where: {
        status: 'PENDING',
        dueDate: { lt: now },
        subscription: { status: { not: 'TERMINATED' } },
      },
      include: { user: { select: { id: true, username: true, phone: true } } },
    });
    const byUser = new Map<string, { username: string; hasPhone: boolean; count: number; amount: number }>();
    for (const inv of overdue) {
      const e = byUser.get(inv.userId) ?? { username: inv.user.username, hasPhone: !!inv.user.phone, count: 0, amount: 0 };
      e.count += 1;
      e.amount += Number(inv.amount);
      e.hasPhone = e.hasPhone || !!inv.user.phone;
      byUser.set(inv.userId, e);
    }
    return {
      overdueInvoices: overdue.length,
      recipients: Array.from(byUser.values()).filter((u) => u.hasPhone).length,
      totalAmount: overdue.reduce((s, i) => s + Number(i.amount), 0),
      withoutPhone: Array.from(byUser.values()).filter((u) => !u.hasPhone).length,
    };
  },

  /** R3: kirim WA pengingat ke semua pelanggan dgn tagihan lewat tempo (dedup per user) */
  async remindOverdueNow(): Promise<{ sent: number; failed: number }> {
    const now = new Date();
    const overdue = await prisma.pppoeInvoice.findMany({
      where: {
        status: 'PENDING',
        dueDate: { lt: now },
        subscription: { status: { not: 'TERMINATED' } },
      },
      include: {
        subscription: { select: { username: true } },
        user: { select: { id: true, username: true, fullName: true, phone: true } },
      },
    });

    // kelompokkan per user: satu pesan berisi semua tagihan tertunggaknya
    const byUser = new Map<string, { user: typeof overdue[0]['user']; invoices: typeof overdue }>();
    for (const inv of overdue) {
      const e = byUser.get(inv.userId) ?? { user: inv.user, invoices: [] };
      e.invoices.push(inv);
      byUser.set(inv.userId, e);
    }

    let sent = 0;
    let failed = 0;
    for (const { user, invoices } of byUser.values()) {
      if (!user.phone) {
        failed++;
        continue;
      }
      const total = invoices.reduce((s, i) => s + Number(i.amount), 0);
      const list = invoices
        .map((i) => {
          const p = i.period.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
          return `• ${p}: Rp${Number(i.amount).toLocaleString('id-ID')} (${i.subscription.username})`;
        })
        .join('\n');
      const daysOver = Math.max(...invoices.map((i) => Math.floor((now.getTime() - i.dueDate.getTime()) / 86_400_000)));
      try {
        await wahaService.sendToPhone(
          user.phone,
          `Halo ${user.fullName || user.username}! ⚠️

Ada ${invoices.length} tagihan PPPoE yang telah lewat jatuh tempo (${daysOver} hari):
${list}

Total: Rp${total.toLocaleString('id-ID')}

Segera bayar agar layanan tidak ditangguhkan. Butuh bantuan? Balas pesan ini. 🙏`
        );
        sent++;
      } catch {
        failed++;
      }
      await new Promise((r) => setTimeout(r, 400)); // jeda antar kirim
    }
    return { sent, failed };
  },

  async listMine(userId: string) {
    return prisma.pppoeInvoice.findMany({
      where: { userId },
      orderBy: { dueDate: 'asc' },
      include: {
        subscription: { select: { username: true } },
        transactions: { select: { id: true, status: true, paymentMethod: true, referenceId: true } },
      },
    });
  },

  async listAll(status?: string) {
    return prisma.pppoeInvoice.findMany({
      where: status ? { status: status as any } : undefined,
      orderBy: { dueDate: 'asc' },
      include: {
        user: { select: { username: true, fullName: true, phone: true } },
        subscription: { select: { username: true } },
      },
      take: 200,
    });
  },

  async getOwn(userId: string, invoiceId: string) {
    const inv = await prisma.pppoeInvoice.findUnique({
      where: { id: invoiceId },
      include: { subscription: { select: { username: true } } },
    });
    if (!inv) throw new AppError('Tagihan tidak ditemukan', 404);
    if (inv.userId !== userId) throw new AppError('Akses ditolak', 403);
    return inv;
  },

  /** Bayar tagihan via QRIS: buat transaksi INVOICE + antre cek pembayaran */
  async payWithQris(userId: string, invoiceId: string) {
    const inv = await this.getOwn(userId, invoiceId);
    if (inv.status !== 'PENDING') throw new AppError('Tagihan sudah diproses', 400);

    const uniqueCode = await generateUniqueCode(Number(inv.amount));
    const finalAmount = Number(inv.amount) + uniqueCode;
    const referenceId = generateReferenceId('INV');
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const expiresAt = new Date(Date.now() + activeMinutes * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId,
        type: 'INVOICE',
        paymentMethod: 'QRIS',
        baseAmount: inv.amount,
        uniqueCode,
        finalAmount,
        invoiceId: inv.id,
        status: 'PENDING',
        expiresAt,
      },
    });

    const { gopayService } = await import('./gopay.service');
    const qris = await gopayService.createQris(finalAmount);
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { qrisCode: qris.qris_code, qrisId: qris.qris_id },
    });

    await addCheckJob({ transactionId: trx.id, amount: finalAmount, invoiceId: inv.id }, { jobId: trx.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });

    return {
      transactionId: trx.id,
      referenceId,
      finalAmount,
      uniqueCode,
      qrisCode: qris.qris_code,
      expiresAt,
      invoiceId: inv.id,
    };
  },

  /** Bayar tagihan via tunai: transaksi CASH, admin konfirmasi lewat Konfirmasi Tunai */
  async payWithCash(userId: string, invoiceId: string, note?: string) {
    const inv = await this.getOwn(userId, invoiceId);
    if (inv.status !== 'PENDING') throw new AppError('Tagihan sudah diproses', 400);

    const cashDays = await settingsService.getNumber('cashExpiresDays');
    const trx = await prisma.transaction.create({
      data: {
        referenceId: generateReferenceId('INVC'),
        userId,
        type: 'INVOICE',
        paymentMethod: 'CASH',
        baseAmount: inv.amount,
        uniqueCode: 0,
        finalAmount: inv.amount,
        invoiceId: inv.id,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + cashDays * 24 * 60 * 60 * 1000),
        cashNote: note,
      },
    });

    return {
      transactionId: trx.id,
      referenceId: trx.referenceId,
      amount: Number(inv.amount),
      message: 'Silakan upload bukti setor tunai, lalu admin akan mengonfirmasi.',
    };
  },

  /** Tandai invoice lunas + perpanjang langganan (dipakai settle QRIS & konfirmasi tunai) */
  async markPaidInTx(
    tx: any,
    invoiceId: string,
    opts?: { late?: boolean; gopayTrxId?: string }
  ) {
    const invoice = await tx.pppoeInvoice.findUnique({
      where: { id: invoiceId },
      include: { subscription: true },
    });
    if (!invoice) throw new AppError('Invoice tidak ditemukan', 404);
    if (invoice.status !== 'PENDING') return null;

    // Terlambat = dibayar setelah lewat jatuh tempo tagihan
    const late = opts?.late ?? invoice.dueDate < new Date();
    const sub = invoice.subscription;
    await userManagerService.enableUser(sub.username);

    const now = new Date();
    const baseDate = sub.dueDate > now ? sub.dueDate : now;
    const newDueDate = new Date(baseDate);
    newDueDate.setDate(newDueDate.getDate() + 30);

    await tx.pppoeSubscription.update({
      where: { id: sub.id },
      data: { status: 'ACTIVE', dueDate: newDueDate, suspendedAt: null },
    });
    await tx.pppoeInvoice.update({
      where: { id: invoice.id },
      data: { status: late ? 'PAID_LATE' : 'PAID', paidAt: new Date() },
    });

    const periodeLabel = invoice.period.toLocaleDateString('id-ID', {
      month: 'long',
      year: 'numeric',
    });
    await tx.notification.create({
      data: {
        userId: invoice.userId,
        type: 'TOPUP_SUCCESS',
        title: 'Tagihan Lunas',
        message: `Tagihan PPPoE ${sub.username} periode ${periodeLabel} telah lunas. Langganan aktif hingga ${newDueDate.toLocaleDateString('id-ID')}.`,
        data: { invoiceId: invoice.id },
      },
    });

    return {
      wa: {
        userId: invoice.userId,
        text: `Halo! Tagihan PPPoE ${sub.username} (periode ${periodeLabel}) telah LUNAS ✅\nLangganan aktif hingga ${newDueDate.toLocaleDateString('id-ID')}.\n\nTerima kasih!`,
      },
    };
  },
};
