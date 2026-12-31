import { Router } from 'express';
import { adminAuditController } from '../../controllers/admin.audit.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminAuditRouter = Router();

adminAuditRouter.use(authMiddleware, requireRole(['ADMIN']));

adminAuditRouter.get('/', asyncHandler(adminAuditController.list));
adminAuditRouter.get('/actions', asyncHandler(adminAuditController.actions));
