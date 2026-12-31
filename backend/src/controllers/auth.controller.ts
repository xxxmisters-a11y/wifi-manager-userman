import { Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { authService } from '../services/auth.service';
import { twoFactorService } from '../services/two-factor.service';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { audit } from '../services/audit.service';
import { verifyAccessToken } from '../utils/jwt';

// ===== Upload foto profil =====
const avatarDir = path.resolve(env.UPLOAD_DIR, 'avatars');
if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true });

const AVATAR_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

export const uploadAvatar = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, avatarDir),
    filename: (req, file, cb) => {
      const ext = AVATAR_EXT[file.mimetype] ?? '';
      if (!ext) return cb(new AppError('Format foto harus PNG, JPG, atau WebP', 400), 'invalid');
      cb(null, `avatar-${req.user!.id}-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!AVATAR_EXT[file.mimetype]) {
      return cb(new AppError('Format foto harus PNG, JPG, atau WebP', 400));
    }
    cb(null, true);
  },
});

const registerSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/, 'Hanya huruf, angka, underscore'),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().min(8).max(20).optional(),
});

const loginSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

const updateMeSchema = z.object({
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().min(8).max(20).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

/**
 * Opsi cookie refresh token dari environment.
 * - domain hanya diset jika bukan "localhost" (host-only cookie di dev,
 *   agar tersimpan juga saat diakses via 127.0.0.1/localhost)
 * - path "/" untuk set maupun clear agar logout benar-benar menghapus cookie
 */
function refreshCookieOptions() {
  const domain =
    env.COOKIE_DOMAIN && env.COOKIE_DOMAIN !== 'localhost'
      ? env.COOKIE_DOMAIN
      : undefined;
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax' as const,
    domain,
    path: '/',
  };
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie('refreshToken', token, {
    ...refreshCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie('refreshToken', refreshCookieOptions());
}

export const authController = {
  async register(req: Request, res: Response) {
    const data = registerSchema.parse(req.body);
    const user = await authService.register(data);
    res.status(201).json({ success: true, data: user });
  },

  async login(req: Request, res: Response) {
    const data = loginSchema.parse(req.body);
    const result = await authService.login({
      ...data,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });

    // 2FA: OTP terkirim — belum ada sesi, minta kode verifikasi
    if (result.requiresOtp) {
      return res.json({
        success: true,
        data: { requiresOtp: true, pendingToken: result.pendingToken, phoneMasked: result.phoneMasked },
      });
    }

    setRefreshCookie(res, result.refreshToken);

    await audit(req, {
      action: 'auth.login',
      entity: 'user',
      entityId: result.user.id,
      meta: { username: result.user.username, role: result.user.role },
      actor: { id: result.user.id, username: result.user.username, role: result.user.role },
    });

    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  },

  /** Verifikasi OTP 2FA admin → sesi penuh */
  async verifyOtp(req: Request, res: Response) {
    const { otp, pendingToken } = z
      .object({ otp: z.string().regex(/^\d{6}$/, 'Kode OTP 6 digit angka'), pendingToken: z.string().min(1) })
      .parse(req.body);

    let payload;
    try {
      payload = verifyAccessToken(pendingToken);
    } catch {
      throw new AppError('Sesi verifikasi kedaluwarsa. Silakan login ulang.', 401);
    }
    if (payload.type !== 'otp') throw new AppError('Token verifikasi tidak valid', 401);

    twoFactorService.verifyOtp(payload.sub, otp);

    const result = await authService.completeOtpLogin(payload.sub, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);

    await audit(req, {
      action: 'auth.login',
      entity: 'user',
      entityId: result.user.id,
      meta: { username: result.user.username, role: result.user.role, twoFactor: true },
      actor: { id: result.user.id, username: result.user.username, role: result.user.role },
    });

    res.json({
      success: true,
      data: { accessToken: result.accessToken, user: result.user },
    });
  },

  async refresh(req: Request, res: Response) {
    const cookieToken = req.cookies?.refreshToken as string | undefined;
    const bodyToken = (req.body as { refreshToken?: string }).refreshToken;
    const token = cookieToken ?? bodyToken;
    if (!token) throw new AppError('Refresh token tidak ditemukan', 401);

    const result = await authService.refresh(token, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    res.json({ success: true, data: { accessToken: result.accessToken } });
  },

  async logout(req: Request, res: Response) {
    const token = req.cookies?.refreshToken as string | undefined;
    if (token) await authService.logout(token);
    clearRefreshCookie(res);
    res.json({ success: true, message: 'Logout berhasil' });
  },

  async me(req: Request, res: Response) {
    const user = await authService.me(req.user!.id);
    res.json({ success: true, data: user });
  },

  async updateMe(req: Request, res: Response) {
    const data = updateMeSchema.parse(req.body);
    const user = await authService.updateMe(req.user!.id, data);
    res.json({ success: true, data: user, message: 'Profil diperbarui' });
  },

  async uploadAvatar(req: Request, res: Response) {
    if (!req.file) throw new AppError('Foto profil wajib diupload', 400);

    // Hapus foto lama milik user ini (nama file mengandung userId)
    const old = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { avatarUrl: true },
    });
    if (old?.avatarUrl) {
      const oldFile = path.join(avatarDir, path.basename(old.avatarUrl));
      if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
    }

    const avatarUrl = `/public/avatars/${req.file.filename}`;
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { avatarUrl },
    });

    const user = await authService.me(req.user!.id);
    res.json({ success: true, data: user, message: 'Foto profil diperbarui' });
  },

  async removeAvatar(req: Request, res: Response) {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { avatarUrl: true },
    });
    if (user?.avatarUrl) {
      const oldFile = path.join(avatarDir, path.basename(user.avatarUrl));
      if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
      await prisma.user.update({
        where: { id: req.user!.id },
        data: { avatarUrl: null },
      });
    }
    res.json({ success: true, message: 'Foto profil dihapus' });
  },

  async changePassword(req: Request, res: Response) {
    const data = changePasswordSchema.parse(req.body);
    const currentToken = req.cookies?.refreshToken as string | undefined;
    await authService.changePassword(req.user!.id, data, currentToken);
    await audit(req, { action: 'auth.change_password', entity: 'user', entityId: req.user!.id });
    res.json({ success: true, message: 'Password berhasil diganti' });
  },
};
