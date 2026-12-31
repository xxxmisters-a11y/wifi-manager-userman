import { Router } from 'express';
import { transactionController } from '../../controllers/transaction.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { transactionLimiter } from '../../middlewares/rateLimit.middleware';
import { asyncHandler } from '../../utils/asyncHandler';
import { uploadProof, validateProofUpload } from '../../middlewares/upload.middleware';

export const transactionRouter = Router();

// Semua route di bawah ini memerlukan login
transactionRouter.use(authMiddleware);

// ===== Route Spesifik (Harus di Atas) =====
transactionRouter.post(
  '/voucher',
  transactionLimiter,
  asyncHandler(transactionController.buyVoucher)
);

transactionRouter.post(
  '/topup',
  transactionLimiter,
  asyncHandler(transactionController.topup)
);

transactionRouter.post(
  '/pppoe-renewal',
  transactionLimiter,
  asyncHandler(transactionController.renewPppoe)
);

transactionRouter.post(
  '/:id/proof',
  asyncHandler(validateProofUpload),
  uploadProof.single('file'),
  asyncHandler(transactionController.uploadProof)
);

transactionRouter.get(
  '/:id/proof',
  asyncHandler(transactionController.getProof)
);

// ===== Route Umum (Harus di Bawah) =====
transactionRouter.get('/', asyncHandler(transactionController.listTransactions));
transactionRouter.get('/:id', asyncHandler(transactionController.getTransaction));