import { prisma } from '../config/database';
import { aiChat } from './ai.service';
import { settingsService } from './settings.service';
import { wahaService } from './waha.service';
import { logger } from '../utils/logger';

/**
 * A7 — Prediksi Churn PPPoE.
 *
 * Skor risiko DETERMINISTIK (0-100) dari data nyata per langganan:
 * - Tagihan tertunggak (jumlah & usia hari lewat tempo)
 * - Riwayat keterlambatan bayar (rata-rata hari telat dari tagihan PAID)
 * - Status SUSPENDED
 * - Lama sejak pembayaran terakhir & lama menjadi pelanggan
 * AI hanya memberi narasi/rekomendasi — tidak pernah mengarang angka.
 */

export interface ChurnItem {
  subscriptionId: string;
  username: string;
  customer: { id: string; username: string; fullName: string | null; phone: string | null };
  profileName: string;
  status: string;
  dueDate: string;
  daysOverdue: number;
  unpaidCount: number;
  unpaidAmount: number;
  latePaymentCount: number;
  avgLateDays: number;
  daysSinceLastPaid: number | null;
  tenureDays: number;
  score: number;
  riskLevel: 'RENDAH' | 'SEDANG' | 'TINGGI';
  reasons: string[];
}

const DAY = 86_400_000;

function levelOf(score: number): ChurnItem['riskLevel'] {
  if (score >= 70) return 'TINGGI';
  if (score >= 40) return 'SEDANG';
  return 'RENDAH';
}

