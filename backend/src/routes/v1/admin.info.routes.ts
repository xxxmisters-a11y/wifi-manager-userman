import { Router } from 'express';
import { adminInfoController } from '../../controllers/admin.info.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminInfoRouter = Router();

adminInfoRouter.use(authMiddleware, requireRole(['ADMIN']));

adminInfoRouter.get('/', asyncHandler(adminInfoController.list));
adminInfoRouter.post('/', asyncHandler(adminInfoController.create));
adminInfoRouter.patch('/:id', asyncHandler(adminInfoController.update));
adminInfoRouter.delete('/:id', asyncHandler(adminInfoController.remove));
