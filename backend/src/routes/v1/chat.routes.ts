import { Router, Request, Response, NextFunction } from 'express';
import { chatController } from '../../controllers/chat.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/asyncHandler';
import { settingsService } from '../../services/settings.service';
import { AppError } from '../../utils/AppError';

export const chatRouter = Router();

chatRouter.use(authMiddleware);

// Fitur chat bisa dimatikan total oleh admin dari Pengaturan
chatRouter.use(asyncHandler(async (_req: Request, _res: Response, next: NextFunction) => {
  const enabled = await settingsService.getAll().then((s) => s.chatEnabled);
  if (!enabled) {
    throw new AppError('Fitur chat sedang dinonaktifkan oleh admin', 403);
  }
  next();
}));

chatRouter.get('/partners', asyncHandler(chatController.partners));
chatRouter.post('/conversations', asyncHandler(chatController.start));
chatRouter.get('/conversations', asyncHandler(chatController.conversations));
chatRouter.get('/conversations/:id/messages', asyncHandler(chatController.messages));
chatRouter.post('/conversations/:id/messages', asyncHandler(chatController.send));
chatRouter.post('/conversations/:id/mode', asyncHandler(chatController.setMode));
chatRouter.get('/unread-count', asyncHandler(chatController.unread));
