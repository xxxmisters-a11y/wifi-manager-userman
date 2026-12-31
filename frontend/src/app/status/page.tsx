'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2, Wifi, Database, CreditCard, Router, Activity } from 'lucide-react';

interface AppStatus {
  appName: string;
  version: string;
  services: { database: string; gopay: string; mikrotik: string };
}

function Dot({ ok, warn }: { ok: boolean; warn?: boolean }) {
  const color = ok ? 'bg-green-500' : warn ? 'bg-amber-500' : 'bg-red-500';
  const pulse = ok ? '' : 'animate-pulse';
  return <span className={`inline-block w-2.5 h-2.5 rounded-full ${color} ${pulse} mr-2 shrink-0`} />;
}

/** R4 — Halaman status layanan publik (tanpa login); dipanggil dari /settings/app-status */
export default function PublicStatusPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public-app-status'],
    queryFn: async () => {
      const res = await api.get('/settings/app-status');
      return res.data.data as AppStatus;
    },
    refetchInterval: 60_000,
  });

  const services = [
    { icon: Wifi, label: 'Hotspot & WiFi', ok: data ? data.services.mikrotik === 'connected' : false },
    { icon: CreditCard, label: 'Pembayaran QRIS', ok: data ? data.services.gopay === 'valid' : false, warn: data?.services.gopay === 'unknown' },
    { icon: Database, label: 'Sistem (Database)', ok: data ? data.services.database === 'connected' : false },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center mx-auto mb-3">
            <Activity className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">
            Status Layanan {data?.appName ?? ''}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Informasi real-time — diperbarui otomatis setiap menit.
          </p>
        </div>

        <Card className="border shadow-lg">
          <CardContent className="p-2">
            {isLoading ? (
              <div className="flex justify-center p-10">
                <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
              </div>
            ) : (
              <div className="divide-y">
                {services.map((s) => (
                  <div key={s.label} className="flex items-center gap-3 px-4 py-3.5">
                    <s.icon className="w-5 h-5 text-muted-foreground" />
                    <span className="text-sm font-medium text-foreground flex-1">{s.label}</span>
                    {data && (
                      <span className="text-xs font-semibold text-muted-foreground flex items-center">
                        <Dot ok={s.ok} warn={s.warn} />
                        {s.ok ? 'Normal' : s.warn ? 'Diperiksa' : 'Gangguan'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {data && (
          <p className="text-center text-xs text-muted-foreground">
            {data.appName} v{data.version} · halaman status publik
          </p>
        )}
      </div>
    </div>
  );
}
