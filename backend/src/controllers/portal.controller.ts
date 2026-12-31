import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { settingsService } from '../services/settings.service';
import { generateReferenceId } from '../utils/referenceId';
import { generateUniqueCode } from '../utils/uniqueCode';
import { addCheckJob } from '../jobs/queue';
import { userManagerService } from '../services/usermanager.service';
import { aiChat } from '../services/ai.service';
import { logger } from '../utils/logger';

/**
 * Portal publik untuk pengguna WiFi — TANPA AKUN.
 * Semua endpoint menolak (403) bila admin mematikan `portalEnabled`.
 * Pembelian membuat transaksi atas nama user "walk-in" agar riwayat &
 * pelunasan lewat worker tetap bekerja tanpa perubahan.
 */

async function portalGate(res: Response): Promise<boolean> {
  const enabled = await settingsService.getAll().then((s) => s.portalEnabled === true);
  if (!enabled) {
    res.status(403).json({ success: false, message: 'Portal publik sedang dinonaktifkan' });
    return false;
  }
  return true;
}

/** Pastikan ada user "walk-in" untuk transaksi tamu */
async function ensureWalkInUser(): Promise<string> {
  const existing = await prisma.user.findUnique({
    where: { username: 'walk-in' },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.user.create({
    data: {
      username: 'walk-in',
      email: 'walk-in@portal.local',
      passwordHash: 'portal-no-login',
      fullName: 'Pembeli Portal (Tanpa Akun)',
      role: 'CUSTOMER',
    },
    select: { id: true },
  });
  return created.id;
}

// Rate limiter in-memory untuk chat AI anonim (maks 10 pesan / 10 menit / IP)
const chatRateMap = new Map<string, { count: number; resetAt: number }>();
function allowChat(ip: string): boolean {
  const now = Date.now();
  const entry = chatRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    chatRateMap.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    if (chatRateMap.size > 5000) {
      for (const [k, v] of chatRateMap) if (now > v.resetAt) chatRateMap.delete(k);
    }
    return true;
  }
  entry.count += 1;
  return entry.count <= 10;
}

const chatSchema = z.object({
  message: z.string().min(1).max(500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1000),
      })
    )
    .max(6)
    .optional(),
});

const buySchema = z.object({
  profileId: z.string().min(1),
  guestName: z.string().min(2).max(60).optional(),
  guestPhone: z
    .string()
    .max(20)
    .optional()
    .transform((v) => (v && v.replace(/\D/g, '').length >= 8 ? v : undefined)),
});

