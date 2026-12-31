import { Router } from 'express';
import { adminReportsController } from '../../controllers/admin.reports.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminReportsRouter = Router();

adminReportsRouter.use(authMiddleware, requireRole(['ADMIN']));

adminReportsRouter.get('/revenue', asyncHandler(adminReportsController.revenue));
adminReportsRouter.get('/transactions', asyncHandler(adminReportsController.transactions));
