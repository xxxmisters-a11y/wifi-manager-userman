import { createApp } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { prisma } from './config/database';
import { redis } from './config/redis';
import { initSocketServer } from './config/socket';
import { registerCronJobs } from './jobs';
import { checkPaymentWorker } from './jobs/check-payment.worker';
import http from 'http';

async function main() {
  const app = createApp();

  // Bungkus express app dalam HTTP server untuk Socket.IO
  const httpServer = http.createServer(app);

  // Inisialisasi Socket.IO
  initSocketServer(httpServer);
  logger.info('🔌 Socket.IO server initialized');

  httpServer.listen(env.PORT, () => {
    logger.info(`🚀 ${env.APP_NAME} listening on http://localhost:${env.PORT}`);
    logger.info(`   ENV: ${env.NODE_ENV}`);
    logger.info(
      {
        mikrotik: {
          host: env.MIKROTIK_HOST,
          port: env.MIKROTIK_PORT,
          tls: env.MIKROTIK_TLS,
        },
      },
      'MikroTik config'
    );
    logger.info('👷 Check-payment worker started');
  });

  registerCronJobs();

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down...`);
    httpServer.close(async () => {
      await checkPaymentWorker.close();
      await prisma.$disconnect();
      await redis.quit();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error(err, 'Fatal startup error');
  process.exit(1);
});
