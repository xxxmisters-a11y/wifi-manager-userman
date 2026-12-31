import { Request, Response } from 'express';
import { z } from 'zod';
import { chatService } from '../services/chat.service';

const startSchema = z.object({
  partnerId: z.string().min(1),
});

const sendSchema = z.object({
  body: z.string().min(1).max(2000),
});

const modeSchema = z.object({
  mode: z.enum(['ADMIN', 'AI']),
});

export const chatController = {
  async partners(req: Request, res: Response) {
    const data = await chatService.listPartners(req.user!.id, req.user!.role);
    res.json({ success: true, data });
  },

  async start(req: Request, res: Response) {
    const { partnerId } = startSchema.parse(req.body);
    const data = await chatService.getOrCreate(req.user!.id, req.user!.role, partnerId);
    res.status(201).json({ success: true, data });
  },

  async conversations(req: Request, res: Response) {
    const data = await chatService.listConversations(req.user!.id);
    res.json({ success: true, data });
  },

  async messages(req: Request, res: Response) {
    const data = await chatService.getMessages(req.params.id, req.user!.id);
    res.json({ success: true, data });
  },

  async send(req: Request, res: Response) {
    const { body } = sendSchema.parse(req.body);
    const data = await chatService.sendMessage(req.params.id, req.user!.id, body);
    res.status(201).json({ success: true, data });
  },

  async unread(req: Request, res: Response) {
    const data = await chatService.unreadCount(req.user!.id);
    res.json({ success: true, data });
  },

  async setMode(req: Request, res: Response) {
    const { mode } = modeSchema.parse(req.body);
    const data = await chatService.setMode(req.params.id, req.user!.id, mode);
    res.json({ success: true, data });
  },
};
