import { Request, Response } from 'express';
import { z } from 'zod';
import { aiChat, aiTools, gatherDashboardData, findTool } from '../services/ai.service';
import { abuseService } from '../services/abuse.service';
import { gatherPackageSales } from '../services/package-insight.service';
import { gatherMonthlyReport } from '../services/ai.service';
import { gatherUserData } from '../services/user-insight.service';
import { AppError } from '../utils/AppError';
import { settingsService, getWhatsAppConfig } from '../services/settings.service';
import { naturalQueryService } from '../services/natural-query.service';
import { churnService } from '../services/churn.service';
import { wahaService } from '../services/waha.service';
import { audit } from '../services/audit.service';
import { prisma } from '../config/database';

const copilotSchema = z.object({
  message: z.string().min(1).max(1000),
});

const SYSTEM_PROMPT = `Kamu adalah asisten AI untuk aplikasi "WiFi Manager" — sistem penjualan voucher hotspot dan langganan PPPoE.
Bahasa: Indonesia. Gaya: ramah, singkat, profesional. Jangan gunakan markdown berat — teks pola sederhana.

Kamu punya akses fungsi data READ-ONLY. Untuk menjawab pertanyaan tentang data, jawab HANYA dengan JSON valid (tanpa teks lain):
{"action":"call","fn":"<nama_fungsi>","args":{...}}

Fungsi yang tersedia:
${aiTools.map((t) => `- ${t.name}: ${t.description}${t.args ? ` (arg: ${Object.entries(t.args).map(([k, v]) => `${k}=${v}`).join(', ')})` : ''}`).join('\n')}

Aturan:
- Jika pertanyaan butuh data, panggil fungsi (satu kali satu panggilan).
- Setelah kamu menerima hasil fungsi (diberikan sebagai pesan user berawalan [HASIL]), jawab pertanyaan user dengan bahasa manusia + angka dari hasil.
- Untuk sapaan/pertanyaan umum non-data, jawab langsung dengan JSON: {"action":"answer","text":"..."}
- Jangan pernah mengarang angka. Jangan menawarkan aksi tulis (buat/hapus/ubah) — katakan hanya admin bisa melakukannya lewat menu.`;

