import { Router } from 'express';
import { pppoeController } from '../../controllers/pppoe.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const pppoeRouter = Router();

pppoeRouter.use(authMiddleware);

// ===== Admin only =====
const adminOnly = requireRole(['ADMIN']);

pppoeRouter.get('/profiles', adminOnly, asyncHandler(pppoeController.listProfiles));
pppoeRouter.post('/profiles', adminOnly, asyncHandler(pppoeController.createProfile));
pppoeRouter.put('/profiles/:id', adminOnly, asyncHandler(pppoeController.updateProfile));

pppoeRouter.post('/subscriptions', adminOnly, asyncHandler(pppoeController.createSubscriptionWithPayment));
pppoeRouter.get('/subscriptions/all', adminOnly, asyncHandler(pppoeController.listAllSubscriptions));
// R5: export Excel daftar langganan
pppoeRouter.get('/subscriptions/export', adminOnly, asyncHandler(pppoeController.exportSubscriptions));

// Kelola langganan oleh admin: hentikan / hapus / aktifkan ulang
pppoeRouter.post('/subscriptions/:id/terminate', adminOnly, asyncHandler(pppoeController.terminateSubscription));
pppoeRouter.post('/subscriptions/:id/reactivate', adminOnly, asyncHandler(pppoeController.reactivateSubscription));
pppoeRouter.delete('/subscriptions/:id', adminOnly, asyncHandler(pppoeController.deleteSubscription));

// Admin trigger cron manual
pppoeRouter.post('/cron/suspend', adminOnly, asyncHandler(pppoeController.triggerSuspend));
pppoeRouter.post('/cron/auto-terminate', adminOnly, asyncHandler(pppoeController.triggerAutoTerminate));
pppoeRouter.post('/cron/reminder', adminOnly, asyncHandler(pppoeController.triggerReminder));

// ===== Customer (pemilik) =====
pppoeRouter.get('/subscriptions', asyncHandler(pppoeController.mySubscriptions));
pppoeRouter.get('/subscriptions/:id', asyncHandler(pppoeController.getSubscription));
pppoeRouter.post('/subscriptions', adminOnly, asyncHandler(pppoeController.createSubscriptionWithPayment));