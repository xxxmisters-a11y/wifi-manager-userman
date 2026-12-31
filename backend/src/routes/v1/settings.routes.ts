import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { settingsService, getWhatsAppConfig } from '../../services/settings.service';
import { prisma } from '../../config/database';
import { gopayService } from '../../services/gopay.service';
import { userManagerService } from '../../services/usermanager.service';
import { version as appVersion } from '../../../package.json';

export const settingsRouter = Router();

/** Konten halaman Tentang, nama bisnis & logo — publik (info marketing,
 *  dipakai juga di halaman login sebelum user punya token) */
settingsRouter.get('/about', asyncHandler(async (_req: Request, res: Response) => {
  const all = await settingsService.getAll();
  res.json({
    success: true,
    data: {
      appName: all.appName,
      businessPhone: all.businessPhone,
      logoUrl: all.logoUrl,
      voucherBgUrl: all.voucherBgUrl,
      aboutContent: all.aboutContent,
      chatEnabled: all.chatEnabled === true,
    },
  });
}));

/** Status aplikasi lengkap untuk halaman Tentang — publik, semua cek fail-safe */
settingsRouter.get('/app-status', asyncHandler(async (_req: Request, res: Response) => {
  const all = await settingsService.getAll();

  const wa = getWhatsAppConfig(all);

  // Database: query paling murah
  let database = 'connected';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = 'disconnected';
  }

  // GoPay gateway: token valid / tidak (gateway mati = unknown)
  const gopay = await gopayService.tokenStatus().catch(() => 'unknown');

  // MikroTik: ping dgn batas 6 detik agar halaman Tentang tidak menggantung
  let mikrotik = 'disconnected';
  try {
    await Promise.race([
      userManagerService.listProfiles(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6_000)),
    ]);
    mikrotik = 'connected';
  } catch {
    mikrotik = 'disconnected';
  }

  res.json({
    success: true,
    data: {
      appName: all.appName,
      version: appVersion,
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      serverTime: new Date().toISOString(),
      features: {
        chat: all.chatEnabled === true,
        portal: all.portalEnabled === true,
        ai: all.aiEnabled === true,
        whatsapp: wa.enabled === true,
      },
      services: { database, gopay, mikrotik },
    },
  });
}));
