import { Router } from 'express';
import { adminUserController } from '../../controllers/admin.user.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminUserRouter = Router();

adminUserRouter.use(authMiddleware, requireRole(['ADMIN']));

adminUserRouter.get('/', asyncHandler(adminUserController.listUsers));
// R5: export Excel daftar pengguna
adminUserRouter.get('/export', asyncHandler(adminUserController.exportUsers));
// TAMBAHKAN ROUTE INI
adminUserRouter.patch('/:id', asyncHandler(adminUserController.updateUser));

// Buat user baru (customer/reseller/admin)
adminUserRouter.post('/', asyncHandler(adminUserController.createUser));

// Reset password user (semua sesinya dicabut)
adminUserRouter.post('/:id/reset-password', asyncHandler(adminUserController.resetPassword));

// Penyesuaian saldo manual oleh admin (mencatat mutasi)
adminUserRouter.post('/:id/adjust-balance', asyncHandler(adminUserController.adjustBalance));