import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';

export function requireRole(roles: Array<'ADMIN' | 'RESELLER' | 'CUSTOMER'>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError('Unauthorized', 401));
    if (!roles.includes(req.user.role)) {
      return next(new AppError('Akses ditolak', 403));
    }
    next();
  };
}
