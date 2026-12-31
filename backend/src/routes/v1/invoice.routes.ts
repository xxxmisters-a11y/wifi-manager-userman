import { Router } from 'express';
import { invoiceController } from '../../controllers/invoice.controller';
import { authMiddleware } from '../../middlewares/auth.middleware';
import { requireRole } from '../../middlewares/rbac.middleware';
import { transactionLimiter } from '../../middlewares/rateLimit.middleware';
import { asyncHandler } from '../../utils/asyncHandler';

export const invoiceRouter = Router();

invoiceRouter.use(authMiddleware);

invoiceRouter.get('/', asyncHandler(invoiceController.mine));
invoiceRouter.post('/:id/pay-qris', transactionLimiter, asyncHandler(invoiceController.payQris));
invoiceRouter.post('/:id/pay-cash', transactionLimiter, asyncHandler(invoiceController.payCash));

// Admin
invoiceRouter.get('/admin/all', requireRole(['ADMIN']), asyncHandler(invoiceController.adminList));
invoiceRouter.get('/admin/overdue-summary', requireRole(['ADMIN']), asyncHandler(invoiceController.overdueSummary));
invoiceRouter.post('/admin/remind-overdue', requireRole(['ADMIN']), asyncHandler(invoiceController.remindOverdue));
