import { Request, Response } from 'express';
import { z } from 'zod';
import { pppoeService } from '../services/pppoe.service';
import { transactionService } from '../services/transaction.service';
import { audit } from '../services/audit.service';
import ExcelJS from 'exceljs';

const profileSchema = z.object({
  name: z.string().min(1).max(80),
  umProfileName: z.string().min(1).max(80),
  price: z.number().int().min(0),
  rateLimit: z.string().min(1).max(30),
  validityDays: z.number().int().min(1).max(365),
});

const subscriptionSchema = z.object({
  userId: z.string().min(1),
  profileId: z.string().min(1),
  username: z.string().min(3).max(64),
  password: z.string().min(6).max(64),
});

const subscriptionWithPaymentSchema = subscriptionSchema.extend({
  paymentMethod: z.enum(['QRIS', 'CASH']),
  note: z.string().optional(),
});

export const pppoeController = {
  // ===== Profil =====
  async listProfiles(req: Request, res: Response) {
    const activeOnly = req.query.all !== 'true';
    const profiles = await pppoeService.listProfiles(activeOnly);
    res.json({ success: true, data: profiles });
  },

  async createProfile(req: Request, res: Response) {
    const data = profileSchema.parse(req.body);
    const profile = await pppoeService.createProfile(data);
    await audit(req, {
      action: 'pppoe_profile.create',
      entity: 'pppoe_profile',
      entityId: profile.id,
      meta: { name: profile.name, umProfileName: profile.umProfileName, price: profile.price },
    });
    res.status(201).json({ success: true, data: profile });
  },

  async updateProfile(req: Request, res: Response) {
    const data = profileSchema.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const profile = await pppoeService.updateProfile(req.params.id, data);
    await audit(req, {
      action: 'pppoe_profile.update',
      entity: 'pppoe_profile',
      entityId: req.params.id,
      meta: { changes: data },
    });
    res.json({ success: true, data: profile });
  },

  // ===== Langganan (Admin) =====
  async createSubscription(req: Request, res: Response) {
    const data = subscriptionSchema.parse(req.body);
    const sub = await pppoeService.createSubscription(data);
    res.status(201).json({ success: true, data: sub });
  },

  async createSubscriptionWithPayment(req: Request, res: Response) {
    const data = subscriptionWithPaymentSchema.parse(req.body);

    // 1. Buat langganan (user di UM)
    const sub = await pppoeService.createSubscription({
      userId: data.userId,
      profileId: data.profileId,
      username: data.username,
      password: data.password,
    });

    // 2. Buat transaksi pembayaran
    const trx = await transactionService.createPppoeNew(
      data.userId,
      sub.id,
      data.paymentMethod,
      req.user!.id,
      data.note
    );

    await audit(req, {
      action: 'pppoe_subscription.create',
      entity: 'pppoe_subscription',
      entityId: sub.id,
      meta: { username: sub.username, paymentMethod: data.paymentMethod },
    });

    res.status(201).json({
      success: true,
      data: {
        subscription: sub,
        transaction: trx,
      },
    });
  },

  async listAllSubscriptions(req: Request, res: Response) {
    const status = req.query.status as string | undefined;
    const subs = await pppoeService.listSubscriptions({ status });
    res.json({ success: true, data: subs });
  },

  /** R5: export daftar langganan PPPoE ke Excel */
  async exportSubscriptions(req: Request, res: Response) {
    const status = req.query.status as string | undefined;
    const subs = await pppoeService.listSubscriptions({ status });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'WiFi Manager';
    const ws = wb.addWorksheet('Langganan PPPoE', { views: [{ state: 'frozen', ySplit: 3 }] });

    ws.mergeCells('A1:H1');
    ws.getCell('A1').value = `Daftar Langganan PPPoE${status ? ` (${status})` : ''}`;
    ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF1E293B' } };
    ws.mergeCells('A2:H2');
    ws.getCell('A2').value = `Dibuat ${new Date().toLocaleString('id-ID')} · ${subs.length} langganan`;
    ws.getCell('A2').font = { size: 10, color: { argb: 'FF64748B' } };

    const header = ['Akun PPPoE', 'Pelanggan', 'Email', 'Paket', 'Harga/Bulan', 'Status', 'Jatuh Tempo', 'Diaktifkan'];
    const headRow = ws.addRow(header);
    headRow.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    for (const sub of subs as any[]) {
      const row = ws.addRow([
        sub.username,
        sub.user?.fullName || sub.user?.username || '',
        sub.user?.email ?? '',
        sub.profile?.name ?? '',
        Number(sub.profile?.price ?? 0),
        sub.status,
        new Date(sub.dueDate).toLocaleDateString('id-ID'),
        new Date(sub.activatedAt ?? sub.createdAt).toLocaleDateString('id-ID'),
      ]);
      row.getCell(5).numFmt = '"Rp"#,##0';
    }

    const totalMonthly = (subs as any[])
      .filter((s) => s.status === 'ACTIVE')
      .reduce((sum, s) => sum + Number(s.profile?.price ?? 0), 0);
    const totalRow = ws.addRow(['TOTAL AKTIF', '', '', '', totalMonthly, '', '', '']);
    totalRow.getCell(1).font = { bold: true };
    totalRow.getCell(5).numFmt = '"Rp"#,##0';
    totalRow.getCell(5).font = { bold: true };

    ws.columns.forEach((col, i) => {
      let max = header[i].length;
      col.eachCell?.({ includeEmpty: false }, (cell) => {
        max = Math.max(max, String(cell.value ?? '').length);
      });
      col.width = Math.min(34, Math.max(12, max + 2));
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="langganan-pppoe-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await wb.xlsx.write(res);
  },

  async getSubscription(req: Request, res: Response) {
    const sub = await pppoeService.getSubscription(req.params.id, req.user!.id);
    res.json({ success: true, data: sub });
  },

  // ===== Langganan (Customer) =====
  async mySubscriptions(req: Request, res: Response) {
    const subs = await pppoeService.listSubscriptions({ userId: req.user!.id });
    res.json({ success: true, data: subs });
  },

  /** Hentikan langganan (manual): tagihan tertunda dibatalkan, akun router dinonaktifkan */
  async terminateSubscription(req: Request, res: Response) {
    const { reason } = z
      .object({ reason: z.string().trim().min(1, 'Alasan wajib diisi').max(191) })
      .parse({ reason: req.body?.reason ?? 'Dihentikan oleh admin' });
    const result = await pppoeService.terminateSubscription(req.params.id, reason);
    await audit(req, {
      action: 'pppoe_subscription.terminate',
      entity: 'pppoe_subscription',
      entityId: req.params.id,
      meta: { username: result.username, reason, cancelledInvoices: result.cancelledInvoices },
    });
    res.json({ success: true, data: result, message: `Langganan ${result.username} dihentikan` });
  },

  /** Hapus langganan permanen (user di router + record) */
  async deleteSubscription(req: Request, res: Response) {
    const result = await pppoeService.deleteSubscription(req.params.id);
    await audit(req, {
      action: 'pppoe_subscription.delete',
      entity: 'pppoe_subscription',
      entityId: req.params.id,
      meta: { username: result.username },
    });
    res.json({ success: true, data: result, message: `Langganan ${result.username} dihapus` });
  },

  /** Aktifkan ulang langganan yang ditangguhkan/dihentikan */
  async reactivateSubscription(req: Request, res: Response) {
    const result = await pppoeService.reactivateSubscription(req.params.id);
    await audit(req, {
      action: 'pppoe_subscription.reactivate',
      entity: 'pppoe_subscription',
      entityId: req.params.id,
      meta: { username: result.username, dueDate: result.dueDate },
    });
    res.json({ success: true, data: result, message: `Langganan ${result.username} aktif kembali` });
  },

  // ===== Cron (Admin trigger manual) =====
  /** Jalankan auto-terminate sekarang ( untuk uji / tanpa menunggu cron ) */
  async triggerAutoTerminate(_req: Request, res: Response) {
    const result = await pppoeService.autoTerminateOverdue();
    res.json({ success: true, data: result });
  },
  async triggerSuspend(_req: Request, res: Response) {
    const result = await pppoeService.suspendExpired();
    res.json({ success: true, data: result });
  },

  async triggerReminder(_req: Request, res: Response) {
    const result = await pppoeService.sendDueReminders();
    res.json({ success: true, data: result });
  },
};