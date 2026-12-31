import { settingsService } from './settings.service';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

/**
 * Layanan AI provider-agnostic: mendukung API kompatibel OpenAI
 * (/chat/completions) dan Anthropic (/v1/messages) dengan base URL
 * & API key yang diatur admin lewat Pengaturan.
 *
 * Semua panggilan fail-safe dan TIDAK PERNAH menjalankan aksi destruktif —
 * copilot hanya boleh membaca data (read-only tools).
 */

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

async function getConfig() {
  const cfg = await settingsService.getAll();
  return {
    enabled: cfg.aiEnabled === true,
    provider: String(cfg.aiProvider || 'openai') as 'openai' | 'anthropic',
    baseUrl: String(cfg.aiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, ''),
    apiKey: String(cfg.aiApiKey || ''),
    model: String(cfg.aiModel || 'gpt-4o-mini'),
  };
}

function buildUrl(base: string, path: string): string {
  // base biasanya sudah berakhiran /v1 (OpenAI) — jika belum, tambahkan
  const b = base.endsWith('/v1') ? base : `${base}/v1`;
  return `${b}${path}`;
}

/** Panggil LLM dengan daftar pesan — mengembalikan teks jawaban */
export async function aiChat(messages: ChatMessage[], maxTokens = 800): Promise<string> {
  const cfg = await getConfig();
  if (!cfg.enabled) throw new AppError('Fitur AI belum diaktifkan di Pengaturan', 400);
  if (!cfg.apiKey) throw new AppError('API Key AI belum diisi di Pengaturan', 400);

  if (cfg.provider === 'anthropic') {
    // Anthropic: system terpisah dari messages
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const rest = messages.filter((m) => m.role !== 'system');
    const res = await fetch(buildUrl(cfg.baseUrl, '/messages'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        ...(system ? { system } : {}),
        messages: rest,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      logger.error({ status: res.status, body: body.slice(0, 200) }, 'AI (anthropic) gagal');
      throw new AppError(`AI provider error (${res.status}). Periksa URL/model/API key.`, 502);
    }
    const json: any = await res.json();
    const text = (json.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
    if (!text) throw new AppError('AI tidak mengembalikan jawaban', 502);
    return text;
  }

  // OpenAI-compatible
  const res = await fetch(buildUrl(cfg.baseUrl, '/chat/completions'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      max_tokens: maxTokens,
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    logger.error({ status: res.status, body: body.slice(0, 200) }, 'AI (openai) gagal');
    throw new AppError(`AI provider error (${res.status}). Periksa URL/model/API key.`, 502);
  }
  const json: any = await res.json();
  const text = json?.choices?.[0]?.message?.content;
  if (!text) throw new AppError('AI tidak mengembalikan jawaban', 502);
  return text;
}

// ===== Data read-only untuk copilot & ringkasan =====

export async function gatherDashboardData() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const yesterday = new Date(startOfToday);
  yesterday.setDate(yesterday.getDate() - 1);

  const [todayAgg, yesterdayAgg, voucherAvailable, pppoeActive, pendingCash, totalUsers, unpaidInvoices] =
    await Promise.all([
      prisma.transaction.aggregate({
        where: { status: { in: ['PAID', 'PAID_LATE'] }, paidAt: { gte: startOfToday } },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.transaction.aggregate({
        where: {
          status: { in: ['PAID', 'PAID_LATE'] },
          paidAt: { gte: yesterday, lt: startOfToday },
        },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.voucherCode.count({ where: { status: 'AVAILABLE', isOffline: false } }),
      prisma.pppoeSubscription.count({ where: { status: 'ACTIVE' } }),
      prisma.transaction.count({ where: { paymentMethod: 'CASH', status: 'PENDING' } }),
      prisma.user.count(),
      prisma.pppoeInvoice.findMany({
        where: { status: 'PENDING' },
        select: { amount: true, dueDate: true },
        take: 50,
      }),
    ]);

  return {
    revenueToday: Number(todayAgg._sum.finalAmount ?? 0),
    transactionsToday: todayAgg._count,
    revenueYesterday: Number(yesterdayAgg._sum.finalAmount ?? 0),
    transactionsYesterday: yesterdayAgg._count,
    voucherStockOnline: voucherAvailable,
    pppoeActive,
    pendingCashConfirmations: pendingCash,
    totalUsers,
    unpaidInvoices: {
      count: unpaidInvoices.length,
      total: unpaidInvoices.reduce((s, i) => s + Number(i.amount), 0),
    },
  };
}

// ===== Data laporan bulanan =====

export async function gatherMonthlyReport() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const [thisMonthAgg, prevMonthAgg, typeBreakdown, methodBreakdown, topResellers, invoiceStats, pppoeStats, userCount, usedVouchers] =
    await Promise.all([
      prisma.transaction.aggregate({
        where: { status: { in: ['PAID', 'PAID_LATE'] }, paidAt: { gte: monthStart } },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.transaction.aggregate({
        where: {
          status: { in: ['PAID', 'PAID_LATE'] },
          paidAt: { gte: prevMonthStart, lt: monthStart },
        },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.transaction.groupBy({
        by: ['type'],
        where: { status: { in: ['PAID', 'PAID_LATE'] }, paidAt: { gte: monthStart } },
        _sum: { finalAmount: true },
        _count: true,
      }),
      prisma.transaction.groupBy({
        by: ['paymentMethod'],
        where: { status: { in: ['PAID', 'PAID_LATE'] }, paidAt: { gte: monthStart } },
        _sum: { finalAmount: true },
      }),
      prisma.user.findMany({
        where: { role: 'RESELLER', isActive: true },
        select: { id: true, username: true, fullName: true, balance: true },
      }),
      prisma.pppoeInvoice.aggregate({
        where: { status: { in: ['PAID', 'PAID_LATE'] }, paidAt: { gte: monthStart } },
        _sum: { amount: true },
        _count: true,
      }),
      prisma.pppoeSubscription.findMany({
        where: { status: 'ACTIVE' },
        select: { username: true, dueDate: true, profile: { select: { name: true, price: true } } },
      }),
      prisma.user.count(),
      // Voucher terjual (USED) milik reseller - untuk komisi
      prisma.voucherCode.findMany({
        where: { status: 'USED', soldTo: { role: 'RESELLER' } },
        select: {
          soldToId: true, soldTo: { select: { username: true } },
          profile: { select: { priceCustomer: true, priceReseller: true } },
        },
      }),
    ]);

  const commissionMap = new Map<string, { username: string; commission: number; sold: number }>();
  for (const v of usedVouchers) {
    if (!v.soldToId || !v.soldTo) continue;
    const entry = commissionMap.get(v.soldToId) ?? { username: v.soldTo.username, commission: 0, sold: 0 };
    entry.commission += Math.max(0, Number(v.profile.priceCustomer) - Number(v.profile.priceReseller));
    entry.sold += 1;
    commissionMap.set(v.soldToId, entry);
  }

  const topResellersRanked = topResellers
    .map((r) => {
      const c = commissionMap.get(r.id);
      return {
        id: r.id,
        username: r.username,
        fullName: r.fullName,
        balance: Number(r.balance),
        commission: c?.commission ?? 0,
        sold: c?.sold ?? 0,
      };
    })
    .sort((a, b) => b.commission - a.commission)
    .slice(0, 5);

  return {
    periode: monthStart.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
    revenueThisMonth: Number(thisMonthAgg._sum.finalAmount ?? 0),
    transactionsThisMonth: thisMonthAgg._count,
    revenuePrevMonth: Number(prevMonthAgg._sum.finalAmount ?? 0),
    transactionsPrevMonth: prevMonthAgg._count,
    byType: typeBreakdown.map((t) => ({ type: t.type, revenue: Number(t._sum.finalAmount ?? 0), count: t._count })),
    byMethod: methodBreakdown.map((m) => ({ method: m.paymentMethod, revenue: Number(m._sum.finalAmount ?? 0) })),
    invoiceRevenue: Number(invoiceStats._sum.amount ?? 0),
    invoicePaidCount: invoiceStats._count,
    pppoeActive: pppoeStats.length,
    pppoeMonthlyValue: pppoeStats.reduce((s, p) => s + Number(p.profile.price), 0),
    totalUsers: userCount,
    topResellers: topResellersRanked,
  };
}

// ===== Tools read-only untuk copilot =====

export interface AiTool {
  name: string;
  description: string;
  args?: Record<string, string>;
  run: (args: any) => Promise<unknown>;
}

export const aiTools: AiTool[] = [
  {
    name: 'get_dashboard_stats',
    description: 'Statistik hari ini & kemarin: pendapatan, transaksi, stok voucher, PPPoE aktif, konfirmasi tunai tertunda, total user, tagihan belum bayar.',
    run: async () => gatherDashboardData(),
  },
  {
    name: 'get_revenue_series',
    description: 'Deret pendapatan per hari.',
    args: { days: 'jumlah hari (1-90), default 14' },
    run: async (args: any) => {
      const days = Math.min(90, Math.max(1, Number(args?.days) || 14));
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      from.setDate(from.getDate() - (days - 1));
      const rows = await prisma.transaction.findMany({
        where: { status: { in: ['PAID', 'PAID_LATE'] }, paidAt: { gte: from } },
        select: { finalAmount: true, paidAt: true },
      });
      const map = new Map<string, number>();
      for (let i = 0; i < days; i++) {
        const d = new Date(from);
        d.setDate(d.getDate() + i);
        map.set(d.toISOString().slice(0, 10), 0);
      }
      for (const r of rows) {
        const k = (r.paidAt ?? new Date()).toISOString().slice(0, 10);
        if (map.has(k)) map.set(k, (map.get(k) ?? 0) + Number(r.finalAmount));
      }
      return Array.from(map.entries()).map(([date, revenue]) => ({ date, revenue }));
    },
  },
  {
    name: 'get_voucher_stock',
    description: 'Stok voucher tersedia (online) per paket.',
    run: async () => {
      const profiles = await prisma.voucherProfile.findMany({ where: { isActive: true } });
      return Promise.all(
        profiles.map(async (p) => ({
          name: p.name,
          priceCustomer: Number(p.priceCustomer),
          priceReseller: Number(p.priceReseller),
          stock: await prisma.voucherCode.count({
            where: { profileId: p.id, status: 'AVAILABLE', isOffline: false },
          }),
        }))
      );
    },
  },
  {
    name: 'find_user',
    description: 'Cari data user berdasarkan username (saldo, role, status, langganan PPPoE-nya).',
    args: { username: 'username user' },
    run: async (args: any) => {
      const username = String(args?.username ?? '').trim();
      const user = await prisma.user.findUnique({
        where: { username },
        select: {
          username: true, fullName: true, role: true, balance: true, isActive: true,
          createdAt: true, phone: true,
        },
      });
      if (!user) return { found: false };
      const subs = await prisma.pppoeSubscription.findMany({
        where: { userId: (await prisma.user.findUnique({ where: { username }, select: { id: true } }))!.id },
        select: { username: true, status: true, dueDate: true },
      });
      return { found: true, ...user, pppoeSubscriptions: subs };
    },
  },
  {
    name: 'get_unpaid_invoices',
    description: 'Daftar tagihan PPPoE belum bayar (pelanggan, nominal, jatuh tempo).',
    run: async () => {
      const rows = await prisma.pppoeInvoice.findMany({
        where: { status: 'PENDING' },
        orderBy: { dueDate: 'asc' },
        take: 20,
        include: {
          user: { select: { username: true } },
          subscription: { select: { username: true } },
        },
      });
      return rows.map((i) => ({
        pelanggan: i.user.username,
        akun: i.subscription.username,
        nominal: Number(i.amount),
        jatuhTempo: i.dueDate,
      }));
    },
  },
  {
    name: 'get_recent_audit',
    description: 'Aksi admin terakhir (dari audit log).',
    args: { limit: 'jumlah (1-20), default 10' },
    run: async (args: any) => {
      const limit = Math.min(20, Math.max(1, Number(args?.limit) || 10));
      return prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: { username: true, action: true, createdAt: true },
      });
    },
  },
];

export function findTool(name: string): AiTool | undefined {
  return aiTools.find((t) => t.name === name);
}
