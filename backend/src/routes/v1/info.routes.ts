import { Router } from 'express';
import { infoController } from '../../controllers/info.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const infoRouter = Router();

infoRouter.use(authMiddleware);

infoRouter.get('/', asyncHandler(infoController.list));
