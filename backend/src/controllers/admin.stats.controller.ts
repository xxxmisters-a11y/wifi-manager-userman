import { Request, Response } from 'express';
import { statsService } from '../services/stats.service';

export const adminStatsController = {
  async dashboard(_req: Request, res: Response) {
    const data = await statsService.getAdminDashboard();
    res.json({ success: true, data });
  },
};
