import { Request, Response } from 'express';
import { z } from 'zod';
import path from 'path';
import fs from 'fs';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { transactionService } from '../services/transaction.service';

const buyVoucherSchema = z.object({
  profileId: z.string().min(1),
  paymentMethod: z.enum(['QRIS', 'SALDO']),
});

const topupSchema = z.object({
  amount: z.number().int().min(10000),
  paymentMethod: z.enum(['QRIS', 'CASH']),
  note: z.string().optional(),
});

const renewPppoeSchema = z.object({
  subscriptionId: z.string().min(1),
  paymentMethod: z.enum(['QRIS', 'CASH']),
  note: z.string().optional(),
});

export const transactionController = {
  async buyVoucher(req: Request, res: Response) {
    const data = buyVoucherSchema.parse(req.body);
    const result = await transactionService.buyVoucher(req.user!.id, data);
    res.status(201).json({ success: true, data: result });
  },

  async topup(req: Request, res: Response) {
    const data = topupSchema.parse(req.body);
    const result = await transactionService.topup(req.user!.id, data);
    res.status(201).json({ success: true, data: result });
  },

  async renewPppoe(req: Request, res: Response) {
    const data = renewPppoeSchema.parse(req.body);
    const result = await transactionService.renewPppoe(
      req.user!.id,
      data.subscriptionId,
      data.paymentMethod,
      data.note
    );
    res.status(201).json({ success: true, data: result });
  },

  async getTransaction(req: Request, res: Response) {
    const trx = await transactionService.getTransaction(req.user!.id, req.params.id);
    res.json({ success: true, data: trx });
  },

  async listTransactions(req: Request, res: Response) {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = Math.min(parseInt(req.query.pageSize as string) || 20, 100);
    const result = await transactionService.listUserTransactions(req.user!.id, page, pageSize);
    res.json({ success: true, data: result });
  },

  // ===== Upload Bukti =====
  async uploadProof(req: Request, res: Response) {
    const trx = await prisma.transaction.findUnique({
      where: { id: req.params.id },
    });
    if (!trx) throw new AppError('Transaksi tidak ditemukan', 404);
    if (trx.userId !== req.user!.id) throw new AppError('Akses ditolak', 403);
    if (trx.paymentMethod !== 'CASH') {
      throw new AppError('Bukti hanya untuk transaksi tunai', 400);
    }
    if (trx.status !== 'PENDING') {
      throw new AppError('Transaksi sudah diproses', 400);
    }
    if (!req.file) throw new AppError('File wajib diupload', 400);

    // Hapus file lama jika ada (replace)
    if (trx.proofPath) {
      const oldPath = path.join(env.UPLOAD_DIR, trx.proofPath);
      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    const relativePath = `pembayaran/${req.file.filename}`;
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { proofPath: relativePath },
    });

    res.json({ success: true, proofPath: relativePath });
  },

  // ===== Akses Bukti =====
      async getProof(req: Request, res: Response) {
    const trx = await prisma.transaction.findUnique({
      where: { id: req.params.id },
    });
    if (!trx || !trx.proofPath) throw new AppError('Bukti tidak ditemukan', 404);
    if (trx.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
      throw new AppError('Akses ditolak', 403);
    }

    const fullPath = path.join(env.UPLOAD_DIR, trx.proofPath);
    if (!fs.existsSync(fullPath)) throw new AppError('File fisik tidak ditemukan', 404);

    // Baca file sebagai buffer, lalu ubah ke Base64
    const fileBuffer = fs.readFileSync(fullPath);
    const base64Data = fileBuffer.toString('base64');
    
    // Tentukan MIME type berdasarkan ekstensi
    const ext = path.extname(fullPath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : ext === '.pdf' ? 'application/pdf' : 'image/jpeg';

    // Kirim sebagai JSON
    res.json({
      success: true,
      data: {
        base64: `data:${mimeType};base64,${base64Data}`,
        filename: path.basename(fullPath),
      }
    });
  },
    async listAllTransactions(req: Request, res: Response) {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 100);
    const result = await transactionService.listAllTransactions(page, pageSize);
    res.json({ success: true, data: result });
  },
};