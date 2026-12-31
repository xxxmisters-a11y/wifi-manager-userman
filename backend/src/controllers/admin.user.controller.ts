import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { hashPassword } from '../utils/password';
import { audit } from '../services/audit.service';
import ExcelJS from 'exceljs';

// Skema validasi untuk update
const updateUserSchema = z.object({
  role: z.enum(['ADMIN', 'RESELLER', 'CUSTOMER']).optional(),
  isActive: z.boolean().optional(),
  fullName: z.string().optional(),
  phone: z.string().optional(),
});

const createUserSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/, 'Hanya huruf, angka, underscore'),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().min(8).max(20).optional(),
  role: z.enum(['ADMIN', 'RESELLER', 'CUSTOMER']).default('CUSTOMER'),
  initialBalance: z.number().int().min(0).max(100_000_000).default(0),
});

const resetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

const adjustBalanceSchema = z.object({
  amount: z.number().int().refine((v) => v !== 0, 'Jumlah tidak boleh 0'),
  note: z.string().min(3).max(200),
});

export const adminUserController = {
  async listUsers(_req: Request, res: Response) {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, username: true, email: true, fullName: true,
        phone: true, avatarUrl: true, role: true, balance: true, isActive: true, createdAt: true,
      },
    });
    res.json({ success: true, data: users });
  },

  /** R5: export daftar pelanggan ke Excel (.xlsx) */
  async exportUsers(req: Request, res: Response) {
    const role = z.enum(['ADMIN', 'RESELLER', 'CUSTOMER']).optional().parse(req.query.role || undefined);

    const users = await prisma.user.findMany({
      where: role ? { role } : {},
      orderBy: [{ role: 'asc' }, { username: 'asc' }],
      select: {
        username: true, fullName: true, email: true, phone: true,
        role: true, balance: true, isActive: true, createdAt: true,
      },
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'WiFi Manager';
    const ws = wb.addWorksheet('Pelanggan', { views: [{ state: 'frozen', ySplit: 3 }] });

    ws.mergeCells('A1:H1');
    ws.getCell('A1').value = `Daftar Pengguna${role ? ` (${role})` : ''}`;
    ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF1E293B' } };
    ws.mergeCells('A2:H2');
    ws.getCell('A2').value = `Dibuat ${new Date().toLocaleString('id-ID')} · ${users.length} pengguna`;
    ws.getCell('A2').font = { size: 10, color: { argb: 'FF64748B' } };

    const header = ['Username', 'Nama Lengkap', 'Email', 'No. HP', 'Role', 'Saldo', 'Status', 'Terdaftar'];
    const headRow = ws.addRow(header);
    headRow.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    for (const u of users) {
      const row = ws.addRow([
        u.username,
        u.fullName ?? '',
        u.email,
        u.phone ?? '',
        u.role,
        Number(u.balance),
        u.isActive ? 'Aktif' : 'Nonaktif',
        u.createdAt.toLocaleDateString('id-ID'),
      ]);
      row.getCell(6).numFmt = '"Rp"#,##0';
    }

    ws.columns.forEach((col, i) => {
      let max = header[i].length;
      col.eachCell?.({ includeEmpty: false }, (cell) => {
        max = Math.max(max, String(cell.value ?? '').length);
      });
      col.width = Math.min(34, Math.max(12, max + 2));
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="pelanggan-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await wb.xlsx.write(res);
  },

  // TAMBAHKAN METHOD INI
  async updateUser(req: Request, res: Response) {
    const data = updateUserSchema.parse(req.body);
    const userId = req.params.id;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User tidak ditemukan', 404);
    
    // Cegah admin menonaktifkan dirinya sendiri
    if (user.id === req.user!.id && data.isActive === false) {
      throw new AppError('Anda tidak dapat menonaktifkan akun Anda sendiri', 400);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.role && { role: data.role }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.fullName !== undefined && { fullName: data.fullName }),
        ...(data.phone !== undefined && { phone: data.phone }),
      },
      select: { id: true, username: true, role: true, isActive: true },
    });

    await audit(req, {
      action: 'user.update',
      entity: 'user',
      entityId: userId,
      meta: { changes: data, targetUsername: user.username },
    });

    res.json({ success: true, data: updated });
  },

  async createUser(req: Request, res: Response) {
    const data = createUserSchema.parse(req.body);

    const exists = await prisma.user.findFirst({
      where: { OR: [{ username: data.username }, { email: data.email }] },
    });
    if (exists) throw new AppError('Username atau email sudah digunakan', 409);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: data.username,
          email: data.email,
          passwordHash: await hashPassword(data.password),
          fullName: data.fullName,
          phone: data.phone,
          role: data.role,
          balance: data.initialBalance,
        },
        select: {
          id: true, username: true, email: true, fullName: true,
          phone: true, role: true, balance: true, isActive: true, createdAt: true,
        },
      });

      if (data.initialBalance > 0) {
        await tx.balanceMutation.create({
          data: {
            userId: created.id,
            amount: data.initialBalance,
            balanceBefore: 0,
            balanceAfter: data.initialBalance,
            type: 'ADMIN_ADJUST',
            referenceId: `ADJ-${created.id.slice(-6).toUpperCase()}`,
            description: `Saldo awal oleh admin (${req.user!.id})`,
          },
        });
      }
      return created;
    });

    await audit(req, {
      action: 'user.create',
      entity: 'user',
      entityId: user.id,
      meta: { username: data.username, role: data.role, initialBalance: data.initialBalance },
    });

    res.status(201).json({ success: true, data: user });
  },

  async resetPassword(req: Request, res: Response) {
    const { password } = resetPasswordSchema.parse(req.body);
    const userId = req.params.id;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User tidak ditemukan', 404);

    // Ganti password + cabut semua sesi (refresh token) user tersebut
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await hashPassword(password) },
      }),
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await audit(req, {
      action: 'user.reset_password',
      entity: 'user',
      entityId: userId,
      meta: { username: user.username },
    });

    res.json({ success: true, message: `Password ${user.username} berhasil direset` });
  },

  async adjustBalance(req: Request, res: Response) {
    const { amount, note } = adjustBalanceSchema.parse(req.body);
    const userId = req.params.id;

    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; username: string; balance: unknown }>>`
        SELECT id, username, balance FROM User WHERE id = ${userId} FOR UPDATE
      `;
      const user = rows[0];
      if (!user) throw new AppError('User tidak ditemukan', 404);

      const before = Number(user.balance);
      const after = before + amount;
      if (after < 0) {
        throw new AppError(
          `Saldo tidak cukup untuk penyesuaian (saldo saat ini ${before})`,
          400
        );
      }

      await tx.user.update({ where: { id: userId }, data: { balance: after } });
      await tx.balanceMutation.create({
        data: {
          userId,
          amount,
          balanceBefore: before,
          balanceAfter: after,
          type: 'ADMIN_ADJUST',
          referenceId: `ADJ-${userId.slice(-6).toUpperCase()}`,
          description: `${note} (oleh admin ${req.user!.id})`,
        },
      });

      return { username: user.username, balanceBefore: before, balanceAfter: after };
    }, { isolationLevel: 'Serializable' });

    await audit(req, {
      action: 'user.adjust_balance',
      entity: 'user',
      entityId: userId,
      meta: {
        username: result.username,
        amount,
        balanceBefore: result.balanceBefore,
        balanceAfter: result.balanceAfter,
        note,
      },
    });

    res.json({ success: true, data: result, message: 'Saldo berhasil disesuaikan' });
  },
};