export const churnService = {
  /** Hitung risiko churn semua langganan PPPoE, urut skor tertinggi */
  async compute(): Promise<{
    items: ChurnItem[];
    summary: { total: number; tinggi: number; sedang: number; rendah: number; revenueAtRisk: number };
  }> {
    const now = new Date();
    const subs = await prisma.pppoeSubscription.findMany({
      include: {
        user: { select: { id: true, username: true, fullName: true, phone: true, createdAt: true } },
        profile: { select: { name: true, price: true } },
        invoices: { orderBy: { dueDate: 'desc' } },
      },
    });

    const items: ChurnItem[] = [];
    for (const sub of subs) {
      const unpaid = sub.invoices.filter((i) => i.status === 'PENDING' && i.dueDate < now);
      const daysOverdue = unpaid.length
        ? Math.max(...unpaid.map((i) => Math.floor((now.getTime() - i.dueDate.getTime()) / DAY)))
        : 0;
      const unpaidAmount = unpaid.reduce((s, i) => s + Number(i.amount), 0);

      const paidInvoices = sub.invoices.filter((i) => i.paidAt);
      const latePays = paidInvoices.filter((i) => i.paidAt! > i.dueDate);
      const avgLateDays = latePays.length
        ? latePays.reduce((s, i) => s + Math.ceil((i.paidAt!.getTime() - i.dueDate.getTime()) / DAY), 0) / latePays.length
        : 0;
      const lastPaid = paidInvoices
        .map((i) => i.paidAt!)
        .sort((a, b) => b.getTime() - a.getTime())[0];
      const daysSinceLastPaid = lastPaid ? Math.floor((now.getTime() - lastPaid.getTime()) / DAY) : null;

      const tenureDays = Math.floor((now.getTime() - sub.user.createdAt.getTime()) / DAY);

      // ===== Skor 0-100 =====
      let score = 0;
      const reasons: string[] = [];

      if (daysOverdue > 0) {
        const pts = Math.min(40, Math.round(daysOverdue * 2.5));
        score += pts;
        reasons.push(`Tertunggak ${daysOverdue} hari (${unpaid.length} tagihan)`);
      }
      if (unpaid.length >= 2) {
        score += Math.min(20, unpaid.length * 8);
      }
      if (avgLateDays >= 3) {
        const pts = Math.min(20, Math.round(avgLateDays * 2));
        score += pts;
        reasons.push(`Kebiasaan telat bayar (rata-rata ${Math.round(avgLateDays)} hari)`);
      }
      if (sub.status === 'SUSPENDED') {
        score += 15;
        reasons.push('Layanan sedang ditangguhkan');
      }
      if (daysSinceLastPaid !== null) {
        if (daysSinceLastPaid > 60) {
          score += 10;
          reasons.push(`Tidak bayar ${daysSinceLastPaid} hari`);
        } else if (daysSinceLastPaid > 45) {
          score += 5;
        }
      } else if (paidInvoices.length === 0 && tenureDays > 30) {
        score += 10;
        reasons.push('Belum pernah membayar tagihan');
      }
      if (tenureDays < 30) {
        score += 5;
        reasons.push('Pelanggan baru (<1 bulan)');
      }

      score = Math.min(100, score);
      if (score < 40) reasons.length = 0; // risiko rendah — tidak perlu daftar alasan

      items.push({
        subscriptionId: sub.id,
        username: sub.username,
        customer: {
          id: sub.user.id,
          username: sub.user.username,
          fullName: sub.user.fullName,
          phone: sub.user.phone,
        },
        profileName: sub.profile.name,
        status: sub.status,
        dueDate: sub.dueDate.toISOString(),
        daysOverdue,
        unpaidCount: unpaid.length,
        unpaidAmount,
        latePaymentCount: latePays.length,
        avgLateDays: Math.round(avgLateDays),
        daysSinceLastPaid,
        tenureDays,
        score,
        riskLevel: levelOf(score),
        reasons,
      });
    }

    items.sort((a, b) => b.score - a.score);
    const summary = {
      total: items.length,
      tinggi: items.filter((i) => i.riskLevel === 'TINGGI').length,
      sedang: items.filter((i) => i.riskLevel === 'SEDANG').length,
      rendah: items.filter((i) => i.riskLevel === 'RENDAH').length,
      // pendapatan bulanan yang berisiko hilang (langganan SEDANG+TINGGI)
      revenueAtRisk: items
        .filter((i) => i.riskLevel !== 'RENDAH')
        .reduce((s, i) => s + i.unpaidAmount, 0),
    };
    return { items, summary };
  },

  /** Narasi AI dari temuan — fail-safe (null bila AI mati) */
  async narrate(items: ChurnItem[], summary: { tinggi: number; sedang: number; revenueAtRisk: number }): Promise<string | null> {
    const aiEnabled = await settingsService.getAll().then((s) => s.aiEnabled === true);
    if (!aiEnabled) return null;
    const risky = items.filter((i) => i.riskLevel !== 'RENDAH');
    if (risky.length === 0) return null;
    try {
      return await aiChat(
        [
          {
            role: 'system',
            content:
              'Kamu konsreten retensi pelanggan ISP. Dari data risiko churn berikut, tulis ringkasan Bahasa Indonesia untuk admin: pola umum pelanggan berisiko, risiko pendapatan, dan 2-3 strategi retensi konkret (mis. promo perpanjangan, reminder WA, penawaran downgrade paket). Maksimal 700 karakter, jangan mengarang angka.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              ringkasan: summary,
              pelangganBerisiko: risky.slice(0, 15).map((i) => ({
                pelanggan: i.customer.fullName || i.customer.username,
                akun: i.username,
                paket: i.profileName,
                skor: i.score,
                level: i.riskLevel,
                alasan: i.reasons,
                tertunggak: i.unpaidAmount,
              })),
            }),
          },
        ],
        600
      );
    } catch {
      return null;
    }
  },

  /** Cron mingguan (Senin 07:45): alert WA daftar risiko tinggi */
  async weeklyCheck(): Promise<void> {
    try {
      const { items, summary } = await this.compute();
      const high = items.filter((i) => i.riskLevel === 'TINGGI');
      logger.info({ tinggi: summary.tinggi, sedang: summary.sedang }, '[churn] perhitungan mingguan selesai');
      if (high.length === 0) return;

      const phone = await settingsService.getString('businessPhone');
      if (!phone) return;
      const lines = high
        .slice(0, 5)
        .map((i) => `• ${i.customer.fullName || i.customer.username} (${i.username}) — skor ${i.score}, tertunggak Rp${i.unpaidAmount.toLocaleString('id-ID')}`);
      await wahaService
        .sendToPhone(
          phone,
          `📉 *Prediksi Churn Mingguan*\n\n${high.length} pelanggan berisiko TINGGI berhenti:\n\n${lines.join('\n')}\n\nTotal tertunggak kelompok berisiko: Rp${summary.revenueAtRisk.toLocaleString('id-ID')}\n\nTawarkan promo perpanjangan via menu Prediksi Churn.`
        )
        .catch(() => {});
    } catch (err) {
      logger.warn({ err }, '[churn] cron mingguan gagal');
    }
  },

  /** Kirim WA penawaran retensi ke pelanggan berisiko */
  async sendRetentionOffer(subscriptionId: string, promoText?: string): Promise<boolean> {
    const sub = await prisma.pppoeSubscription.findUnique({
      where: { id: subscriptionId },
      include: {
        user: { select: { username: true, fullName: true, phone: true } },
        profile: { select: { name: true, price: true } },
      },
    });
    if (!sub) return false;
    if (!sub.user.phone) return false;

    const appName = await settingsService.getString('appName');
    const price = Number(sub.profile.price).toLocaleString('id-ID');
    const message =
      promoText?.trim() ||
      `Halo ${sub.user.fullName || sub.user.username}! 👋\n\nKami merindukan Anda! Langganan *${sub.profile.name}* (${sub.username}) Anda menunggu perpanjangan.\n\nPerpanjang sekarang ${price}/bulan agar internet rumah tetap lancar. Ada kendala? Balas pesan ini — kami siap bantu, ada *penawaran khusus* untuk Anda! 🎁\n\n— ${appName}`;
    return wahaService.sendToPhone(sub.user.phone, message);
  },
};
