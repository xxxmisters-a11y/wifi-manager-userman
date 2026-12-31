import { Router } from 'express';
import { authController, uploadAvatar } from '../../controllers/auth.controller';
import { validate } from '../../middlewares/validate.middleware';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { loginLimiter } from '../../middlewares/rateLimit.middleware';
import { z } from 'zod';
import { asyncHandler } from '../../utils/asyncHandler';

export const authRouter = Router();

authRouter.post(
  '/register',
  loginLimiter,
  asyncHandler(authController.register)
);

authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(authController.login)
);

// Verifikasi OTP 2FA admin
authRouter.post(
  '/verify-otp',
  loginLimiter,
  asyncHandler(authController.verifyOtp)
);

authRouter.post(
  '/refresh',
  asyncHandler(authController.refresh)
);

authRouter.post(
  '/logout',
  asyncHandler(authController.logout)
);

authRouter.get(
  '/me',
  authMiddleware,
  asyncHandler(authController.me)
);

// Profil: update data diri & ganti password
authRouter.patch(
  '/me',
  authMiddleware,
  asyncHandler(authController.updateMe)
);

authRouter.post(
  '/change-password',
  authMiddleware,
  asyncHandler(authController.changePassword)
);

authRouter.post(
  '/avatar',
  authMiddleware,
  uploadAvatar.single('file'),
  asyncHandler(authController.uploadAvatar)
);

authRouter.delete(
  '/avatar',
  authMiddleware,
  asyncHandler(authController.removeAvatar)
);
