'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldAlert, RefreshCcw, Smartphone, Sparkles, TicketX, Wallet, KeyRound } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';

interface Anomaly {
  code: string;
  profileName: string;
  macCount: number;
  macs: string[];
  lastUptime: string | null;
  status: string;
  buyer: { username: string; fullName: string | null; phone: string | null } | null;
}

interface Advanced {
  unusedSoldVouchers: {
    count: number;
    items: Array<{ code: string; profileName: string; buyer: string | null; soldAt: string }>;
  };
  suspiciousTopups: {
    pendingCash: Array<{ username: string; fullName: string | null; pendingCount: number; totalAmount: number }>;
    highVolume: Array<{ username: string; fullName: string | null; count: number; totalAmount: number }>;
  };
  failedLogins: {
    total: number;
    topIdentifiers: Array<{ identifier: string; count: number }>;
    topIps: Array<{ ip: string; count: number }>;
  };
}

function rupiah(n: number) {
  return `Rp ${n.toLocaleString('id-ID')}`;
}

export default function AdminAnomalies() {
  useProtectedRoute(['ADMIN']);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['anomalies'],
    queryFn: async () => {
      const res = await api.get('/admin/ai/anomalies');
      return res.data.data as {
        checkedCodes: number;
        activeSessions: number;
        anomalies: Anomaly[];
        advanced?: Advanced;
        aiAnalysis: string | null;
      };
    },
    refetchInterval: 120_000,
  });

  const anomalies = data?.anomalies ?? [];
  const advanced = data?.advanced;

  const askAi = async () => {
    setAiLoading(true);
    try {
      const res = await api.get('/admin/ai/anomalies');
      setAiText(res.data.data.aiAnalysis ?? 'AI tidak menghasilkan analisis — coba lagi.');
    } catch (err: any) {
      setAiText(err?.response?.data?.message || 'Gagal meminta analisis AI');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <>
      <Header title="Deteksi Penyalahgunaan" description="Voucher yang dipakai lebih dari 2 perangkat" />
      <div className="p-6 max-w-5xl mx-auto space-y-4">
        {/* Ringkasan */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Kode Diperiksa</p>
              <p className="text-xl font-bold mt-1">{data?.checkedCodes ?? 0}</p>
              <p className="text-[10px] text-muted-foreground">kode unik aktif di router</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Sesi Aktif</p>
              <p className="text-xl font-bold mt-1">{data?.activeSessions ?? 0}</p>
              <p className="text-[10px] text-muted-foreground">sesi online saat ini</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Terdeteksi</p>
              <p className={`text-xl font-bold mt-1 ${anomalies.length > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {anomalies.length}
              </p>
              <p className="text-[10px] text-muted-foreground">voucher melebihi batas perangkat</p>
            </CardContent>
          </Card>
        </div>

        {/* Analisis AI */}
        {(anomalies.length > 0 ||
          (advanced?.unusedSoldVouchers.count ?? 0) > 0 ||
          (advanced?.suspiciousTopups.pendingCash.length ?? 0) > 0 ||
          (advanced?.suspiciousTopups.highVolume.length ?? 0) > 0 ||
          (advanced?.failedLogins.total ?? 0) >= 10) && (
          <Card className="border shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-600" /> Analisis AI
              </CardTitle>
              <CardDescription>Ringkasan pola &amp; rekomendasi tindakan dari AI.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {aiText ? (
                <p className="text-sm text-foreground whitespace-pre-line leading-relaxed bg-violet-500/5 border border-violet-500/20 rounded-lg p-4">
                  {aiText}
                </p>
              ) : (
                <Button variant="outline" size="sm" onClick={askAi} disabled={aiLoading}>
                  {aiLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                  Minta Analisis AI
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Tabel anomali */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg">Voucher Mencurigakan</CardTitle>
                <CardDescription>
                  Batas normal: maksimal 2 perangkat per voucher. Data langsung dari sesi router.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCcw className={`w-4 h-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} /> Muat Ulang
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <TableSkeleton rows={6} columns={5} />
            ) : anomalies.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-muted-foreground">
                <ShieldAlert className="w-12 h-12 mb-3 opacity-25 text-green-600" />
                <p className="font-medium text-foreground">Tidak ada anomali terdeteksi</p>
                <p className="text-sm mt-1">Semua voucher dipakai dalam batas wajar. Pemeriksaan berikutnya: cron harian 06:30.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {anomalies.map((a) => (
                  <div key={a.code} className="p-4 rounded-xl border border-red-500/30 bg-red-500/5">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-red-500/15 flex items-center justify-center shrink-0">
                          <Smartphone className="w-5 h-5 text-red-600" />
                        </div>
                        <div>
                          <p className="font-mono font-bold text-foreground tracking-wider">
                            {a.code.length === 8 ? `${a.code.slice(0, 4)}-${a.code.slice(4)}` : a.code}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {a.profileName} · dibeli oleh {a.buyer ? a.buyer.fullName || a.buyer.username : '—'}
                          </p>
                        </div>
                      </div>
                      <Badge className="bg-red-600">{a.macCount} perangkat</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {a.macs.map((m) => (
                        <span key={m} className="text-[10px] font-mono bg-muted px-2 py-1 rounded border">
                          {m}
                        </span>
                      ))}
                    </div>
                    {a.lastUptime && (
                      <p className="text-xs text-muted-foreground mt-2">Durasi online terakhir: {a.lastUptime}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ===== Anomali lanjutan ===== */}

        {/* Voucher terjual menganggur */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <TicketX className="w-5 h-5 text-amber-600" /> Voucher Terjual Tak Pernah Dipakai
            </CardTitle>
            <CardDescription>Terjual lebih dari 7 hari lalu tapi belum pernah login hotspot — kemungkinan kode hilang atau reseller menimbun stok.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <ContentSkeleton lines={4} />
            ) : !advanced || advanced.unusedSoldVouchers.count === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Semua voucher terjual sudah pernah dipakai. 👍</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-amber-600">{advanced.unusedSoldVouchers.count}+ voucher menganggur (10 terlama ditampilkan)</p>
                {advanced.unusedSoldVouchers.items.map((v) => (
                  <div key={v.code} className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-muted/30">
                    <div>
                      <p className="font-mono font-bold text-sm text-foreground">{v.code}</p>
                      <p className="text-xs text-muted-foreground">
                        {v.profileName} · dibeli {v.buyer ?? '—'} · {new Date(v.soldAt).toLocaleDateString('id-ID')}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-amber-600 border-amber-300">Menganggur</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Top-up mencurigakan */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Wallet className="w-5 h-5 text-orange-600" /> Pola Top-Up Mencurigakan (24 Jam)
            </CardTitle>
            <CardDescription>Bukti tunai menggantung berulang dari user yang sama, atau nilai top-up melonjak dalam sehari.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <ContentSkeleton lines={4} />
            ) : !advanced || (advanced.suspiciousTopups.pendingCash.length === 0 && advanced.suspiciousTopups.highVolume.length === 0) ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Tidak ada pola top-up yang mencurigakan. 👍</p>
            ) : (
              <>
                {advanced.suspiciousTopups.pendingCash.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-orange-600">Bukti tunai menggantung berulang (≥3x/24 jam)</p>
                    {advanced.suspiciousTopups.pendingCash.map((u) => (
                      <div key={u.username} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-orange-500/30 bg-orange-500/5">
                        <div>
                          <p className="text-sm font-medium text-foreground">{u.fullName || u.username}</p>
                          <p className="text-xs text-muted-foreground">@{u.username}</p>
                        </div>
                        <div className="text-right">
                          <Badge className="bg-orange-600">{u.pendingCount} menunggu</Badge>
                          <p className="text-xs text-muted-foreground mt-1">{rupiah(u.totalAmount)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {advanced.suspiciousTopups.highVolume.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-orange-600">Volume top-up melonjak (&gt;Rp300.000 atau ≥5x/24 jam)</p>
                    {advanced.suspiciousTopups.highVolume.map((u) => (
                      <div key={u.username} className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-muted/30">
                        <div>
                          <p className="text-sm font-medium text-foreground">{u.fullName || u.username}</p>
                          <p className="text-xs text-muted-foreground">@{u.username}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-foreground">{rupiah(u.totalAmount)}</p>
                          <p className="text-xs text-muted-foreground">{u.count}x top-up</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Lonjakan login gagal */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-red-600" /> Lonjakan Login Gagal (30 Menit)
            </CardTitle>
            <CardDescription>Indikasi percobaan menebak password. ≥10 kegagalan dalam 30 menit dianggap lonjakan.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <ContentSkeleton lines={4} />
            ) : !advanced || advanced.failedLogins.total < 10 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                {advanced && advanced.failedLogins.total > 0
                  ? `${advanced.failedLogins.total} kegagalan tercatat — masih dalam batas normal. 👍`
                  : 'Tidak ada kegagalan login signifikan. 👍'}
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-red-600">{advanced.failedLogins.total} kegagalan dalam 30 menit terakhir</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/5">
                    <p className="text-xs font-semibold text-muted-foreground mb-1.5">TARGET TERATAS</p>
                    {advanced.failedLogins.topIdentifiers.map((f) => (
                      <p key={f.identifier} className="text-sm text-foreground font-mono">{f.identifier} <span className="text-red-600">({f.count}x)</span></p>
                    ))}
                  </div>
                  <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/5">
                    <p className="text-xs font-semibold text-muted-foreground mb-1.5">IP TERATAS</p>
                    {advanced.failedLogins.topIps.map((f) => (
                      <p key={f.ip} className="text-sm text-foreground font-mono">{f.ip} <span className="text-red-600">({f.count}x)</span></p>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
