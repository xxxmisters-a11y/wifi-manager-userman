import { Router } from 'express';
import { adminAiController } from '../../controllers/admin.ai.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/AppError';
import { settingsService } from '../../services/settings.service';

export const adminAiRouter = Router();

adminAiRouter.use(authMiddleware, requireRole(['ADMIN']));

// Gate: AI harus diaktifkan di Pengaturan
adminAiRouter.use(asyncHandler(async (req, _res, next) => {
  const enabled = await settingsService.getAll().then((s) => s.aiEnabled === true);
  if (!enabled) throw new AppError('Fitur AI belum diaktifkan di Pengaturan', 403);
  next();
}));

adminAiRouter.post('/copilot', asyncHandler(adminAiController.copilot));
adminAiRouter.post('/summary', asyncHandler(adminAiController.summary));
adminAiRouter.post('/smart-reply', asyncHandler(adminAiController.smartReply));
adminAiRouter.post('/draft-announcement', asyncHandler(adminAiController.draftAnnouncement));
adminAiRouter.post('/broadcast-wa', asyncHandler(adminAiController.broadcastWa));
adminAiRouter.get('/anomalies', asyncHandler(adminAiController.anomalies));
adminAiRouter.post('/user-insight', asyncHandler(adminAiController.userInsight));
adminAiRouter.get('/package-insights', asyncHandler(adminAiController.packageInsights));
adminAiRouter.get('/monthly-report', asyncHandler(adminAiController.monthlyReport));
adminAiRouter.post('/natural-query', asyncHandler(adminAiController.naturalQuery));
adminAiRouter.get('/churn', asyncHandler(adminAiController.churn));
adminAiRouter.post('/churn-remind', asyncHandler(adminAiController.churnRemind));
adminAiRouter.post('/sentiment', asyncHandler(adminAiController.sentiment));
adminAiRouter.post('/test', asyncHandler(adminAiController.test));
