'use client';

import { useQuery } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, Wifi, UserCircle, Clock, RefreshCcw } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';

interface ActiveVoucherSession {
  sessionId: string;
  code: string;
  profileName: string;
  profileValidity: string;
  price: string;
  status: string;
  buyer: { username: string; fullName: string | null; phone: string | null } | null;
  soldAt: string | null;
  address: string;
  mac: string | null;
  uptime: string;
  sessionTimeLeft: string | null;
  startedAt: string | null;
}

export default function VoucherUsagePage() {
  useProtectedRoute(['ADMIN']);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['voucher-usage'],
    queryFn: async () => {
      const res = await api.get('/vouchers/active-usage');
      return res.data.data as ActiveVoucherSession[];
    },
    refetchInterval: 15_000,
    retry: 1,
  });

  const sessions = data ?? [];

  return (
    <>
      <Header title="Voucher Digunakan" description="Voucher yang sedang online di hotspot" />
      <div className="p-6 space-y-4 max-w-7xl mx-auto">
        {/* Ringkasan */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="border shadow-sm">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Sedang Online</p>
                <p className="text-3xl font-bold text-foreground mt-1">{sessions.length}</p>
                <p className="text-xs text-muted-foreground mt-1">voucher aktif dipakai sekarang</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-green-500/10 flex items-center justify-center">
                <Wifi className="w-6 h-6 text-green-600" />
              </div>
            </CardContent>
          </Card>
          <Card className="border shadow-sm md:col-span-2">
            <CardContent className="p-5">
              <p className="text-sm text-muted-foreground mb-2">Per profil</p>
              <div className="flex flex-wrap gap-2">
                {sessions.length === 0 && <span className="text-sm text-muted-foreground">—</span>}
                {Object.entries(
                  sessions.reduce<Record<string, number>>((acc, s) => {
                    acc[s.profileName] = (acc[s.profileName] ?? 0) + 1;
                    return acc;
                  }, {})
                ).map(([name, count]) => (
                  <Badge key={name} variant="outline" className="text-xs py-1">
                    {name}: {count}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-4">
                <button
                  onClick={() => refetch()}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RefreshCcw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                  Muat ulang (otomatis tiap 15 detik)
                </button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabel */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Sesi Aktif</CardTitle>
            <CardDescription>
              Dari sesi User Manager router yang cocok dengan kode voucher terdaftar.
              Status voucher otomatis menjadi Digunakan setelah dipakai (sinkron tiap 15 menit).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <TableSkeleton rows={6} columns={5} />
            ) : sessions.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-muted-foreground">
                <Wifi className="w-12 h-12 mb-3 opacity-25" />
                <p className="font-medium text-foreground">Tidak ada voucher yang sedang online</p>
                <p className="text-sm mt-1">Sesi voucher akan muncul di sini saat pelanggan mulai memakai kodenya.</p>
              </div>
            ) : (
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Kode Voucher</TableHead>
                      <TableHead>Profil</TableHead>
                      <TableHead>Dibeli Oleh</TableHead>
                      <TableHead>Perangkat</TableHead>
                      <TableHead>Durasi Online</TableHead>
                      <TableHead>Sisa Waktu</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sessions.map((s) => (
                      <TableRow key={s.sessionId}>
                        <TableCell>
                          <span className="font-mono font-bold text-foreground tracking-wider">
                            {s.code.length === 8 ? `${s.code.slice(0, 4)}-${s.code.slice(4)}` : s.code}
                          </span>
                          <div className="text-xs text-muted-foreground">
                            {formatRupiah(s.price)} · dibeli {s.soldAt ? formatDate(s.soldAt) : '-'}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{s.profileName}</Badge>
                          <div className="text-xs text-muted-foreground mt-1">aktif {s.profileValidity}</div>
                        </TableCell>
                        <TableCell>
                          {s.buyer ? (
                            <div className="flex items-center gap-2">
                              <UserCircle className="w-7 h-7 text-muted-foreground" />
                              <div>
                                <div className="text-sm font-medium">{s.buyer.fullName || s.buyer.username}</div>
                                <div className="text-xs text-muted-foreground">@{s.buyer.username}</div>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Tidak tercatat</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-mono">
                          <div>{s.address || '—'}</div>
                          <div className="text-muted-foreground">{s.mac || '—'}</div>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1 text-sm font-medium text-green-600">
                            <Clock className="w-3.5 h-3.5" /> {s.uptime || '—'}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {s.sessionTimeLeft || 'Tanpa batas'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
