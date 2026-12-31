import { Request, Response } from 'express';
import { z } from 'zod';
import { infoService } from '../services/info.service';
import { audit } from '../services/audit.service';

const infoSchema = z.object({
  title: z.string().min(3).max(120),
  body: z.string().min(3).max(5000),
  audience: z.enum(['ALL', 'CUSTOMER', 'RESELLER']).default('ALL'),
  isActive: z.boolean().default(true),
});

const updateInfoSchema = infoSchema.partial();

export const adminInfoController = {
  async list(_req: Request, res: Response) {
    const infos = await infoService.listAll();
    res.json({ success: true, data: infos });
  },

  async create(req: Request, res: Response) {
    const data = infoSchema.parse(req.body);
    const info = await infoService.create(data, req.user!.id);
    await audit(req, {
      action: 'info.create',
      entity: 'info',
      entityId: info.id,
      meta: { title: info.title, audience: info.audience },
    });
    res.status(201).json({ success: true, data: info });
  },

  async update(req: Request, res: Response) {
    const data = updateInfoSchema.parse(req.body);
    const info = await infoService.update(req.params.id, data);
    await audit(req, {
      action: 'info.update',
      entity: 'info',
      entityId: req.params.id,
      meta: { changes: data },
    });
    res.json({ success: true, data: info });
  },

  async remove(req: Request, res: Response) {
    await infoService.remove(req.params.id);
    await audit(req, { action: 'info.delete', entity: 'info', entityId: req.params.id });
    res.json({ success: true, message: 'Info dihapus' });
  },
};
