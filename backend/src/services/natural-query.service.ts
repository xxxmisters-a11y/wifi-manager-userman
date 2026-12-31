import { z } from 'zod';
import { aiChat } from './ai.service';
import { statsService } from './stats.service';
import { settingsService } from './settings.service';
import { AppError } from '../utils/AppError';

/**
 * Query bahasa natural untuk laporan (admin):
 * pertanyaan bebas → AI mengekstrak filter (periode/tipe/status) sebagai JSON →
 * query DETERMINISTIK ke database (bukan AI yang mengarang angka) →
 * AI merangkum hasil dengan angka nyata.
 */

const filterSchema = z.object({
  days: z.number().int().min(1).max(365).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  type: z.enum(['VOUCHER', 'TOPUP', 'PPPOE_NEW', 'PPPOE_RENEWAL']).optional(),
  status: z.enum(['PAID', 'PENDING', 'EXPIRED', 'PAID_LATE', 'CANCELED']).optional(),
});

const TYPE_LABEL: Record<string, string> = {
  VOUCHER: 'Voucher',
  TOPUP: 'Top Up',
  PPPOE_NEW: 'PPPoE Baru',
  PPPOE_RENEWAL: 'Perpanjangan PPPoE',
};

export const naturalQueryService = {
  async ask(question: string): Promise<{
    filters: Record<string, unknown>;
    answer: string;
    items: Array<Record<string, unknown>>;
    total: number;
    totalAmount: number;
  }> {
    const cfg = await settingsService.getAll();
    if (cfg.aiEnabled !== true) {
      throw new AppError('Fitur AI belum diaktifkan di Pengaturan', 403);
    }

    const today = new Date().toLocaleDateString('id-ID', { dateStyle: 'long' });

    // Langkah 1: AI mengekstrak filter dari pertanyaan (JSON murni)
    const raw = await aiChat(
      [
        {
          role: 'system',
          content: `Kamu ekstraktor filter laporan untuk aplikasi manajemen WiFi. Hari ini: ${today}.
Pertanyaan admin akan kamu jawab HANYA dengan JSON (tanpa teks lain) berisi filter:
{"days": <jumlah hari ke belakang>, "type": "VOUCHER|TOPUP|PPPOE_NEW|PPPOE_RENEWAL|null", "status": "PAID|PENDING|EXPIRED|PAID_LATE|null"}
Aturan:
- "minggu lalu"/"7 hari terakhir" → days: 7; "bulan ini" → days: 30; "hari ini" → days: 1; "30 hari" → days: 30.
- type WAJIB diisi jika ada kata kunci: "voucher" → "VOUCHER"; "top up"/"topup"/"saldo" → "TOPUP"; "pppoe"/"internet rumah" → "PPPOE_RENEWAL" (kalau bicara pembelian baru "pasang" → "PPPOE_NEW"); "perpanjangan" → "PPPOE_RENEWAL".
- status null jika tidak disebut (bila user bilang "lunas"/"terbayar" → PAID; "belum lunas"/"menggantung" → PENDING).
- Contoh: "transaksi voucher bulan ini" → {"days":30,"type":"VOUCHER","status":null}
Balas JSON SAJA.`,
        },
        { role: 'user', content: question },
      ],
      200
    );

    let filters: z.infer<typeof filterSchema> = {};
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        filters = filterSchema.parse(JSON.parse(match[0]));
      } catch {
        // filter tak valid → pakai default (tanpa filter, 30 hari)
        filters = { days: 30 };
      }
    } else {
      filters = { days: 30 };
    }

    // Fallback deterministik: kata kunci tipe/status langsung dari pertanyaan.
    // Lebih andal daripada mengandalkan ekstraksi model semata.
    const q = question.toLowerCase();
    if (!filters.type) {
      if (q.includes('voucher')) filters.type = 'VOUCHER';
      else if (q.includes('top up') || q.includes('topup') || q.includes('isi saldo')) filters.type = 'TOPUP';
      else if (q.includes('perpanjangan')) filters.type = 'PPPOE_RENEWAL';
      else if (q.includes('pasang') || q.includes('pppoe')) filters.type = 'PPPOE_RENEWAL';
    }
    if (!filters.status) {
      if (/lunas|terbayar|sudah bayar/.test(q)) filters.status = 'PAID';
      else if (/belum lunas|menggantung|belum bayar/.test(q)) filters.status = 'PENDING';
    }

    // Langkah 2: query deterministik — angka selalu dari database
    const from = filters.days ? new Date(Date.now() - filters.days * 86_400_000) : filters.from ? new Date(filters.from) : undefined;
    const to = filters.to ? new Date(`${filters.to}T23:59:59`) : undefined;
    const { items, summary } = await statsService.getReportTransactions({
      from,
      to,
      type: filters.type,
      status: filters.status,
    });

    const rows = items.slice(0, 25).map((t) => ({
      tanggal: t.createdAt.toISOString().slice(0, 16).replace('T', ' '),
      ref: t.referenceId,
      user: t.user?.username ?? '-',
      tipe: t.type,
      metode: t.paymentMethod,
      nominal: Number(t.finalAmount),
      status: t.status,
      voucher: t.voucherCode?.code ?? null,
    }));
    const totalAmount = items.reduce((s, t) => s + Number(t.finalAmount), 0);

    // Langkah 3: AI merangkum dengan angka nyata
    const filterLabel = [
      filters.days ? `${filters.days} hari terakhir` : filters.from ? `${filters.from} s/d ${filters.to ?? 'sekarang'}` : 'semua periode',
      filters.type ? `tipe ${TYPE_LABEL[filters.type] ?? filters.type}` : null,
      filters.status ? `status ${filters.status}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    let answer: string;
    try {
      answer = await aiChat(
        [
          {
            role: 'system',
            content:
              'Kamu asisten laporan ISP Bahasa Indonesia. Sampaikan jawaban singkat (maks 4 kalimat) dari DATA berikut: sebutkan jumlah transaksi, total nominal, dan 2-3 poin menonjol (tipe/metode terbanyak). Jangan mengarang angka di luar data.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              pertanyaan: question,
              filter: filterLabel,
              jumlahTransaksi: items.length,
              totalNominal: totalAmount,
              ringkasanPerTipeMetode: summary.map((s) => ({
                tipe: s.type,
                metode: s.paymentMethod,
                jumlah: s._count,
                total: Number(s._sum.finalAmount ?? 0),
              })),
              contohTransaksi: rows.slice(0, 10),
            }),
          },
        ],
        400
      );
    } catch {
      answer = `Ditemukan ${items.length} transaksi (${filterLabel || 'semua periode'}) dengan total Rp${totalAmount.toLocaleString('id-ID')}.`;
    }

    return {
      filters: { ...filters, label: filterLabel },
      answer,
      items: rows,
      total: items.length,
      totalAmount,
    };
  },
};
