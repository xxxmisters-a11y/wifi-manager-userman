import { Request, Response } from 'express';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { env } from '../config/env';
import { settingsService, getWhatsAppConfig } from '../services/settings.service';
import { whatsappService } from '../services/waha.service';
import { audit } from '../services/audit.service';
import { AppError } from '../utils/AppError';

const updateSettingsSchema = z.object({
  appName: z.string().min(1).max(80).optional(),
  businessPhone: z.string().max(20).optional(),
  aboutContent: z.string().min(10).max(5000).optional(),
  minTopupAmount: z.number().int().min(1000).max(100_000_000).optional(),
  lowStockThreshold: z.number().int().min(0).max(10_000).optional(),
  qrisActiveMinutes: z.number().int().min(1).max(120).optional(),
  cashExpiresDays: z.number().int().min(1).max(60).optional(),
  pppoeReminderDays: z.number().int().min(1).max(30).optional(),
  chatEnabled: z.boolean().optional(),
  voucherCleanupEnabled: z.boolean().optional(),
  voucherCleanupDays: z.number().int().min(1).max(365).optional(),
  whatsappEnabled: z.boolean().optional(),
  whatsappUrl: z.string().url().max(200).optional(),
  whatsappSession: z.string().min(1).max(64).optional(),
  whatsappApiKey: z.string().max(200).optional(),
  // Alias lama diterima agar payload client lama tidak rusak saat migrasi
  wahaEnabled: z.boolean().optional(),
  wahaUrl: z.string().url().max(200).optional(),
  wahaSession: z.string().max(60).optional(),
  wahaApiKey: z.string().max(120).optional(),
  invoiceGenerateDays: z.number().int().min(1).max(30).optional(),
  pppoeAutoTerminateDays: z.number().int().min(0).max(365).optional(),
  invoiceMaxReminders: z.number().int().min(0).max(30).optional(),
  portalEnabled: z.boolean().optional(),
  portalBuyEnabled: z.boolean().optional(),
  aiEnabled: z.boolean().optional(),
  aiProvider: z.enum(['openai', 'anthropic']).optional(),
  aiBaseUrl: z.string().url().max(200).optional(),
  aiApiKey: z.string().max(200).optional(),
  aiModel: z.string().max(120).optional(),
  // Kartu cetak voucher: komponen & isi
  voucherLoginUrl: z.string().max(100).optional(),
  voucherWarningText: z.string().max(160).optional(),
  voucherShowPrice: z.boolean().optional(),
  voucherShowDuration: z.boolean().optional(),
  voucherShowLogin: z.boolean().optional(),
  voucherShowWarning: z.boolean().optional(),
  voucherShowCs: z.boolean().optional(),
  voucherShowDate: z.boolean().optional(),
  voucherShowBadge: z.boolean().optional(),
  voucherShowLogo: z.boolean().optional(),
  // 2FA admin
  admin2faEnabled: z.boolean().optional(),
});

// ===== Upload logo bisnis =====
const logoDir = path.resolve(env.UPLOAD_DIR, 'logo');
if (!fs.existsSync(logoDir)) fs.mkdirSync(logoDir, { recursive: true });

// Ekstensi diturunkan dari mimetype yang sudah divalidasi
const LOGO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

// ===== Upload background voucher =====
const voucherBgDir = path.resolve(env.UPLOAD_DIR, 'voucherbg');
if (!fs.existsSync(voucherBgDir)) fs.mkdirSync(voucherBgDir, { recursive: true });

export const uploadVoucherBg = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, voucherBgDir),
    filename: (_req, file, cb) => {
      const ext = LOGO_EXT[file.mimetype] ?? '';
      if (!ext) return cb(new AppError('Format background harus PNG, JPG, atau WebP', 400), 'invalid');
      cb(null, `vbg-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!LOGO_EXT[file.mimetype]) {
      return cb(new AppError('Format background harus PNG, JPG, atau WebP', 400));
    }
    cb(null, true);
  },
});

function clearVoucherBgFiles(except?: string) {
  for (const f of fs.readdirSync(voucherBgDir)) {
    if (f.startsWith('vbg-') && f !== except) {
      fs.unlinkSync(path.join(voucherBgDir, f));
    }
  }
}

export const uploadLogo = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, logoDir),
    filename: (_req, file, cb) => {
      const ext = LOGO_EXT[file.mimetype] ?? '';
      if (!ext) return cb(new AppError('Format logo harus PNG, JPG, WebP, atau SVG', 400), 'invalid');
      cb(null, `logo-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!LOGO_EXT[file.mimetype]) {
      return cb(new AppError('Format logo harus PNG, JPG, WebP, atau SVG', 400));
    }
    cb(null, true);
  },
});

