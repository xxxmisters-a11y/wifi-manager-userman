import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import path from 'path';
import { env } from './config/env';
import { logger } from './utils/logger';
import { errorMiddleware } from './middlewares/error.middleware';
import { generalLimiter } from './middlewares/rateLimit.middleware';
import { apiRouter } from './routes/v1';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // FRONTEND_URL utama + varian localhost/127.0.0.1 dengan port yang sama
  // (di dev, localhost dan 127.0.0.1 sering dipakai bergantian padahal beda origin)
  const allowedOrigins = new Set<string>([env.FRONTEND_URL]);
  try {
    const url = new URL(env.FRONTEND_URL);
    const port = url.port ? `:${url.port}` : '';
    allowedOrigins.add(`${url.protocol}//localhost${port}`);
    allowedOrigins.add(`${url.protocol}//127.0.0.1${port}`);
  } catch {
    // biarkan FRONTEND_URL saja
  }

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.has(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(pinoHttp({ logger }));
  app.use(generalLimiter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', app: env.APP_NAME });
  });

  // Logo bisnis (di-upload admin) — hanya folder ini yang dilayani statis;
  // folder uploads lain (mis. bukti pembayaran) tidak diekspos.
  // Dua path: langsung (/public/logo) dan lewat /api/v1 agar proxy
  // Next.js (/api/proxy/...) juga bisa mengambilnya.
  const logoStatic = express.static(path.resolve(env.UPLOAD_DIR, 'logo'), {
    maxAge: '1d',
  });
  app.use('/public/logo', logoStatic);
  app.use('/api/v1/public/logo', logoStatic);
  const voucherBgStatic = express.static(path.resolve(env.UPLOAD_DIR, 'voucherbg'), {
    maxAge: '1d',
  });
  app.use('/public/voucher-bg', voucherBgStatic);
  app.use('/api/v1/public/voucher-bg', voucherBgStatic);
  const avatarsStatic = express.static(path.resolve(env.UPLOAD_DIR, 'avatars'), {
    maxAge: '1d',
  });
  app.use('/public/avatars', avatarsStatic);
  app.use('/api/v1/public/avatars', avatarsStatic);

  app.use('/api/v1', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ success: false, message: 'Endpoint tidak ditemukan' });
  });

  app.use(errorMiddleware);

  return app;
}

