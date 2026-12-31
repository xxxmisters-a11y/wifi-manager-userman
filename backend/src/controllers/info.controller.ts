import { Request, Response } from 'express';
import { infoService } from '../services/info.service';

/** Info aktif untuk dashboard user (disaring sesuai role) */
export const infoController = {
  async list(req: Request, res: Response) {
    const infos = await infoService.listForRole(req.user!.role);
    res.json({ success: true, data: infos });
  },
};
