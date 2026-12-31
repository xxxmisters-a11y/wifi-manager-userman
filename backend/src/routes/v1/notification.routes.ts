import { Router } from 'express';
import { notificationController } from '../../controllers/notification.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const notificationRouter = Router();

notificationRouter.use(authMiddleware);

notificationRouter.get('/', asyncHandler(notificationController.list));
notificationRouter.get('/unread-count', asyncHandler(notificationController.unreadTotal));
notificationRouter.patch('/:id/read', asyncHandler(notificationController.markRead));
notificationRouter.patch('/read-all', asyncHandler(notificationController.markAllRead));