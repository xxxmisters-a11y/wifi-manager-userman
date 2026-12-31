import { Request, Response } from 'express';
import { notificationService } from '../services/notification.service';

export const notificationController = {
  async list(req: Request, res: Response) {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = Math.min(parseInt(req.query.pageSize as string) || 20, 100);
    const unreadOnly = req.query.unread === 'true';
    const result = await notificationService.list(req.user!.id, page, pageSize, unreadOnly);
    res.json({ success: true, data: result });
  },

  async unreadTotal(req: Request, res: Response) {
    const data = await notificationService.unreadTotal(req.user!.id);
    res.json({ success: true, data });
  },

  async markRead(req: Request, res: Response) {
    const notif = await notificationService.markRead(req.user!.id, req.params.id);
    res.json({ success: true, data: notif });
  },

  async markAllRead(req: Request, res: Response) {
    const result = await notificationService.markAllRead(req.user!.id);
    res.json({ success: true, data: result });
  },
};