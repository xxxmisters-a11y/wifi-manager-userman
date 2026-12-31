'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { useAuthStore } from '@/store/auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { QuickActions } from '@/components/shared/QuickActions';
import { InfoList } from '@/components/shared/InfoList';
import { useAppName } from '@/hooks/useAppName';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { Wifi, Ticket, ShieldCheck, Clock } from 'lucide-react';

export default function CustomerDashboard() {
  useProtectedRoute(['CUSTOMER']);
  const { user } = useAuthStore();
  const appName = useAppName();

  // Statistik nyata milik user
  const { data: myStats } = useQuery({
    queryKey: ['my-stats'],
    queryFn: async () => {
      const res = await api.get('/stats/me');
      return res.data.data as {
        vouchersBought: number;
        activePppoe: number;
        totalSpent: number;
      };
    },
    staleTime: 60_000,
  });

  const stats = [
    {
      label: 'Voucher Terbeli', value: String(myStats?.vouchersBought ?? 0), icon: Ticket,
      iconBg: 'bg-blue-100 dark:bg-blue-900/30', iconColor: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Langganan PPPoE Aktif', value: myStats?.activePppoe ? `${myStats.activePppoe} Aktif` : 'Tidak Ada', icon: Wifi,
      iconBg: 'bg-orange-100 dark:bg-orange-900/30', iconColor: 'text-orange-600 dark:text-orange-400',
    },
    {
      label: 'Total Belanja', value: formatRupiah(myStats?.totalSpent ?? 0), icon: ShieldCheck,
      iconBg: 'bg-green-100 dark:bg-green-900/30', iconColor: 'text-green-600 dark:text-green-400',
    },
  ];

  return (
    <>
      <Header title="Dashboard Customer" description={`Halo, ${user?.fullName || user?.username}`} />
      <div className="p-6 space-y-6 max-w-7xl mx-auto">
        
        {/* Banner Sambutan */}
        <Card className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-0 shadow-lg relative overflow-hidden">
          <div className="absolute right-0 top-0 opacity-10 transform translate-x-1/4 -translate-y-1/4">
            <ShieldCheck className="w-64 h-64" />
          </div>
          <CardContent className="p-6 md:p-8 relative z-10">
            <h2 className="text-2xl md:text-3xl font-bold mb-2">Selamat Datang di {appName}, {user?.fullName?.split(' ')[0] || user?.username}!</h2>
            <p className="text-emerald-50 text-sm md:text-base max-w-xl">
              Nikmati koneksi internet cepat dan stabil. Beli voucher hotspot atau kelola langganan PPPoE Anda dengan mudah di sini.
            </p>
          </CardContent>
        </Card>

        {/* Menu Akses Cepat */}
        <QuickActions />

        {/* Grid Statistik */}
        <div className="grid grid-cols-3 gap-2.5 md:gap-4">
          {stats.map((stat, idx) => (
            <Card key={idx}>
              <CardContent className="p-2.5 md:p-6">
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-[9px] md:text-sm text-muted-foreground leading-tight">{stat.label}</p>
                    <p className="text-base md:text-2xl font-bold mt-1">{stat.value}</p>
                  </div>
                  <div className={`w-9 h-9 md:w-12 md:h-12 rounded-lg flex items-center justify-center shrink-0 ${stat.iconBg}`}>
                    <stat.icon className={`w-4 h-4 md:w-6 md:h-6 ${stat.iconColor}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Info & Pengumuman dari admin */}
        <InfoList />

        {/* Info Bantuan */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-primary" /> Butuh Bantuan?
            </CardTitle>
            <CardDescription>Hubungi layanan pelanggan kami jika mengalami kendala.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-sm">
              Layanan Pelanggan: <strong>0812-3456-7890</strong> (Setiap hari, 08.00 - 22.00 WIB)
            </p>
          </CardContent>
        </Card>
        
      </div>
    </>
  );
}