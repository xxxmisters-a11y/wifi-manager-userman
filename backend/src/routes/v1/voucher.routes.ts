import { Router } from 'express';
import { voucherController } from '../../controllers/voucher.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const voucherRouter = Router();

voucherRouter.use(authMiddleware);

// Katalog (semua role)
voucherRouter.get('/my', asyncHandler(voucherController.myVouchers));
voucherRouter.get('/my-usage', asyncHandler(voucherController.myUsage));
voucherRouter.get('/catalog', asyncHandler(voucherController.catalog));

// Admin only
const adminOnly = requireRole(['ADMIN']);
voucherRouter.get('/profiles', adminOnly, asyncHandler(voucherController.listProfiles));
voucherRouter.get('/profiles/:id', adminOnly, asyncHandler(voucherController.getProfile));
voucherRouter.post('/profiles', adminOnly, asyncHandler(voucherController.createProfile));
voucherRouter.put('/profiles/:id', adminOnly, asyncHandler(voucherController.updateProfile));

voucherRouter.post('/batches', adminOnly, asyncHandler(voucherController.generateBatch));
voucherRouter.get('/batches', adminOnly, asyncHandler(voucherController.listBatches));
// Cari voucher lintas batch — HARUS sebelum /vouchers/:id agar tidak tertelan
voucherRouter.get('/search', adminOnly, asyncHandler(voucherController.search));
// R6: cetak ulang voucher satuan
voucherRouter.get('/by-code/:code', adminOnly, asyncHandler(voucherController.byCode));
voucherRouter.get('/batches/:batchId/vouchers', adminOnly, asyncHandler(voucherController.listVouchers));
voucherRouter.post('/batches/:batchId/mark-offline', adminOnly, asyncHandler(voucherController.markBatchOffline));
voucherRouter.delete('/vouchers/:id', adminOnly, asyncHandler(voucherController.deleteVoucher));

// Voucher yang sedang dipakai online
voucherRouter.get('/active-usage', adminOnly, asyncHandler(voucherController.activeUsage));

// Sinkronisasi status voucher terpakai (cron juga menjalankannya)
voucherRouter.post('/sync-usage', adminOnly, asyncHandler(voucherController.syncUsage));