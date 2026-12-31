import { Request, Response } from 'express';
import { z } from 'zod';
import { transactionService } from '../services/transaction.service';
import { wahaService } from '../services/waha.service';
import { audit } from '../services/audit.service';
import { prisma } from '../config/database';

const rejectSchema = z.object({
  reason: z.string().min(3, 'Alasan penolakan minimal 3 karakter'),
});

const confirmSchema = z.object({
  note: z.string().optional(),
});

export const adminTransactionController = {
  // GET /api/v1/admin/transactions
  async listAllTransactions(req: Request, res: Response) {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 100);
    const result = await transactionService.listAllTransactions(page, pageSize);
    res.json({ success: true, data: result });
  },

  // GET /api/v1/admin/transactions/pending-cash
  async listPendingCash(_req: Request, res: Response) {
    const transactions = await prisma.transaction.findMany({
      where: {
        paymentMethod: 'CASH',
        status: 'PENDING',
      },
      orderBy: { createdAt: 'asc' },
      include: {
        user: { select: { id: true, username: true, fullName: true, role: true } },
        pppoeSub: { select: { username: true } },
      },
    });
    res.json({ success: true, data: transactions });
  },

  // POST /api/v1/admin/transactions/:id/confirm-cash
  async confirmCash(req: Request, res: Response) {
    const { note } = confirmSchema.parse(req.body);
    const result = await transactionService.confirmCash(
      req.params.id,
      req.user!.id,
      note
    );
    const anyResult = result as any;
    if (anyResult?.wa) {
      wahaService.sendToUser(anyResult.wa.userId, anyResult.wa.text).catch(() => {});
    }
    await audit(req, {
      action: 'cash.confirm',
      entity: 'transaction',
      entityId: req.params.id,
      meta: { note: note ?? null },
    });

    res.json({ success: true });
  },

  // POST /api/v1/admin/transactions/:id/reject-cash
  async rejectCash(req: Request, res: Response) {
    const { reason } = rejectSchema.parse(req.body);
    const result = await transactionService.rejectCash(
      req.params.id,
      req.user!.id,
      reason
    );
    await audit(req, {
      action: 'cash.reject',
      entity: 'transaction',
      entityId: req.params.id,
      meta: { reason },
    });
    res.json(result);
  },
};