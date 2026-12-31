'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  Loader2, RefreshCcw, Sparkles, TrendingDown, AlertTriangle, ShieldCheck, Send, Users, Wallet,
} from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';

interface ChurnItem {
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

const LEVEL_STYLE: Record<string, { badge: string; bar: string }> = {
  TINGGI: { badge: 'bg-red-600', bar: 'bg-red-500' },
  SEDANG: { badge: 'bg-amber-500', bar: 'bg-amber-400' },
  RENDAH: { badge: 'bg-green-600', bar: 'bg-green-500' },
};

function rupiah(n: number) {
  return `Rp ${n.toLocaleString('id-ID')}`;
}

export default function AdminChurn() {
  useProtectedRoute(['ADMIN']);
  const queryClient = useQueryClient();
  const [band, setBand] = useState<'SEMUA' | 'TINGGI' | 'SEDANG' | 'RENDAH'>('SEMUA');
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['churn'],
    queryFn: async () => {
      const res = await api.get('/admin/ai/churn');
      return res.data.data as {
        items: ChurnItem[];
        summary: { total: number; tinggi: number; sedang: number; rendah: number; revenueAtRisk: number };
        aiAnalysis: string | null;
      };
    },
    refetchInterval: 300_000,
  });

  const remindMutation = useMutation({
    mutationFn: async (subscriptionId: string) => {
      await api.post('/admin/ai/churn-remind', { subscriptionId });
    },
    onSuccess: () => {
      toast.success('Penawaran retensi terkirim via WhatsApp');
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mengirim penawaran'),
  });

  const askAi = async () => {
    setAiLoading(true);
    try {
      const res = await api.get('/admin/ai/churn');
      setAiText(res.data.data.aiAnalysis ?? 'AI tidak menghasilkan analisis (mungkin provider sedang tidak tersedia) — coba lagi nanti.');
    } catch (err: any) {
      setAiText(err?.response?.data?.message || 'Gagal meminta analisis AI');
    } finally {
      setAiLoading(false);
    }
  };

  const items = data?.items ?? [];
  const summary = data?.summary;
  const filtered = band === 'SEMUA' ? items : items.filter((i) => i.riskLevel === band);
  const hasFindings = (summary?.tinggi ?? 0) + (summary?.sedang ?? 0) > 0;

  return (
    <>
      <Header title="Prediksi Churn PPPoE" description="Pelanggan berisiko berhenti — deteksi dini & tawarkan retensi" />
      <div className="p-6 max-w-5xl mx-auto space-y-4">
        {/* Ringkasan */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Langganan</p>
              <p className="text-xl font-bold mt-1">{summary?.total ?? 0}</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> Risiko Tinggi</p>
              <p className={`text-xl font-bold mt-1 ${(summary?.tinggi ?? 0) > 0 ? 'text-red-600' : 'text-green-600'}`}>{summary?.tinggi ?? 0}</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground flex items-center gap-1.5"><TrendingDown className="w-3.5 h-3.5" /> Risiko Sedang</p>
              <p className="text-xl font-bold mt-1 text-amber-600">{summary?.sedang ?? 0}</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5" /> Tagihan Berisiko</p>
              <p className="text-base font-bold mt-1">{rupiah(summary?.revenueAtRisk ?? 0)}</p>
            </CardContent>
          </Card>
        </div>

        {/* Analisis AI */}
        {hasFindings && (
          <Card className="border shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-600" /> Strategi Retensi (AI)
              </CardTitle>
              <CardDescription>Rekomendasi tindakan dari pola data pelanggan berisiko.</CardDescription>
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

        {/* Filter band */}
        <div className="flex items-center gap-2">
          {(['SEMUA', 'TINGGI', 'SEDANG', 'RENDAH'] as const).map((b) => (
            <button
              key={b}
              onClick={() => setBand(b)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                band === b ? 'bg-blue-600 text-white border-blue-600' : 'bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {b}
              {b === 'TINGGI' && (summary?.tinggi ?? 0) > 0 && ` (${summary!.tinggi})`}
              {b === 'SEDANG' && (summary?.sedang ?? 0) > 0 && ` (${summary!.sedang})`}
            </button>
          ))}
          <div className="flex-1" />
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCcw className={`w-4 h-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} /> Muat Ulang
          </Button>
        </div>

        {/* Daftar pelanggan */}
        {isLoading ? (
          <CardListSkeleton count={3} />
        ) : filtered.length === 0 ? (
          <Card className="border shadow-sm">
            <CardContent className="flex flex-col items-center py-14 text-muted-foreground gap-3">
              <ShieldCheck className="w-12 h-12 text-green-600 opacity-40" />
              <p className="font-medium text-foreground">Tidak ada pelanggan pada filter ini</p>
              <p className="text-sm">Perhitungan dijalankan otomatis; alert WA mingguan tiap Senin 07:45.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((i) => {
              const style = LEVEL_STYLE[i.riskLevel];
              return (
                <Card key={i.subscriptionId} className={`border shadow-sm ${i.riskLevel === 'TINGGI' ? 'border-red-500/30' : ''}`}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <p className="font-semibold text-foreground">
                          {i.customer.fullName || i.customer.username}
                          <span className="text-xs text-muted-foreground font-normal"> @{i.customer.username}</span>
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {i.username} · {i.profileName} · pelanggan {i.tenureDays} hari
                          {i.status === 'SUSPENDED' && <Badge className="ml-2 bg-slate-500">Ditangguhkan</Badge>}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="text-lg font-bold leading-none">{i.score}<span className="text-xs text-muted-foreground">/100</span></p>
                          <Badge className={`${style.badge} mt-1`}>{i.riskLevel}</Badge>
                        </div>
                      </div>
                    </div>

                    {/* Bar skor */}
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className={`h-full ${style.bar}`} style={{ width: `${i.score}%` }} />
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {i.daysOverdue > 0 && <span>⏰ Tertunggak {i.daysOverdue} hari ({rupiah(i.unpaidAmount)})</span>}
                      {i.latePaymentCount > 0 && <span>🔁 Riwayat telat {i.latePaymentCount}x (rata-rata {i.avgLateDays} hari)</span>}
                      {i.daysSinceLastPaid !== null && <span>💳 Bayar terakhir {i.daysSinceLastPaid} hari lalu</span>}
                      {i.reasons.length === 0 && <span className="text-green-600">Pola pembayaran sehat</span>}
                    </div>

                    {i.riskLevel !== 'RENDAH' && (
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 border-emerald-300 text-emerald-700 hover:bg-emerald-500/10"
                          disabled={remindMutation.isPending || !i.customer.phone}
                          title={i.customer.phone ? 'Kirim penawaran perpanjangan via WhatsApp' : 'Pelanggan belum punya nomor HP'}
                          onClick={() => remindMutation.mutate(i.subscriptionId)}
                        >
                          {remindMutation.isPending ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1.5" />}
                          Tawaran WA
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
