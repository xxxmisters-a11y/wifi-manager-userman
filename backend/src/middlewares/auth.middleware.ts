import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import { AppError } from '../utils/AppError';

export function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(new AppError('Token tidak ditemukan', 401));
  }
  const token = header.slice(7);
  try {
    const payload = verifyAccessToken(token);
    if (payload.type !== 'access') throw new Error('wrong type');
    req.user = { id: payload.sub, role: payload.role as any };
    next();
  } catch {
    next(new AppError('Token tidak valid atau kadaluarsa', 401));
  }
}