export const portalController = {
  /** Info branding untuk halaman portal */
  async info(_req: Request, res: Response) {
    if (!(await portalGate(res))) return;

    const [appName, logoUrl, aboutContent] = await Promise.all([
      settingsService.getString('appName'),
      settingsService.getString('logoUrl'),
      settingsService.getString('aboutContent'),
    ]);
    const buyEnabled = (await settingsService.getAll()).portalBuyEnabled === true;

    res.json({
      success: true,
      data: { appName, logoUrl, aboutContent, buyEnabled },
    });
  },

  /** Katalog voucher yang bisa dibeli online di portal */
  async catalog(_req: Request, res: Response) {
    if (!(await portalGate(res))) return;

    const cfg = await settingsService.getAll();
    const profiles = await prisma.voucherProfile.findMany({
      where: { isActive: true },
      orderBy: { priceCustomer: 'asc' },
    });

    const data = await Promise.all(
      profiles.map(async (p) => ({
        id: p.id,
        name: p.name,
        validity: p.validity,
        timeLimit: p.timeLimit,
        dataLimit: p.dataLimit,
        price: Number(p.priceCustomer),
        stock: await prisma.voucherCode.count({
          where: { profileId: p.id, status: 'AVAILABLE', isOffline: false },
        }),
      }))
    );

    res.json({
      success: true,
      data: {
        buyEnabled: cfg.portalBuyEnabled === true,
        profiles: data,
      },
    });
  },

  /** Cek status voucher berdasarkan kode */
  async checkVoucher(req: Request, res: Response) {
    if (!(await portalGate(res))) return;

    const code = String(req.params.code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(code)) {
      return res.status(400).json({ success: false, message: 'Format kode tidak valid' });
    }

    const voucher = await prisma.voucherCode.findUnique({
      where: { code },
      include: { profile: { select: { name: true, validity: true, timeLimit: true, dataLimit: true } } },
    });
    if (!voucher) {
      return res.status(404).json({ success: false, message: 'Kode voucher tidak ditemukan' });
    }

    // Cek sesi aktif di router untuk sisa waktu (fail-safe)
    let activeSession: {
      uptime: string | null;
      sessionTimeLeft: string | null;
      address: string | null;
    } | null = null;
    try {
      const sessions = await userManagerService.listActiveSessions();
      const s = sessions.find(
        (r: any) =>
          typeof r.user === 'string' && r.user.toUpperCase() === voucher.code.toUpperCase()
      );
      if (s) {
        activeSession = {
          uptime: s.uptime ?? null,
          sessionTimeLeft: s['session-time-left'] ?? null,
          address: s.address ?? null,
        };
      }
    } catch {
      // router offline — status tetap ditampilkan dari database
    }

    res.json({
      success: true,
      data: {
        code: voucher.code,
        status: voucher.status,
        profile: voucher.profile,
        soldAt: voucher.soldAt,
        usedAt: voucher.usedAt,
        activeSession,
      },
    });
  },

  /** Beli voucher tanpa akun: transaksi atas nama walk-in + QRIS */
  async buy(req: Request, res: Response) {
    if (!(await portalGate(res))) return;

    const cfg = await settingsService.getAll();
    if (cfg.portalBuyEnabled !== true) {
      return res.status(403).json({ success: false, message: 'Pembelian di portal sedang dimatikan' });
    }

    const data = buySchema.parse(req.body);

    const profile = await prisma.voucherProfile.findUnique({ where: { id: data.profileId } });
    if (!profile || !profile.isActive) {
      return res.status(404).json({ success: false, message: 'Paket tidak tersedia' });
    }

    const stock = await prisma.voucherCode.count({
      where: { profileId: profile.id, status: 'AVAILABLE', isOffline: false },
    });
    if (stock < 1) {
      return res.status(400).json({ success: false, message: 'Stok voucher habis' });
    }

    const baseAmount = Number(profile.priceCustomer);
    if (baseAmount <= 0) {
      return res.status(400).json({ success: false, message: 'Harga paket tidak valid' });
    }

    const walkInId = await ensureWalkInUser();
    const uniqueCode = await generateUniqueCode(baseAmount);
    const finalAmount = baseAmount + uniqueCode;
    const referenceId = generateReferenceId('PORTAL');
    const activeMinutes = await settingsService.getNumber('qrisActiveMinutes');
    const expiresAt = new Date(Date.now() + activeMinutes * 60 * 1000);

    const trx = await prisma.transaction.create({
      data: {
        referenceId,
        userId: walkInId,
        type: 'VOUCHER',
        paymentMethod: 'QRIS',
        baseAmount,
        uniqueCode,
        finalAmount,
        voucherProfileId: profile.id,
        status: 'PENDING',
        expiresAt,
        guestName: data.guestName ?? 'Pengguna WiFi',
        guestPhone: data.guestPhone ?? null,
      },
    });

    const { gopayService } = await import('../services/gopay.service');
    const qris = await gopayService.createQris(finalAmount);
    await prisma.transaction.update({
      where: { id: trx.id },
      data: { qrisCode: qris.qris_code, qrisId: qris.qris_id },
    });

    await addCheckJob({ transactionId: trx.id, amount: finalAmount, profileId: profile.id }, { jobId: trx.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } });

    res.status(201).json({
      success: true,
      data: {
        transactionId: trx.id,
        referenceId,
        packageName: profile.name,
        baseAmount,
        uniqueCode,
        finalAmount,
        qrisCode: qris.qris_code,
        expiresAt,
      },
    });
  },

  /** Chatbot support AI untuk pengguna portal (tanpa akun) */
  async chat(req: Request, res: Response) {
    if (!(await portalGate(res))) return;
    const cfg = await settingsService.getAll();
    if (cfg.aiEnabled !== true) {
      return res.status(403).json({ success: false, message: 'Fitur tanya AI sedang nonaktif' });
    }
    if (!allowChat(req.ip ?? 'unknown')) {
      return res.status(429).json({ success: false, message: 'Terlalu banyak pesan. Tunggu beberapa menit ya.' });
    }

    const { message, history } = chatSchema.parse(req.body);

    const [appName, aboutContent, logoUrl] = await Promise.all([
      settingsService.getString('appName'),
      settingsService.getString('aboutContent'),
      settingsService.getString('logoUrl'),
    ]);
    const profiles = await prisma.voucherProfile.findMany({
      where: { isActive: true },
      select: { name: true, priceCustomer: true, validity: true, timeLimit: true, dataLimit: true },
      orderBy: { priceCustomer: 'asc' },
    });
    const catalogText = profiles
      .map(
        (p) =>
          `- ${p.name}: Rp${Number(p.priceCustomer).toLocaleString('id-ID')}, aktif ${p.validity}${p.timeLimit ? `, batas ${p.timeLimit}` : ''}${p.dataLimit ? `, kuota ${p.dataLimit}` : ''}`
      )
      .join('\n');

    const system = `Kamu adalah asisten layanan pelanggan ${appName} — penyedia voucher hotspot & PPPoE.
Bahasa Indonesia, ramah, singkat (maksimal 3 paragraf pendek), gunakan emoji secukupnya.

Daftar paket voucher:
${catalogText}

Info perusahaan:
${aboutContent.slice(0, 500)}

Aturan:
- Harga & paket hanya dari daftar di atas — jangan mengarang.
- Jika user menanyakan status/sisa waktu voucher dan menyebut kode (4-16 karakter alfanumerik), jawab HANYA JSON: {"action":"check_voucher","code":"KODENYA"}
- Untuk keluhan teknis berat, arahkan hubungi admin.
- Jangan menawarkan fitur yang tidak ada.`;

    const msgs: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: system },
      ...(history ?? []),
      { role: 'user', content: message },
    ];

    // Maksimal 1 pemanggilan tool (cek voucher)
    let reply = await aiChat(msgs, 500);
    const actionMatch = reply.match(/\{[\s\S]*\}/);
    if (actionMatch) {
      try {
        const parsed = JSON.parse(actionMatch[0]);
        if (parsed.action === 'check_voucher' && typeof parsed.code === 'string') {
          const code = String(parsed.code).trim().toUpperCase();
          const voucher = await prisma.voucherCode.findUnique({
            where: { code },
            include: { profile: { select: { name: true, validity: true } } },
          });
          let statusText: string;
          if (!voucher) {
            statusText = `Kode ${code} tidak ditemukan di sistem.`;
          } else {
            const statusMap: Record<string, string> = {
              AVAILABLE: 'belum terjual',
              SOLD: 'belum dipakai — siap digunakan login hotspot',
              USED: 'sudah pernah dipakai',
              EXPIRED: 'kedaluwarsa',
            };
            statusText = `${statusMap[voucher.status] ?? voucher.status} — paket ${voucher.profile.name}, masa aktif ${voucher.profile.validity}`;
          }
          msgs.push({ role: 'assistant', content: reply });
          msgs.push({ role: 'user', content: `[HASIL CEK] ${statusText}

Sampaikan hasil ini ke user dengan ramah.` });
          reply = await aiChat(msgs, 400);
        }
      } catch {
        // bukan JSON aksi — biarkan jawaban biasa
      }
    }

    res.json({ success: true, data: { answer: reply } });
  },

  /** Troubleshooting Assistant: pandu pelanggan diagnosa masalah internet bertahap */
  async troubleshoot(req: Request, res: Response) {
    if (!(await portalGate(res))) return;
    const cfg = await settingsService.getAll();
    if (cfg.aiEnabled !== true) {
      return res.status(403).json({ success: false, message: 'Fitur tanya AI sedang nonaktif' });
    }
    if (!allowChat(req.ip ?? 'unknown')) {
      return res.status(429).json({ success: false, message: 'Terlalu banyak pesan. Tunggu beberapa menit ya.' });
    }

    const { message, history } = chatSchema.parse(req.body);
    const businessPhone = await settingsService.getString('businessPhone');

    const system = `Kamu teknisi jaringan ${await settingsService.getString('appName')}. Pandu pelanggan mengatasi masalah internet mereka LANGKAH DEMI LANGKAH.

Aturan penting:
- Tanyakan SATU pertanyaan diagnosa pada satu waktu. Jangan bertanya banyak hal sekaligus.
- Urutan diagnosa yang disarankan:
  1. Tanya perangkat apa yang dipakai (HP/laptop/PC).
  2. Minta restart WiFi pada perangkat tersebut (matikan WiFi, nyalakan lagi).
  3. Tanya apakah perangkat lain bisa konek — untuk membedakan masalah perangkat vs jaringan.
  4. Jika user menyebut kode voucher (4-16 karakter alfanumerik), jawab HANYA JSON: {"action":"check_voucher","code":"KODENYA"}
  5. Jika voucher sudah dipakai/kedaluwarsa, sarankan beli voucher baru.
  6. Jika semua langkah gagal, arahkan hubungi admin${businessPhone ? ` di ${businessPhone}` : ''}.
- Bahasa Indonesia, ramah, sabar, singkat. Emoji secukupnya.
- Jangan mengarang solusi teknis yang tidak yakin.`;

    const msgs: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: system },
      ...(history ?? []),
      { role: 'user', content: message },
    ];

    // Auto-cek voucher jika kode terdeteksi
    let reply = await aiChat(msgs, 500);
    const actionMatch = reply.match(/\{[\s\S]*\}/);
    if (actionMatch) {
      try {
        const parsed = JSON.parse(actionMatch[0]);
        if (parsed.action === 'check_voucher' && typeof parsed.code === 'string') {
          const code = String(parsed.code).trim().toUpperCase();
          const voucher = await prisma.voucherCode.findUnique({
            where: { code },
            include: { profile: { select: { name: true, validity: true } } },
          });
          let statusText: string;
          if (!voucher) {
            statusText = `Kode ${code} tidak ditemukan.`;
          } else {
            const statusMap: Record<string, string> = {
              AVAILABLE: 'belum terjual',
              SOLD: 'belum dipakai - siap digunakan',
              USED: 'sudah pernah dipakai',
              EXPIRED: 'kedaluwarsa',
            };
            statusText = `${statusMap[voucher.status] ?? voucher.status} - paket ${voucher.profile.name}, masa aktif ${voucher.profile.validity}`;
          }
          msgs.push({ role: 'assistant', content: reply });
          msgs.push({ role: 'user', content: `[HASIL CEK VOUCHER] ${statusText}\n\nLanjutkan diagnosa berdasarkan hasil ini.` });
          reply = await aiChat(msgs, 400);
        }
      } catch {
        // bukan JSON aksi
      }
    }

    res.json({ success: true, data: { answer: reply } });
  },

  /** Status transaksi pembelian portal — dipolling halaman sampai PAID */
  async buyStatus(req: Request, res: Response) {
    if (!(await portalGate(res))) return;

    const trx = await prisma.transaction.findUnique({
      where: { id: String(req.params.trxId ?? '') },
      include: {
        voucherCode: { select: { code: true } },
        voucherProfile: { select: { name: true, validity: true } },
      },
    });
    if (!trx || trx.type !== 'VOUCHER') {
      return res.status(404).json({ success: false, message: 'Transaksi tidak ditemukan' });
    }

    res.json({
      success: true,
      data: {
        status: trx.status,
        finalAmount: trx.finalAmount,
        voucherCode: trx.voucherCode?.code ?? null,
        profileName: trx.voucherProfile?.name ?? null,
        validity: trx.voucherProfile?.validity ?? null,
      },
    });
  },
};