/** Hapus semua file logo lama di dir (logo selalu tunggal) */
function clearLogoFiles(except?: string) {
  for (const f of fs.readdirSync(logoDir)) {
    if (f.startsWith('logo-') && f !== except) {
      fs.unlinkSync(path.join(logoDir, f));
    }
  }
}

export const adminSettingsController = {
  async get(_req: Request, res: Response) {
    const settings = await settingsService.getAll();
    res.json({ success: true, data: settings });
  },

  async update(req: Request, res: Response) {
    const data = updateSettingsSchema.parse(req.body);
    const settings = await settingsService.update(data);
    await audit(req, { action: 'settings.update', entity: 'settings', meta: { changes: data } });
    res.json({ success: true, data: settings, message: 'Pengaturan tersimpan' });
  },

  async uploadLogoImage(req: Request, res: Response) {
    if (!req.file) throw new AppError('File logo wajib diupload', 400);
    // Logo tunggal: hapus file lama, sisakan yang baru saja di-upload
    clearLogoFiles(req.file.filename);
    const logoUrl = `/public/logo/${req.file.filename}`;
    await settingsService.update({ logoUrl } as any);
    await audit(req, { action: 'settings.logo_upload', entity: 'settings', meta: { logoUrl } });
    res.json({ success: true, data: { logoUrl }, message: 'Logo diperbarui' });
  },

  /** Uji kirim pesan WhatsApp ke nomor tertentu (atau nomor bisnis) */
  async testWa(req: Request, res: Response) {
    const { phone } = z.object({ phone: z.string().min(8).max(20) }).parse(req.body);

    const cfg = getWhatsAppConfig(await settingsService.getAll());
    if (!cfg.enabled) {
      throw new AppError('Gateway WhatsApp belum diaktifkan', 400);
    }

    const result = await whatsappService.sendToPhoneDetailed(
      phone,
      'Tes dari WiFi Manager: integrasi WhatsApp (wa-express) berfungsi dengan baik.'
    );
    if (!result.ok) {
      const providerHint = result.status === 401 || result.status === 403
        ? ' API key wa-express ditolak.'
        : result.status === 404
          ? ' Session ID tidak ditemukan.'
          : result.status === 409
            ? ' Session wa-express belum connected.'
            : '';
      throw new AppError(
        `Gagal mengirim lewat wa-express.${providerHint} ${result.detail || 'Periksa URL gateway, Session ID, dan API key.'}`,
        result.status && result.status >= 400 && result.status < 500 ? 400 : 502
      );
    }

    res.json({ success: true, message: 'Pesan tes terkirim lewat wa-express' });
  },

  async uploadVoucherBgImage(req: Request, res: Response) {
    if (!req.file) throw new AppError('File background wajib diupload', 400);
    clearVoucherBgFiles(req.file.filename);
    const voucherBgUrl = `/public/voucher-bg/${req.file.filename}`;
    await settingsService.update({ voucherBgUrl } as any);
    res.json({ success: true, data: { voucherBgUrl }, message: 'Background voucher diperbarui' });
  },

  async removeVoucherBg(_req: Request, res: Response) {
    clearVoucherBgFiles();
    await settingsService.update({ voucherBgUrl: '' } as any);
    res.json({ success: true, data: { voucherBgUrl: '' }, message: 'Background voucher dihapus' });
  },

  async removeLogo(_req: Request, res: Response) {
    clearLogoFiles();
    await settingsService.update({ logoUrl: '' } as any);
    res.json({ success: true, data: { logoUrl: '' }, message: 'Logo dihapus, kembali ke default' });
  },
};
