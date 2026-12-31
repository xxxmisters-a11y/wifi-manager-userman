import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  sub: string;      // user id
  role: string;
  type: 'access' | 'refresh' | 'otp';
}

export function signAccessToken(userId: string, role: string) {
  return jwt.sign({ sub: userId, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function signRefreshToken(userId: string, role: string) {
  return jwt.sign({ sub: userId, role, type: 'refresh' }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

/** Token sementara setelah password benar — hanya berlaku untuk verifikasi OTP (5 menit) */
export function signOtpToken(userId: string, role: string) {
  return jwt.sign({ sub: userId, role, type: 'otp' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '5m',
  });
}

export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload;
}

export function verifyRefreshToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as JwtPayload;
}
