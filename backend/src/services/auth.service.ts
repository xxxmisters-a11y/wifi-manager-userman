import crypto from 'crypto';
import { prisma } from '../config/database';
import { AppError } from '../utils/AppError';
import { hashPassword, verifyPassword } from '../utils/password';
import { signAccessToken, signRefreshToken, signOtpToken, verifyRefreshToken } from '../utils/jwt';
import { env } from '../config/env';
import { settingsService } from './settings.service';
import { twoFactorService } from './two-factor.service';
import { recordLoginFailure } from './login-failures';

interface RegisterInput {
  username: string;
  email: string;
  password: string;
  fullName?: string;
  phone?: string;
}

interface LoginInput {
  identifier: string; // username atau email
  password: string;
  userAgent?: string;
  ipAddress?: string;
}

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function refreshExpiryDate(): Date {
  // parse "7d" → 7 hari
  const m = /^(\d+)([dhm])$/.exec(env.JWT_REFRESH_EXPIRES_IN);
  const now = new Date();
  if (!m) return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const n = Number(m[1]);
  const unit = m[2];
  const ms = unit === 'd' ? n * 86400000 : unit === 'h' ? n * 3600000 : n * 60000;
  return new Date(now.getTime() + ms);
}

export const authService = {
  async register(input: RegisterInput) {
    const exists = await prisma.user.findFirst({
      where: { OR: [{ username: input.username }, { email: input.email }] },
    });
    if (exists) throw new AppError('Username atau email sudah digunakan', 409);

    const user = await prisma.user.create({
      data: {
        username: input.username,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        fullName: input.fullName,
        phone: input.phone,
        role: 'CUSTOMER',
      },
      select: {
        id: true, username: true, email: true, fullName: true,
        phone: true, avatarUrl: true, role: true, balance: true, createdAt: true,
      },
    });
    return user;
  },

  async login(input: LoginInput) {
    const user = await prisma.user.findFirst({
      where: { OR: [{ username: input.identifier }, { email: input.identifier }] },
    });
    if (!user || !user.isActive) {
      recordLoginFailure(input.identifier, input.ipAddress);
      throw new AppError('Kredensial salah', 401);
    }

    const ok = await verifyPassword(user.passwordHash, input.password);
    if (!ok) {
      recordLoginFailure(user.username, input.ipAddress);
      throw new AppError('Kredensial salah', 401);
    }

    // 2FA admin: kirim OTP WhatsApp sebelum sesi diberikan.
    // Bila OTP terkirim → JANGAN buat token; minta verifikasi dulu (fail-closed).
    // Bila gateway WhatsApp mati/gagal kirim → fail-open: lanjut login normal (tercatat di log).
    if (user.role === 'ADMIN') {
      const cfg = await settingsService.getAll();
      if (cfg.admin2faEnabled === true) {
        const sent = await twoFactorService.issueOtp(user.id);
        if (sent) {
          const phone = user.phone ?? '';
          return {
            requiresOtp: true as const,
            pendingToken: signOtpToken(user.id, user.role),
            phoneMasked: phone.length >= 6 ? `${phone.slice(0, 2)}${'*'.repeat(Math.max(3, phone.length - 5))}${phone.slice(-3)}` : 'nomor terdaftar',
          };
        }
      }
    }

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        userAgent: input.userAgent,
        ipAddress: input.ipAddress,
        expiresAt: refreshExpiryDate(),
      },
    });

    return {
      requiresOtp: false as const,
      accessToken,
      refreshToken,
      user: {
        id: user.id, username: user.username, email: user.email,
        fullName: user.fullName, phone: user.phone, role: user.role,
        balance: user.balance.toString(),
      },
    };
  },

  /** Selesaikan login 2FA: OTP sudah terverifikasi → terbitkan sesi penuh */
  async completeOtpLogin(userId: string, meta: { userAgent?: string; ipAddress?: string }) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw new AppError('User tidak ditemukan', 404);

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, user.role);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: refreshExpiryDate(),
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id, username: user.username, email: user.email,
        fullName: user.fullName, phone: user.phone, role: user.role,
        balance: user.balance.toString(),
      },
    };
  },

  async refresh(oldRefreshToken: string, meta: { userAgent?: string; ipAddress?: string }) {
    let payload;
    try {
      payload = verifyRefreshToken(oldRefreshToken);
    } catch {
      throw new AppError('Refresh token tidak valid', 401);
    }
    if (payload.type !== 'refresh') throw new AppError('Token bukan refresh token', 401);

    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(oldRefreshToken) },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new AppError('Refresh token sudah tidak berlaku', 401);
    }

    // Rotasi: revoke yang lama, buat yang baru
    const newRefresh = signRefreshToken(payload.sub, payload.role);
    const newAccess = signAccessToken(payload.sub, payload.role);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          userId: payload.sub,
          tokenHash: hashToken(newRefresh),
          userAgent: meta.userAgent,
          ipAddress: meta.ipAddress,
          expiresAt: refreshExpiryDate(),
        },
      }),
    ]);

    return { accessToken: newAccess, refreshToken: newRefresh };
  },

  async logout(refreshToken: string) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async me(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, username: true, email: true, fullName: true,
        phone: true, avatarUrl: true, role: true, balance: true, isActive: true, createdAt: true,
      },
    });
    if (!user) throw new AppError('User tidak ditemukan', 404);
    return user;
  },

  /** Update data profil sendiri (nama & no. HP) */
  async updateMe(userId: string, input: { fullName?: string; phone?: string }) {
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.fullName !== undefined && { fullName: input.fullName }),
        ...(input.phone !== undefined && { phone: input.phone }),
      },
      select: {
        id: true, username: true, email: true, fullName: true,
        phone: true, avatarUrl: true, role: true, balance: true, createdAt: true,
      },
    });
    return user;
  },

  /** Ganti password sendiri: verifikasi password lama, sesi lain dicabut */
  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
    keepRefreshToken?: string
  ) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('User tidak ditemukan', 404);

    const ok = await verifyPassword(user.passwordHash, input.currentPassword);
    if (!ok) throw new AppError('Password saat ini salah', 401);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await hashPassword(input.newPassword) },
      }),
      // Cabut semua refresh token kecuali sesi yang sedang dipakai
      prisma.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(keepRefreshToken && { NOT: { tokenHash: hashToken(keepRefreshToken) } }),
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { success: true };
  },
};
