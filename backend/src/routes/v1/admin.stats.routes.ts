import { Router } from 'express';
import { adminStatsController } from '../../controllers/admin.stats.controller';
import { statsController } from '../../controllers/stats.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const adminStatsRouter = Router();

adminStatsRouter.use(authMiddleware, requireRole(['ADMIN']));

adminStatsRouter.get('/dashboard', asyncHandler(adminStatsController.dashboard));
adminStatsRouter.get('/leaderboard', asyncHandler(statsController.leaderboard));
