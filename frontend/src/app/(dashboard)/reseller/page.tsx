'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { useAuthStore } from '@/store/auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { formatRupiah } from '@/lib/utils';
import { QuickActions } from '@/components/shared/QuickActions';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { InfoList } from '@/components/shared/InfoList';
import { Wallet, Ticket, TrendingUp, PiggyBank, ShoppingBag, BadgeCheck, Trophy } from 'lucide-react';

export default function ResellerDashboard() {
  useProtectedRoute(['RESELLER']);
  const { user } = useAuthStore();

  // Statistik nyata milik reseller
  const { data: myStats } = useQuery({
    queryKey: ['my-stats'],
    queryFn: async () => {
      const res = await api.get('/stats/me');
      return res.data.data as {
        vouchersBought: number;
        vouchersSold: number;
        totalSpent: number;
        totalTopup: number;
        monthRevenue: number;
        rank: number | null;
        rankOf: number | null;
        rankLabel: string;
      };
    },
    staleTime: 60_000,
  });

  const stats = [
    {
      label: 'Pendapatan Bulan Ini',
      value: formatRupiah(myStats?.monthRevenue ?? 0),
      icon: PiggyBank,
      iconBg: 'bg-emerald-100 dark:bg-emerald-900/30',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Total Top Up Saldo',
      value: formatRupiah(myStats?.totalTopup ?? 0),
      icon: Wallet,
      iconBg: 'bg-blue-100 dark:bg-blue-900/30',
      iconColor: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Total Belanja Voucher',
      value: formatRupiah(myStats?.totalSpent ?? 0),
      icon: ShoppingBag,
      iconBg: 'bg-purple-100 dark:bg-purple-900/30',
      iconColor: 'text-purple-600 dark:text-purple-400',
    },
    {
      label: 'Total Voucher Dibeli',
      value: String(myStats?.vouchersBought ?? 0),
      icon: Ticket,
      iconBg: 'bg-orange-100 dark:bg-orange-900/30',
      iconColor: 'text-orange-600 dark:text-orange-400',
    },
    {
      label: 'Total Voucher Terjual',
      value: String(myStats?.vouchersSold ?? 0),
      icon: BadgeCheck,
      iconBg: 'bg-green-100 dark:bg-green-900/30',
      iconColor: 'text-green-600 dark:text-green-400',
    },
  ];

  return (
    <>
      <Header title="Dashboard Reseller" description={`Halo, ${user?.fullName || user?.username}`} />
      <div className="p-6 space-y-6 max-w-7xl mx-auto">

        {/* Kartu Saldo Utama */}
        <Card className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-0 shadow-lg relative overflow-hidden">
          <div className="absolute right-0 top-0 opacity-10 transform translate-x-1/4 -translate-y-1/4">
            <Wallet className="w-64 h-64" />
          </div>
          <CardContent className="p-6 md:p-8 relative z-10">
            <p className="text-sm md:text-base opacity-90 font-medium mb-1">Saldo Anda Saat Ini</p>
            <p className="text-3xl md:text-5xl font-bold tracking-tight">
              {formatRupiah(user?.balance || 0)}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              {myStats?.rank != null && (
                <span className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur px-3 py-1.5 rounded-full text-sm font-semibold">
                  <Trophy className="w-4 h-4 text-yellow-300" />
                  Peringkat #{myStats.rank} {myStats.rankLabel}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur px-3 py-1.5 rounded-full text-sm">
                <BadgeCheck className="w-4 h-4 text-yellow-300" />
                {myStats?.vouchersSold ?? 0} voucher terjual
              </span>
            </div>
            <p className="text-sm mt-4 opacity-80">
              Gunakan saldo ini untuk membeli voucher dengan harga khusus reseller.
            </p>
          </CardContent>
        </Card>

        {/* Grid Statistik (5 kartu sejajar) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 md:gap-4">
          {stats.map((stat) => (
            <Card key={stat.label}>
              <CardContent className="p-3 md:p-5">
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-[9px] md:text-xs text-muted-foreground leading-snug">{stat.label}</p>
                    <p className="text-sm md:text-lg font-bold mt-1 whitespace-nowrap">{stat.value}</p>
                  </div>
                  <div className={`w-9 h-9 md:w-11 md:h-11 rounded-lg flex items-center justify-center shrink-0 ${stat.iconBg}`}>
                    <stat.icon className={`w-4 h-4 md:w-5 md:h-5 ${stat.iconColor}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Menu Akses Cepat — setelah statistik */}
        <QuickActions />

        {/* Info & Pengumuman dari admin */}
        <InfoList />

        {/* Info Tambahan */}
        <Card>
          <CardHeader>
            <CardTitle>Informasi Reseller</CardTitle>
            <CardDescription>Keuntungan menjadi reseller di platform kami</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground text-sm">
              <li>Dapatkan harga khusus yang lebih murah untuk setiap pembelian voucher.</li>
              <li>Bisa melakukan Top Up saldo via QRIS atau Tunai.</li>
              <li>Transaksi tercatat rapi dan bisa diunduh sebagai laporan.</li>
            </ul>
          </CardContent>
        </Card>

      </div>
    </>
  );
}
