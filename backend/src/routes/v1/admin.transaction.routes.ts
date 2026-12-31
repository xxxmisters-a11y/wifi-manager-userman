import { Router } from 'express';
import { adminTransactionController } from '../../controllers/admin.transaction.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminTransactionRouter = Router();

adminTransactionRouter.use(authMiddleware, requireRole(['ADMIN']));

adminTransactionRouter.get(
  '/',
  asyncHandler(adminTransactionController.listAllTransactions)
);

// Daftar transaksi tunai yang menunggu konfirmasi
adminTransactionRouter.get(
  '/pending-cash',
  asyncHandler(adminTransactionController.listPendingCash)
);


// Konfirmasi pembayaran tunai (saldo ditambah / PPPoE diperpanjang)
adminTransactionRouter.post(
  '/:id/confirm-cash',
  asyncHandler(adminTransactionController.confirmCash)
);

// Tolak pembayaran tunai (wajib alasan)
adminTransactionRouter.post(
  '/:id/reject-cash',
  asyncHandler(adminTransactionController.rejectCash)
);