export const adminAiController = {
  /** Uji koneksi AI dari Settings */
  async test(_req: Request, res: Response) {
    const answer = await aiChat([
      { role: 'user', content: 'Balas HANYA satu kata: OK' },
    ], 20);
    res.json({ success: true, data: { answer } });
  },

  /** Ringkasan harian naratif (dipanggil cron 07:00 atau tombol manual) */
  async summary(req: Request, res: Response) {
    const data = await gatherDashboardData();
    const answer = await aiChat(
      [
        {
          role: 'system',
          content:
            'Kamu analis bisnis ISP kecil. Tulis ringkasan harian Bahasa Indonesia untuk admin: pendapatan hari ini vs kemarin, stok voucher, tagihan belum bayar, dan 1-2 saran tindakan. Format pesan WhatsApp: gunakan baris pendek, emoji secukupnya, maksimal 900 karakter. Jangan mengarang angka di luar data.',
        },
        { role: 'user', content: JSON.stringify(data) },
      ],
      700
    );

    // Kirim ke WA admin bila gateway aktif (fail-safe)
    const phone = await settingsService.getString('businessPhone');
    let waSent = false;
    if (phone) {
      waSent = await wahaService.sendToPhone(phone, `📊 *Ringkasan Harian*\n\n${answer}`);
    }

    res.json({ success: true, data: { summary: answer, waSent } });
  },

  /**
   * Saran balasan cerdas untuk live chat: AI membaca konteks percakapan
   * (maks. 10 pesan terakhir) dan mengusulkan 3 balasan pendek.
   */
  async smartReply(req: Request, res: Response) {
    const { conversationId } = z
      .object({ conversationId: z.string().min(1) })
      .parse(req.body);
    const adminId = req.user!.id;

    const conv = await prisma.chatConversation.findUnique({
      where: { id: conversationId },
      include: {
        userA: { select: { id: true, username: true, fullName: true, role: true } },
        userB: { select: { id: true, username: true, fullName: true, role: true } },
      },
    });
    if (!conv) throw new AppError('Percakapan tidak ditemukan', 404);
    if (conv.userAId !== adminId && conv.userBId !== adminId) {
      throw new AppError('Akses ditolak', 403);
    }
    const partner = conv.userAId === adminId ? conv.userB : conv.userA;

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { senderId: true, body: true, createdAt: true },
    });
    const transcript = messages
      .reverse()
      .map((m) => `${m.senderId === adminId ? 'Admin' : partner.fullName || partner.username}: ${m.body}`)
      .join('\n');

    const raw = await aiChat(
      [
        {
          role: 'system',
          content:
            'Kamu asisten admin penyedia internet (voucher hotspot & PPPoE). Berdasarkan konteks percakapan berikut, usulkan 3 balasan pendek yang ramah, profesional, dan berbahasa Indonesia untuk admin. ' +
            'Jawab HANYA JSON valid: {"suggestions":["...","...","..."]}. Maksimal 150 karakter per balasan.',
        },
        {
          role: 'user',
          content: `Lawan bicara: ${partner.fullName || partner.username} (${partner.role})\n\nPercakapan:\n${transcript.slice(0, 3000)}`,
        },
      ],
      400
    );

    let suggestions: string[] = [];
    try {
      const match = raw.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(match ? match[0] : raw);
      if (Array.isArray(parsed.suggestions)) {
        suggestions = parsed.suggestions.filter((s: any) => typeof s === 'string').slice(0, 3);
      }
    } catch {
      suggestions = raw
        .split('\n')
        .map((l) => l.replace(/^[-\d.*\s]+/, '').trim())
        .filter((l) => l.length > 3)
        .slice(0, 3);
    }
    if (suggestions.length === 0) throw new AppError('AI tidak menghasilkan saran', 502);

    res.json({ success: true, data: { suggestions } });
  },

  /**
   * Deteksi penyalahgunaan voucher + anomali lanjutan + analisis AI (bila aktif).
   */
  async anomalies(req: Request, res: Response) {
    const [report, advanced] = await Promise.all([
      abuseService.detect(2),
      abuseService.detectAdvanced(),
    ]);

    const hasFindings =
      report.anomalies.length > 0 ||
      advanced.unusedSoldVouchers.count > 0 ||
      advanced.suspiciousTopups.pendingCash.length > 0 ||
      advanced.suspiciousTopups.highVolume.length > 0 ||
      advanced.failedLogins.total >= 10;

    let aiAnalysis: string | null = null;
    const aiEnabled = await settingsService.getAll().then((s) => s.aiEnabled === true);
    if (aiEnabled && hasFindings) {
      try {
        aiAnalysis = await aiChat(
          [
            {
              role: 'system',
              content:
                'Kamu analis keamanan ISP. Berdasarkan data temuan berikut (penyalahgunaan voucher multi-perangkat, voucher terjual menganggur, top-up mencurigakan, lonjakan login gagal), tulis ringkasan singkat Bahasa Indonesia untuk admin: pola yang terlihat, risiko, dan rekomendasi tindakan prioritas. Maksimal 700 karakter, tanpa mengarang data.',
            },
            {
              role: 'user',
              content: JSON.stringify({
                multiDeviceVouchers: report.anomalies,
                unusedSoldVouchers: advanced.unusedSoldVouchers.items,
                suspiciousTopups: advanced.suspiciousTopups,
                failedLogins: advanced.failedLogins,
              }),
            },
          ],
          600
        );
      } catch {
        // AI gagal — tetap tampilkan data mentah
      }
    }

    res.json({ success: true, data: { ...report, advanced, aiAnalysis } });
  },

  /** AI menulis pengumuman dari poin kasar admin */
  async draftAnnouncement(req: Request, res: Response) {
    const schema = z.object({
      points: z.string().min(5).max(1000),
      tone: z.enum(['formal', 'santai', 'promosi']).default('formal'),
      audience: z.enum(['ALL', 'CUSTOMER', 'RESELLER']).default('ALL'),
    });
    const { points, tone, audience } = schema.parse(req.body);
    const appName = await settingsService.getString('appName');
    const audienceText =
      audience === 'CUSTOMER'
        ? 'pelanggan (customer)'
        : audience === 'RESELLER'
          ? 'reseller'
          : 'semua pelanggan & reseller';

    const raw = await aiChat(
      [
        {
          role: 'system',
          content:
            `Kamu copywriter ${appName} - penyedia voucher hotspot & PPPoE. Tulis pengumuman WhatsApp untuk ${audienceText} dengan gaya ${tone}. ` +
            'Format pesan WhatsApp: sapaan pembuka, isi singkat per baris dengan emoji secukupnya, penutup. Maksimal 1200 karakter. Bahasa Indonesia. ' +
            'Jangan mengarang detail di luar poin. Jawab HANYA JSON valid: {"title":"...","body":"..."} - title maksimal 80 karakter tanpa emoji, body maksimal 1200 karakter.',
        },
        {
          role: 'user',
          content: `Poin dari admin:\n${points}\n\nTarget: ${audienceText}`,
        },
      ],
      700
    );

    let title = 'Pengumuman';
    let body = '';
    try {
      const jsonStr = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
      const parsed = JSON.parse(jsonStr);
      title = String(parsed.title ?? 'Pengumuman');
      body = String(parsed.body ?? '');
    } catch {
      body = raw.slice(0, 1200);
    }
    if (body.trim().length < 5) throw new AppError('AI tidak menghasilkan draf. Coba ulangi.', 502);

    res.json({ success: true, data: { title, body, audience, tone } });
  },

  /** Broadcast WA ke reseller/customer sesuai audience */
  async broadcastWa(req: Request, res: Response) {
    const schema = z.object({
      message: z.string().min(5).max(1500),
      audience: z.enum(['ALL', 'CUSTOMER', 'RESELLER']),
    });
    const { message, audience } = schema.parse(req.body);

    const whatsappEnabled = getWhatsAppConfig(await settingsService.getAll()).enabled;
    if (!whatsappEnabled) throw new AppError('Gateway WhatsApp (wa-express) belum diaktifkan di Pengaturan', 400);

    const roleFilter = audience === "ALL" ? undefined : audience;
    const recipients = await prisma.user.findMany({
      where: {
        isActive: true,
        username: { not: 'walk-in' },
        phone: { not: null },
        ...(roleFilter ? { role: roleFilter as any } : {}),
      },
      select: { id: true, username: true, phone: true },
    });

    let sent = 0;
    let failed = 0;
    for (const user of recipients) {
      const ok = await wahaService.sendToPhone(user.phone!, message);
      if (ok) sent++;
      else failed++;
      await new Promise((r) => setTimeout(r, 400));
    }

    await audit(req, {
      action: 'wa.broadcast',
      meta: { audience, sent, failed, total: recipients.length, preview: message.slice(0, 120) },
    });

    res.json({
      success: true,
      data: { sent, failed, total: recipients.length },
      message: `Broadcast selesai: ${sent} terkirim, ${failed} gagal dari ${recipients.length} penerima.`,
    });
  },

  /** Insight pelanggan: AI meringkas perilaku user dari data nyata */
  async userInsight(req: Request, res: Response) {
    const { userId } = z.object({ userId: z.string().min(1) }).parse(req.body);
    const data = await gatherUserData(userId);
    if (!data) throw new AppError('User tidak ditemukan', 404);

    const answer = await aiChat(
      [
        {
          role: 'system',
          content:
            'Kamu analis pelanggan untuk penyedia internet (voucher hotspot & PPPoE). ' +
            'Tulis insight singkat Bahasa Indonesia untuk admin berdasarkan data berikut: ' +
            '(1) profil: siapa user ini, sudah berapa lama bergabung; ' +
            '(2) pola pembayaran: andal / sering telat / belum pernah bayar (lihat tagihan PAID vs PAID_LATE vs PENDING); ' +
            '(3) tingkat engagement: aktif belanja / jarang / pasif (lihat transaksi, voucher, login terakhir); ' +
            '(4) 1-2 rekomendasi tindakan untuk admin. ' +
            'Maksimal 900 karakter, baris pendek dengan emoji secukupnya. Jangan mengarang angka di luar data.',
        },
        { role: 'user', content: JSON.stringify(data).slice(0, 5000) },
      ],
      600
    );

    await audit(req, { action: 'ai.user_insight', entity: 'user', entityId: userId });
    res.json({ success: true, data: { insight: answer } });
  },

  /** Rekomendasi harga paket: statistik penjualan + narasi AI */
  async packageInsights(req: Request, res: Response) {
    const sales = await gatherPackageSales();

    let aiAnalysis: string | null = null;
    const aiEnabled = await settingsService.getAll().then((s) => s.aiEnabled === true);
    if (aiEnabled) {
      try {
        aiAnalysis = await aiChat(
          [
            {
              role: 'system',
              content:
              'Kamu konsultan bisnis ISP kecil. Berdasarkan data penjualan paket voucher berikut, tulis analisis singkat Bahasa Indonesia untuk admin: paket mana yang paling laris & paling menganggur, pola margin, dan 1-2 rekomendasi harga/paket. Maksimal 700 karakter, baris pendek dengan emoji secukupnya. Jangan mengarang angka di luar data.',
            },
            { role: 'user', content: JSON.stringify(sales).slice(0, 5000) },
          ],
          500
        );
      } catch {
        // AI gagal - tetap tampilkan data mentah
      }
    }

    res.json({ success: true, data: { packages: sales, aiAnalysis } });
  },

  /** A7 — Prediksi churn PPPoE: skor risiko + narasi AI */
  async churn(req: Request, res: Response) {
    const { items, summary } = await churnService.compute();
    const aiAnalysis = await churnService.narrate(items, summary);
    res.json({ success: true, data: { items, summary, aiAnalysis } });
  },

  /** Kirim WA penawaran retensi ke pelanggan berisiko churn */
  async churnRemind(req: Request, res: Response) {
    const { subscriptionId, promoText } = z
      .object({
        subscriptionId: z.string().min(1),
        promoText: z.string().max(1000).optional(),
      })
      .parse(req.body);
    const sent = await churnService.sendRetentionOffer(subscriptionId, promoText);
    if (!sent) {
      throw new AppError('Gagal mengirim — pastikan pelanggan punya nomor HP dan gateway wa-express aktif.', 400);
    }
    await audit(req, { action: 'wa.churn_offer', entity: 'pppoe_subscription', entityId: subscriptionId });
    res.json({ success: true, message: 'Penawaran retensi terkirim via WhatsApp' });
  },

  /** Query bahasa natural untuk laporan: pertanyaan bebas → filter → tabel */
  async naturalQuery(req: Request, res: Response) {
    const { question } = z.object({ question: z.string().min(3).max(300) }).parse(req.body);
    const result = await naturalQueryService.ask(question);
    await audit(req, { action: 'ai.natural_query', entity: 'report', meta: { question, filters: result.filters, total: result.total } });
    res.json({ success: true, data: result });
  },

  /** Analisis sentimen percakapan pelanggan (mendalam, AI-powered) */
  async sentiment(req: Request, res: Response) {
    const { conversationId } = z
      .object({ conversationId: z.string().min(1) })
      .parse(req.body);
    const adminId = req.user!.id;

    const conv = await prisma.chatConversation.findUnique({
      where: { id: conversationId },
      include: {
        userA: { select: { username: true, fullName: true } },
        userB: { select: { username: true, fullName: true } },
      },
    });
    if (!conv) throw new AppError('Percakapan tidak ditemukan', 404);
    if (conv.userAId !== adminId && conv.userBId !== adminId) throw new AppError('Akses ditolak', 403);
    const partner = conv.userAId === adminId ? conv.userB : conv.userA;

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 15,
      select: { senderId: true, body: true, createdAt: true },
    });
    const transcript = messages
      .reverse()
      .map((m) => `${m.senderId === adminId ? 'Admin' : partner.fullName || partner.username}: ${m.body}`)
      .join('\n');

    const answer = await aiChat(
      [
        {
          role: 'system',
          content:
            'Kamu analis kepuasan pelanggan ISP. Analisis sentimen percakapan berikut dan tulis ringkasan Bahasa Indonesia untuk admin: tingkat kepuasan (puas/netral/frustrasi), penyebab utama, dan 1-2 rekomendasi tindakan. Maksimal 500 karakter.',
        },
        { role: 'user', content: transcript.slice(0, 4000) },
      ],
      400
    );

    res.json({ success: true, data: { analysis: answer } });
  },

  /** Laporan bulanan dengan narasi AI */
  async monthlyReport(req: Request, res: Response) {
    const data = await gatherMonthlyReport();

    let narrative: string | null = null;
    const aiEnabled = await settingsService.getAll().then((s) => s.aiEnabled === true);
    if (aiEnabled) {
      try {
        narrative = await aiChat(
          [
            {
              role: 'system',
              content:
              'Kamu analis bisnis ISP kecil. Tulis laporan bulanan Bahasa Indonesia berdasarkan data berikut. ' +
              'Format: ringkasan eksekutif (2-3 kalimat), perbandingan dengan bulan lalu, breakdown per tipe, ' +
              'dan 2-3 rekomendasi bisnis. Maksimal 1200 karakter. Jangan mengarang angka di luar data.',
            },
            { role: 'user', content: JSON.stringify(data).slice(0, 6000) },
          ],
          800
        );
      } catch {
        // AI gagal — data tetap tersedia
      }
    }

    res.json({ success: true, data: { ...data, narrative } });
  },

  async copilot(req: Request, res: Response) {
    const { message } = copilotSchema.parse(req.body);
    const history: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: message },
    ];

    // Loop maksimal 3 pemanggilan fungsi
    for (let i = 0; i < 3; i++) {
      const raw = await aiChat(history, 700);
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      let parsed: any;
      try {
        parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
      } catch {
        parsed = { action: 'answer', text: raw };
      }

      if (parsed.action === 'call') {
        const tool = findTool(String(parsed.fn ?? ''));
        if (!tool) {
          history.push({ role: 'assistant', content: raw });
          history.push({ role: 'user', content: '[ERROR] Fungsi tidak dikenal. Gunakan fungsi yang tersedia.' });
          continue;
        }
        const result = await tool.run(parsed.args ?? {});
        history.push({ role: 'assistant', content: raw });
        history.push({
          role: 'user',
          content: `[HASIL ${parsed.fn}] ${JSON.stringify(result).slice(0, 4000)}`,
        });
        continue;
      }

      // jawaban akhir
      await audit(req, {
        action: 'ai.copilot',
        meta: { question: message.slice(0, 200) },
      });
      return res.json({ success: true, data: { answer: String(parsed.text ?? raw) } });
    }

    throw new Error('AI terlalu banyak memanggil fungsi. Coba pertanyaan yang lebih sederhana.');
  },
};
