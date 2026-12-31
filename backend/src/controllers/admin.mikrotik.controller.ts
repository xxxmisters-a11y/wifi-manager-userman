import { Request, Response } from 'express';
import { z } from 'zod';
import { userManagerService } from '../services/usermanager.service';
import { createFullProfile } from '../services/usermanager.helpers';

const profileSchema = z.object({
  profileName: z.string().min(1).max(64),
  validity: z.string().regex(/^\d+[dhmw]$/, 'Format: 1d, 7d, 4w2d, 1h, 30m'),
  rateLimitRx: z.string().optional(),
  rateLimitTx: z.string().optional(),
  uptimeLimit: z.string().optional(),
  transferLimit: z.string().optional(),
});

const userSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(64),
  profile: z.string().min(1),
  customer: z.string().optional(),
  sharedUsers: z.number().int().min(1).max(100).optional(),
  comment: z.string().max(255).optional(),
});

export const adminMikrotikController = {
  async ping(_req: Request, res: Response) {
    await userManagerService.listProfiles();
    res.json({ success: true, message: 'MikroTik terhubung' });
  },

  async listProfiles(_req: Request, res: Response) {
    const profiles = await userManagerService.listProfiles();
    res.json({ success: true, data: profiles });
  },

  async createProfile(req: Request, res: Response) {
    const data = profileSchema.parse(req.body);
    await createFullProfile(data);
    res.status(201).json({ success: true, message: 'Profil dibuat di MikroTik' });
  },

  async createUser(req: Request, res: Response) {
    const data = userSchema.parse(req.body);
    const user = await userManagerService.createUser({
      username: data.username,
      password: data.password,
      profile: data.profile,
      customer: data.customer,
      sharedUsers: data.sharedUsers,
      comment: data.comment,
    });
    res.status(201).json({ success: true, data: user });
  },

  async disableUser(req: Request, res: Response) {
    await userManagerService.disableUser(req.params.username);
    res.json({ success: true, message: 'User disabled' });
  },

  async enableUser(req: Request, res: Response) {
    await userManagerService.enableUser(req.params.username);
    res.json({ success: true, message: 'User enabled' });
  },

  async removeUser(req: Request, res: Response) {
    await userManagerService.removeUser(req.params.username);
    res.json({ success: true, message: 'User removed' });
  },

  async listSessions(_req: Request, res: Response) {
    const sessions = await userManagerService.listActiveSessions();
    res.json({ success: true, data: sessions });
  },
};
