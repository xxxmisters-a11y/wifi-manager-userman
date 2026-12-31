'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, FileText, Printer, Sparkles } from 'lucide-react';
import { ContentSkeleton } from '@/components/shared/LoadingSkeletons';

interface MonthlyReport {
  periode: string;
  revenueThisMonth: number;
  transactionsThisMonth: number;
  revenuePrevMonth: number;
  transactionsPrevMonth: number;
  byType: Array<{ type: string; revenue: number; count: number }>;
  byMethod: Array<{ method: string; revenue: number }>;
  invoiceRevenue: number;
  invoicePaidCount: number;
  pppoeActive: number;
  pppoeMonthlyValue: number;
  totalUsers: number;
  topResellers: Array<{ username: string; fullName: string | null; commission: number; sold: number }>;
  narrative: string | null;
}

const TYPE_LABEL: Record<string, string> = {
  VOUCHER: 'Voucher',
  TOPUP: 'Top Up',
  PPPOE_NEW: 'PPPoE Baru',
  PPPOE_RENEWAL: 'Perpanjangan',
  INVOICE: 'Tagihan',
};

/** Kartu Laporan Bulanan AI — tampil di halaman Laporan admin */
export function MonthlyReportCard() {
  const [showNarrative, setShowNarrative] = useState(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['monthly-report-ai'],
    queryFn: async () => {
      const res = await api.get('/admin/ai/monthly-report');
      return res.data.data as MonthlyReport;
    },
    staleTime: 10 * 60 * 1000,
  });

  if (isLoading || !data) {
    return <ContentSkeleton lines={6} />;
  }

  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-600" /> Laporan Bulanan AI
            </CardTitle>
            <CardDescription>Ringkasan bisnis bulan {data.periode} dengan narasi AI.</CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline" size="sm"
              onClick={() => {
                setShowNarrative(true);
                refetch();
              }}
              disabled={isFetching}
            >
              {isFetching ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1.5 text-violet-600" />}
              {data.narrative ? 'Segarkan' : 'Generate'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-1.5" /> Cetak
            </Button>
          </div>
            </div>
      </CardHeader>
        <CardContent className="space-y-4">
          {/* Ringkasan angka */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-muted/40 text-center">
              <p className="text-[10px] text-muted-foreground">Omzet Bulan Ini</p>
              <p className="text-lg font-bold text-emerald-600 mt-1">
                Rp {data.revenueThisMonth.toLocaleString('id-ID')}
              </p>
              {data.revenuePrevMonth > 0 && (
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Bulan lalu: Rp {data.revenuePrevMonth.toLocaleString('id-ID')}
                </p>
              )}
            </div>
            <div className="p-3 rounded-lg bg-muted/40 text-center">
              <p className="text-[10px] text-muted-foreground">Transaksi</p>
              <p className="text-lg font-bold mt-1">{data.transactionsThisMonth}</p>
            </div>
            <div className="p-3 rounded-lg bg-muted/40 text-center">
              <p className="text-[10px] text-muted-foreground">PPPoE Aktif</p>
              <p className="text-lg font-bold mt-1">{data.pppoeActive}</p>
            </div>
            <div className="p-3 rounded-lg bg-muted/40 text-center">
              <p className="text-[10px] text-muted-foreground">Total Pengguna</p>
              <p className="text-lg font-bold mt-1">{data.totalUsers}</p>
            </div>
          </div>

          {/* Breakdown per tipe */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {data.byType.map((t) => (
              <div key={t.type} className="p-2.5 rounded-lg border text-center">
                <p className="text-[10px] text-muted-foreground">{TYPE_LABEL[t.type] ?? t.type}</p>
                <p className="text-sm font-bold mt-0.5">
                  Rp {t.revenue.toLocaleString('id-ID')}
                </p>
                <p className="text-[10px] text-muted-foreground">{t.count} trx</p>
              </div>
            ))}
          </div>

          {/* Narasi AI */}
          {showNarrative && (
            <div className="p-4 rounded-lg border border-violet-500/20 bg-violet-500/5">
              {data.narrative ? (
                <p className="text-sm text-foreground whitespace-pre-line leading-relaxed">{data.narrative}</p>
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" /> AI sedang menulis laporan...
                </div>
              )}
            </div>
          )}

          {/* Top reseller */}
          {data.topResellers.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                Top Reseller (komisi voucher terpakai)
              </p>
              <div className="flex flex-wrap gap-2">
                {data.topResellers.map((r, i) => (
                  <div key={r.username} className="p-2.5 rounded-lg border bg-card text-sm">
                    <span className="font-semibold">{i + 1}. {r.fullName || r.username}</span>
                    <span className="text-emerald-600 ml-2 font-bold">
                      {r.commission > 0 ? `Rp ${r.commission.toLocaleString('id-ID')}` : '—'}
                    </span>
                    <span className="text-muted-foreground ml-1 text-xs">({r.sold} terjual)</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
    </Card>
  );
}
