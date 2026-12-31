import { Router } from 'express';
import { authRouter } from './auth.routes';
import { adminMikrotikRouter } from './admin.mikrotik.routes';
import { adminTransactionRouter } from './admin.transaction.routes';
import { adminSettingsRouter } from './admin.settings.routes';
import { adminStatsRouter } from './admin.stats.routes';
import { adminInfoRouter } from './admin.info.routes';
import { voucherRouter } from './voucher.routes';
import { transactionRouter } from './transaction.routes';
import { pppoeRouter } from './pppoe.routes';
import { notificationRouter } from './notification.routes';
import { adminUserRouter } from './admin.user.routes';
import { infoRouter } from './info.routes';
import { settingsRouter } from './settings.routes';
import { chatRouter } from './chat.routes';
import { invoiceRouter } from './invoice.routes';
import { portalRouter } from './portal.routes';
import { statsRouter } from './stats.routes';
import { adminReportsRouter } from './admin.reports.routes';
import { adminAuditRouter } from './admin.audit.routes';
import { adminAiRouter } from './admin.ai.routes';

export const apiRouter = Router();

apiRouter.get('/', (_req, res) => {
  res.json({ success: true, message: 'WiFi Manager API v1' });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/admin/mikrotik', adminMikrotikRouter);
apiRouter.use('/admin/transactions', adminTransactionRouter);
apiRouter.use('/admin/settings', adminSettingsRouter);
apiRouter.use('/admin/stats', adminStatsRouter);
apiRouter.use('/admin/infos', adminInfoRouter);
apiRouter.use('/infos', infoRouter);
apiRouter.use('/settings', settingsRouter);
apiRouter.use('/chat', chatRouter);
apiRouter.use('/invoices', invoiceRouter);
apiRouter.use('/portal', portalRouter);
apiRouter.use('/stats', statsRouter);
apiRouter.use('/admin/reports', adminReportsRouter);
apiRouter.use('/admin/audit-logs', adminAuditRouter);
apiRouter.use('/admin/ai', adminAiRouter);
apiRouter.use('/vouchers', voucherRouter);
apiRouter.use('/transactions', transactionRouter);
apiRouter.use('/pppoe', pppoeRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/admin/users', adminUserRouter);