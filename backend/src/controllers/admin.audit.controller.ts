import { Request, Response } from 'express';
import { z } from 'zod';
import { auditService } from '../services/audit.service';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  action: z.string().max(80).optional(),
  entity: z.string().max(40).optional(),
  userId: z.string().max(40).optional(),
});

export const adminAuditController = {
  async list(req: Request, res: Response) {
    const q = querySchema.parse(req.query);
    const data = await auditService.list(q);
    res.json({ success: true, data });
  },

  async actions(_req: Request, res: Response) {
    const data = await auditService.actions();
    res.json({ success: true, data });
  },
};
