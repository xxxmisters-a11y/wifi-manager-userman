'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { formatRupiah, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Download, TrendingUp, Receipt, Wallet, FileSpreadsheet, Sparkles } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';
import { MonthlyReportCard } from '@/components/admin/MonthlyReportCard';

interface RevenuePoint {
  date: string;
  revenue: number;
  count: number;
}

interface ReportTransaction {
  id: string;
  referenceId: string;
  type: string;
  paymentMethod: string;
  finalAmount: string;
  status: string;
  createdAt: string;
  user: { username: string; fullName: string | null; role: string };
  voucherCode?: { code: string } | null;
  pppoeSub?: { username: string } | null;
}

const PERIODE = [
  { label: '7 Hari', days: 7 },
  { label: '30 Hari', days: 30 },
  { label: '90 Hari', days: 90 },
];

const TYPE_LABEL: Record<string, string> = {
  VOUCHER: 'Voucher',
  TOPUP: 'Top Up',
  PPPOE_NEW: 'PPPoE Baru',
  PPPOE_RENEWAL: 'Perpanjangan',
};

export default function AdminReports() {
  useProtectedRoute(['ADMIN']);
  const [days, setDays] = useState(30);
  const [type, setType] = useState('');
  const [exporting, setExporting] = useState(false);
  const [nlQuestion, setNlQuestion] = useState('');
  const [nlResult, setNlResult] = useState<{
    answer: string;
    items: Array<Record<string, unknown>>;
    total: number;
    totalAmount: number;
  } | null>(null);
  const [nlLoading, setNlLoading] = useState(false);

  const { data: series, isLoading } = useQuery({
    queryKey: ['report-revenue', days],
    queryFn: async () => {
      const res = await api.get(`/admin/reports/revenue?days=${days}`);
      return res.data.data as RevenuePoint[];
    },
  });

  const { data: trx } = useQuery({
    queryKey: ['report-transactions', days, type],
    queryFn: async () => {
      const res = await api.get('/admin/reports/transactions', {
        params: { type: type || undefined },
      });
      return res.data.data as { items: ReportTransaction[]; total: number };
    },
  });

  const totalRevenue = series?.reduce((s, p) => s + p.revenue, 0) ?? 0;
  const totalTrx = series?.reduce((s, p) => s + p.count, 0) ?? 0;
  const maxRevenue = Math.max(1, ...(series ?? []).map((p) => p.revenue));

  // Ringkasan per metode pembayaran
  const byMethod = (trx?.items ?? []).reduce<Record<string, number>>((acc, t) => {
    if (t.status === 'PAID' || t.status === 'PAID_LATE') {
      acc[t.paymentMethod] = (acc[t.paymentMethod] ?? 0) + Number(t.finalAmount);
    }
    return acc;
  }, {});

  const exportFile = async (format: 'csv' | 'xlsx') => {
    setExporting(true);
    try {
      const res = await api.get('/admin/reports/transactions', {
        params: { format, type: type || undefined },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-transaksi-${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Laporan ${format.toUpperCase()} diunduh`);
    } catch {
      toast.error('Gagal mengunduh laporan');
    } finally {
      setExporting(false);
    }
  };

  const exportCsv = () => exportFile('csv');
  const exportXlsx = () => exportFile('xlsx');

  const askNatural = async () => {
    const q = nlQuestion.trim();
    if (q.length < 3) return;
    setNlLoading(true);
    setNlResult(null);
    try {
      const res = await api.post('/admin/ai/natural-query', { question: q });
      setNlResult(res.data.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal menjawab pertanyaan');
    } finally {
      setNlLoading(false);
    }
  };

  return (
    <>
      <Header title="Laporan" description="Pendapatan dan transaksi" />
      <div className="p-6 space-y-6 max-w-7xl mx-auto">
        {/* Filter */}
        <MonthlyReportCard />
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border overflow-hidden">
            {PERIODE.map((p) => (
              <button
                key={p.days}
                onClick={() => setDays(p.days)}
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  days === p.days
                    ? 'bg-blue-600 text-white'
                    : 'bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">Semua Tipe</option>
            <option value="VOUCHER">Voucher</option>
            <option value="TOPUP">Top Up</option>
            <option value="PPPOE_NEW">PPPoE Baru</option>
            <option value="PPPOE_RENEWAL">Perpanjangan PPPoE</option>
          </select>
          <div className="flex-1" />
          <Button onClick={exportXlsx} disabled={exporting} className="bg-emerald-700 hover:bg-emerald-800">
            {exporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileSpreadsheet className="w-4 h-4 mr-2" />}
            Export Excel
          </Button>
          <Button onClick={exportCsv} disabled={exporting} className="bg-green-600 hover:bg-green-700">
            {exporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            Export CSV
          </Button>
        </div>

        {/* Tanya Data (AI) — query bahasa natural */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-600" /> Tanya Data
            </CardTitle>
            <CardDescription>
              Ajukan pertanyaan laporan dengan bahasa biasa — jawaban dihitung dari data asli, bukan dikarang AI.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                askNatural();
              }}
              className="flex gap-2"
            >
              <Input
                value={nlQuestion}
                onChange={(e) => setNlQuestion(e.target.value)}
                placeholder="mis. transaksi tunai minggu lalu"
                maxLength={300}
              />
              <Button type="submit" disabled={nlLoading || nlQuestion.trim().length < 3} className="bg-violet-600 hover:bg-violet-700 shrink-0">
                {nlLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
                Tanya
              </Button>
            </form>

            {nlResult && (
              <div className="space-y-3">
                <p className="text-sm text-foreground whitespace-pre-line leading-relaxed bg-violet-500/5 border border-violet-500/20 rounded-lg p-4">
                  {nlResult.answer}
                </p>
                <div className="overflow-auto border rounded-md max-h-80">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead>Tanggal</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Tipe</TableHead>
                        <TableHead>Metode</TableHead>
                        <TableHead className="text-right">Nominal</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {nlResult.items.map((r, i) => (
                        <TableRow key={i}>
                          <TableCell className="text-xs">{String(r.tanggal)}</TableCell>
                          <TableCell className="font-mono text-xs">{String(r.ref)}</TableCell>
                          <TableCell className="text-xs">{String(r.user)}</TableCell>
                          <TableCell className="text-xs">{String(r.tipe)}</TableCell>
                          <TableCell className="text-xs">{String(r.metode)}</TableCell>
                          <TableCell className="text-xs text-right font-medium">
                            {Number(r.nominal).toLocaleString('id-ID')}
                          </TableCell>
                          <TableCell className="text-xs">{String(r.status)}</TableCell>
                        </TableRow>
                      ))}
                      {nlResult.items.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-6 text-muted-foreground">
                            Tidak ada transaksi yang cocok.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
                <p className="text-xs text-muted-foreground">
                  {nlResult.total} transaksi · Total {Number(nlResult.totalAmount).toLocaleString('id-ID')}
                  {nlResult.items.length < nlResult.total && ` · menampilkan ${nlResult.items.length} terbaru`}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Kartu ringkasan */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="border shadow-sm">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total Pendapatan ({days} hari)</p>
                <p className="text-2xl font-bold text-foreground mt-1">{formatRupiah(totalRevenue)}</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-green-500/10 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-green-600" />
              </div>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Transaksi Lunas</p>
                <p className="text-2xl font-bold text-foreground mt-1">{totalTrx}</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-blue-500/10 flex items-center justify-center">
                <Receipt className="w-5 h-5 text-blue-600" />
              </div>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Per Metode</p>
                <div className="flex gap-1.5 mt-2 flex-wrap">
                  {Object.entries(byMethod).map(([m, v]) => (
                    <Badge key={m} variant="outline" className="text-xs">
                      {m}: {formatRupiah(v)}
                    </Badge>
                  ))}
                  {Object.keys(byMethod).length === 0 && <span className="text-sm text-muted-foreground">—</span>}
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-orange-500/10 flex items-center justify-center">
                <Wallet className="w-5 h-5 text-orange-500" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Grafik batang pendapatan */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Grafik Pendapatan Harian</CardTitle>
            <CardDescription>Total transaksi lunas per hari (Rp)</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <ContentSkeleton lines={5} />
            ) : (
              <div className="flex items-end gap-1 h-48 overflow-x-auto pb-1">
                {series?.map((p) => (
                  <div key={p.date} className="flex-1 min-w-2 flex flex-col items-center gap-1 group relative">
                    <div
                      className={`w-full rounded-t transition-all duration-300 ${p.revenue > 0 ? 'bg-gradient-to-t from-blue-600 to-indigo-500' : 'bg-muted'}`}
                      style={{ height: `${Math.max(2, (p.revenue / maxRevenue) * 150)}px` }}
                      title={`${p.date}: ${formatRupiah(p.revenue)} (${p.count} trx)`}
                    />
                    {days <= 30 && (
                      <span className="text-[8px] text-muted-foreground rotate-0">{p.date.slice(8)}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Tabel transaksi */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Transaksi ({trx?.items.length ?? 0} terakhir)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Tanggal</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Tipe</TableHead>
                    <TableHead>Metode</TableHead>
                    <TableHead>Nominal</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(trx?.items ?? []).slice(0, 50).map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="text-xs text-muted-foreground">{formatDateTime(t.createdAt)}</TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{t.user?.username}</div>
                        <div className="text-xs text-muted-foreground">{t.user?.fullName || '-'}</div>
                      </TableCell>
                      <TableCell className="text-sm">{TYPE_LABEL[t.type] ?? t.type}</TableCell>
                      <TableCell className="text-sm">{t.paymentMethod}</TableCell>
                      <TableCell className="font-semibold">{formatRupiah(t.finalAmount)}</TableCell>
                      <TableCell>
                        {t.status === 'PAID' || t.status === 'PAID_LATE' ? (
                          <Badge className="bg-green-500">Lunas</Badge>
                        ) : t.status === 'PENDING' ? (
                          <Badge variant="outline" className="text-orange-500 border-orange-500">Menunggu</Badge>
                        ) : (
                          <Badge variant="secondary">{t.status}</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {(trx?.items ?? []).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                        Tidak ada transaksi.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
