'use client';

import { useQuery } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { QuickActions } from '@/components/shared/QuickActions';
import { CardListSkeleton, TableSkeleton } from '@/components/shared/LoadingSkeletons';
import { api } from '@/lib/api';
import { formatRupiah, formatDateTime } from '@/lib/utils';
import {
  Ticket, Network, Wallet, Users, TrendingUp, AlertTriangle,
  ArrowUpRight, Receipt,
} from 'lucide-react';

interface DashboardStats {
  voucherAvailable: number;
  pppoeActive: number;
  pendingCash: number;
  totalUsers: number;
  activeResellers: number;
  revenueToday: number;
  transactionsToday: number;
  recentTransactions: Array<{
    id: string;
    referenceId: string;
    type: string;
    paymentMethod: string;
    finalAmount: string;
    status: string;
    createdAt: string;
    user: { username: string; fullName: string | null };
  }>;
  lowStockProfiles?: Array<{ name: string; stock: number }>;
}

const typeLabel: Record<string, string> = {
  VOUCHER: 'Pembelian Voucher',
  TOPUP: 'Top Up Saldo',
  PPPOE_NEW: 'Aktivasi PPPoE',
  PPPOE_RENEWAL: 'Perpanjangan PPPoE',
};

export default function AdminDashboard() {
  useProtectedRoute(['ADMIN']);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const res = await api.get('/admin/stats/dashboard');
      return res.data.data as DashboardStats;
    },
    refetchInterval: 30_000,
  });

  if (isLoading || !data) {
    return (
      <>
        <Header title="Dashboard Admin" description="Selamat datang di panel administrasi" />
        <div className="p-6 space-y-8 max-w-7xl mx-auto">
          <CardListSkeleton count={4} />
          <TableSkeleton rows={5} columns={5} />
        </div>
      </>
    );
  }

  const stats = [
    { label: 'Stok Voucher', value: data.voucherAvailable.toLocaleString('id-ID'), icon: Ticket, bg: 'bg-blue-500', blobColor: 'bg-blue-500' },
    { label: 'PPPoE Aktif', value: data.pppoeActive.toLocaleString('id-ID'), icon: Network, bg: 'bg-green-500', blobColor: 'bg-green-500' },
    { label: 'Tunai Tertunda', value: data.pendingCash.toLocaleString('id-ID'), icon: Wallet, bg: 'bg-orange-500', blobColor: 'bg-orange-500' },
    { label: 'Total Pengguna', value: data.totalUsers.toLocaleString('id-ID'), icon: Users, bg: 'bg-purple-500', blobColor: 'bg-purple-500' },
  ];

  return (
    <>
      <Header title="Dashboard Admin" description="Ringkasan operasional jaringan Anda hari ini" />

      <div className="p-6 space-y-8 max-w-7xl mx-auto">

        {/* R2: peringatan stok menipis */}
        {!!data.lowStockProfiles?.length && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center gap-2 text-sm text-foreground">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="flex-1 min-w-[10rem]">
              Stok menipis: {data.lowStockProfiles.map((p) => `${p.name} (${p.stock})`).join(', ')}
            </span>
            <a href="/admin/vouchers" className="text-xs font-semibold text-blue-600 hover:underline shrink-0">
              Generate Batch →
            </a>
          </div>
        )}

        {/* Pendapatan hari ini */}
        <Card className="relative overflow-hidden border-0 bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg">
          <CardContent className="p-6 md:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6 relative z-10">
            <div className="space-y-2">
              <p className="text-white/90 font-medium flex items-center gap-2">
                <TrendingUp className="w-4 h-4" /> Pendapatan Hari Ini
              </p>
              <h2 className="text-4xl font-bold tracking-tight">{formatRupiah(data.revenueToday)}</h2>
              <p className="text-white/90 text-sm">
                {data.transactionsToday} transaksi lunas · {data.activeResellers} reseller aktif
              </p>
            </div>
            <div className="flex items-center gap-3 md:flex-col md:items-end">
              <div className="bg-white/15 backdrop-blur rounded-xl px-5 py-4 text-center">
                <p className="text-xs text-white/80 uppercase tracking-wide">Transaksi Hari Ini</p>
                <p className="text-2xl font-bold">{data.transactionsToday}</p>
              </div>
            </div>
          </CardContent>
          <div className="absolute -right-10 -top-10 w-56 h-56 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute -left-14 -bottom-16 w-64 h-64 rounded-full bg-indigo-400/20 blur-3xl" />
        </Card>

        {/* Stat cards */}
        <section>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
            {stats.map((stat) => (
              <Card
                key={stat.label}
                className="relative overflow-hidden border shadow-sm hover:shadow-md transition-all duration-300 group"
              >
                <CardContent className="p-3 sm:p-5 flex flex-col justify-between gap-1.5 sm:gap-2 h-full min-h-[100px] sm:min-h-0 relative z-10">
                  <div className="flex items-center justify-center sm:justify-between gap-2.5">
                    <div className={`w-11 h-11 sm:w-11 sm:h-11 rounded-xl sm:rounded-lg flex items-center justify-center shadow-lg shrink-0 ${stat.bg}`}>
                      <stat.icon className="w-5 h-5 text-white" />
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-bold tracking-tight">{stat.value}</h3>
                  </div>
                  <p className="text-[9px] sm:text-sm font-medium text-muted-foreground leading-tight line-clamp-2 text-center sm:text-left">{stat.label}</p>
                  <div className={`absolute -right-6 -bottom-6 w-32 h-32 rounded-full opacity-10 blur-2xl group-hover:opacity-20 transition-opacity duration-500 ${stat.blobColor}`} />
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <QuickActions />

        {/* Transaksi terbaru */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xl font-bold">Transaksi Terbaru</CardTitle>
              <a href="/admin/transactions" className="text-sm text-blue-600 hover:underline font-medium inline-flex items-center gap-1">
                Lihat Semua <ArrowUpRight className="w-4 h-4" />
              </a>
            </div>
          </CardHeader>
          <CardContent>
            {data.recentTransactions.length === 0 ? (
              <div className="flex flex-col items-center py-10 text-muted-foreground">
                <Receipt className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm">Belum ada transaksi.</p>
              </div>
            ) : (
              <div>
                {data.recentTransactions.map((trx) => (
                  <div key={trx.id} className="flex items-center justify-between gap-4 py-3 border-b last:border-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                        <Receipt className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {typeLabel[trx.type] ?? trx.type}
                          <span className="text-muted-foreground font-normal"> · {trx.user.username}</span>
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {formatDateTime(trx.createdAt)} · {trx.paymentMethod}
                        </p>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-semibold">{formatRupiah(trx.finalAmount)}</p>
                      <StatusBadge status={trx.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case 'PAID':
    case 'PAID_LATE':
      return <Badge className="bg-green-500 mt-0.5">Lunas</Badge>;
    case 'PENDING':
      return <Badge variant="outline" className="text-orange-500 border-orange-500 mt-0.5">Menunggu</Badge>;
    case 'EXPIRED':
      return <Badge variant="secondary" className="mt-0.5">Kadaluarsa</Badge>;
    case 'CANCELLED':
    case 'FAILED':
      return <Badge variant="destructive" className="mt-0.5">Gagal</Badge>;
    default:
      return <Badge variant="outline" className="mt-0.5">{status}</Badge>;
  }
}
