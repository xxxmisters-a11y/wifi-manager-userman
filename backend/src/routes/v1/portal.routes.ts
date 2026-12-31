import { Router } from 'express';
import { portalController } from '../../controllers/portal.controller';

export const portalRouter = Router();

// Semua endpoint publik — portalGate di controller memeriksa portalEnabled
portalRouter.get('/info', portalController.info);
portalRouter.get('/vouchers', portalController.catalog);
portalRouter.get('/voucher/:code', portalController.checkVoucher);
portalRouter.post('/buy', portalController.buy);
portalRouter.get('/buy/:trxId/status', portalController.buyStatus);
portalRouter.post('/chat', portalController.chat);
portalRouter.post('/troubleshoot', portalController.troubleshoot);
