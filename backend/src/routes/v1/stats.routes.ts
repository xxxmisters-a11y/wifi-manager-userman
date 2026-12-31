import { Router } from 'express';
import { statsController } from '../../controllers/stats.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const statsRouter = Router();

statsRouter.use(authMiddleware);

statsRouter.get('/me', asyncHandler(statsController.me));
