import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { prisma } from '../config/database';

const uploadRoot = path.resolve(env.UPLOAD_DIR, 'pembayaran');
if (!fs.existsSync(uploadRoot)) fs.mkdirSync(uploadRoot, { recursive: true });

// ID transaksi hanya boleh karakter aman — tanpa ini, req.params.id berisi
// "../" bisa membuat nama file lolos ke luar folder uploads (path traversal)
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

// Ekstensi file diturunkan dari mimetype yang sudah divalidasi,
// bukan dari nama file asli yang dikendalikan user
const EXT_BY_MIMETYPE: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

/**
 * Validasi SEBELUM multer menulis file ke disk: ID transaksi aman, transaksi
 * ada, milik user yang login, bertipe CASH, dan masih PENDING. Tanpa ini
 * multer menulis file lebih dulu daripada pemeriksaan kepemilikan.
 */
export async function validateProofUpload(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const id = req.params.id ?? '';
  if (!SAFE_ID.test(id)) {
    return next(new AppError('ID transaksi tidak valid', 400));
  }

  const trx = await prisma.transaction.findUnique({ where: { id } });
  if (!trx) return next(new AppError('Transaksi tidak ditemukan', 404));
  if (trx.userId !== req.user!.id) return next(new AppError('Akses ditolak', 403));
  if (trx.paymentMethod !== 'CASH') {
    return next(new AppError('Bukti hanya untuk transaksi tunai', 400));
  }
  if (trx.status !== 'PENDING') {
    return next(new AppError('Transaksi sudah diproses', 400));
  }
  next();
}

export const uploadProof = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadRoot),
    filename: (req, file, cb) => {
      const ext = EXT_BY_MIMETYPE[file.mimetype];
      if (!ext) {
        // Argumen kedua diabaikan multer saat ada error
        return cb(new AppError('Format file harus JPG, PNG, atau PDF', 400), 'invalid');
      }
      cb(null, `${req.params.id}-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new AppError('Format file harus JPG, PNG, atau PDF', 400));
    }
    cb(null, true);
  },
});
