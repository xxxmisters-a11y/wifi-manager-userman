import { Router } from 'express';
import { adminSettingsController, uploadLogo, uploadVoucherBg } from '../../controllers/admin.settings.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminSettingsRouter = Router();

adminSettingsRouter.use(authMiddleware, requireRole(['ADMIN']));

adminSettingsRouter.get('/', asyncHandler(adminSettingsController.get));
adminSettingsRouter.put('/', asyncHandler(adminSettingsController.update));
adminSettingsRouter.post('/logo', uploadLogo.single('file'), asyncHandler(adminSettingsController.uploadLogoImage));
adminSettingsRouter.delete('/logo', asyncHandler(adminSettingsController.removeLogo));
adminSettingsRouter.post('/test-wa', asyncHandler(adminSettingsController.testWa));
adminSettingsRouter.post('/voucher-bg', uploadVoucherBg.single('file'), asyncHandler(adminSettingsController.uploadVoucherBgImage));
adminSettingsRouter.delete('/voucher-bg', asyncHandler(adminSettingsController.removeVoucherBg));
