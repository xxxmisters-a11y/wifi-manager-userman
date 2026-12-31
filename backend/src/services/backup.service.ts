import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { logger } from '../utils/logger';

/**
 * Backup database otomatis (mysqldump) — R1.
 * Dijalankan cron harian 03:00; menyimpan 7 dump terakhir di ../backups/.
 * Kredensial dibaca dari DATABASE_URL (host, user, pass, nama DB).
 */

const KEEP = 7;

function parseMysqlUrl(url: string) {
  // mysql://user:pass@host:port/dbname
  const m = /^mysql:\/\/([^:]+):([^@]*)@([^:/]+)(?::(\d+))?\/([^?]+)/.exec(url);
  if (!m) return null;
  return { user: m[1], password: m[2], host: m[3], port: m[4] || '3306', database: m[5] };
}

function findMysqldump(): string | null {
  const candidates = [
    'C:\\xampp\\mysql\\bin\\mysqldump.exe',
    'mysqldump', // dari PATH
  ];
  for (const c of candidates) {
    if (c.endsWith('.exe')) {
      if (fs.existsSync(c)) return c;
    } else {
      return c; // andalkan PATH
    }
  }
  return null;
}

export const backupService = {
  // default: <root proyek>/backups (backend/src|dist/services → 3 level ke atas);
  // bisa dioverride dengan env BACKUP_DIR
  backupDir: process.env.BACKUP_DIR || path.resolve(__dirname, '..', '..', '..', 'backups'),

  async runBackup(): Promise<{ ok: boolean; file?: string; error?: string }> {
    const creds = parseMysqlUrl(env.DATABASE_URL);
    if (!creds) return { ok: false, error: 'DATABASE_URL tidak bisa diparse' };
    const dumpBin = findMysqldump();
    if (!dumpBin) return { ok: false, error: 'mysqldump tidak ditemukan' };

    const dir = this.backupDir;
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const file = path.join(dir, `auto-db-${stamp}.sql`);

    const args = [
      `-h${creds.host}`,
      `-P${creds.port}`,
      `-u${creds.user}`,
      ...(creds.password ? [`-p${creds.password}`] : []),
      '--databases',
      creds.database,
    ];

    await new Promise<void>((resolve, reject) => {
      execFile(dumpBin, args, { maxBuffer: 512 * 1024 * 1024, timeout: 300_000 }, (err, stdout) => {
        if (err) return reject(err);
        fs.writeFileSync(file, stdout, 'utf-8');
        resolve();
      });
    });

    const size = fs.statSync(file).size;
    if (size < 500) {
      fs.unlinkSync(file);
      return { ok: false, error: `Dump terlalu kecil (${size} bytes) — kemungkinan gagal` };
    }

    // Rotasi: sisakan KEEP dump auto terbaru
    const dumps = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('auto-db-') && f.endsWith('.sql'))
      .sort()
      .reverse();
    for (const old of dumps.slice(KEEP)) {
      fs.unlinkSync(path.join(dir, old));
    }

    logger.info({ file: path.basename(file), size }, '[backup] database berhasil didump');
    return { ok: true, file: path.basename(file) };
  },
};
