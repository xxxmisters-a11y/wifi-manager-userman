import { Request, Response } from 'express';
import { statsService } from '../services/stats.service';

/** Statistik milik user sendiri untuk dashboard customer/reseller */
export const statsController = {
  async me(req: Request, res: Response) {
    const data = await statsService.getMyStats(req.user!.id, req.user!.role);
    res.json({ success: true, data });
  },

  /** Leaderboard reseller (komisi & penjualan) */
  async leaderboard(_req: Request, res: Response) {
    const data = await statsService.getResellerLeaderboard();
    res.json({ success: true, data });
  },
};
