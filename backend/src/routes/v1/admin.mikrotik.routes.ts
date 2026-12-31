import { Router } from 'express';
import { adminMikrotikController } from '../../controllers/admin.mikrotik.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminMikrotikRouter = Router();

adminMikrotikRouter.use(authMiddleware, requireRole(['ADMIN']));

adminMikrotikRouter.get('/ping', asyncHandler(adminMikrotikController.ping));
adminMikrotikRouter.get('/profiles', asyncHandler(adminMikrotikController.listProfiles));
adminMikrotikRouter.post('/profiles', asyncHandler(adminMikrotikController.createProfile));

adminMikrotikRouter.post('/users', asyncHandler(adminMikrotikController.createUser));
adminMikrotikRouter.post('/users/:username/disable', asyncHandler(adminMikrotikController.disableUser));
adminMikrotikRouter.post('/users/:username/enable', asyncHandler(adminMikrotikController.enableUser));
adminMikrotikRouter.delete('/users/:username', asyncHandler(adminMikrotikController.removeUser));

adminMikrotikRouter.get('/sessions', asyncHandler(adminMikrotikController.listSessions));
