'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Trophy, Medal, Award, Ticket, TrendingUp, PiggyBank, ShoppingBag, BadgeCheck } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';
import { cn } from '@/lib/utils';

interface LeaderboardRow {
  id: string;
  username: string;
  fullName: string | null;
  isActive: boolean;
  vouchersBought: number;
  vouchersSold: number;
  totalSpent: number;
  totalCommission: number;
  monthCommission: number;
}

type Tab = 'month' | 'total';

const RANK_STYLE = [
  { icon: Trophy, cls: 'bg-yellow-500/15 text-yellow-600' },
  { icon: Medal, cls: 'bg-slate-400/15 text-slate-500' },
  { icon: Award, cls: 'bg-orange-500/15 text-orange-600' },
];

export default function ResellerLeaderboard() {
  useProtectedRoute(['ADMIN']);
  const [tab, setTab] = useState<Tab>('month');

  const { data, isLoading } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: async () => {
      const res = await api.get('/admin/stats/leaderboard');
      return res.data.data as LeaderboardRow[];
    },
    refetchInterval: 60_000,
  });

  const sorted = useMemo(() => {
    const rows = [...(data ?? [])];
    rows.sort((a, b) =>
      tab === 'month'
        ? b.monthCommission - a.monthCommission || b.vouchersSold - a.vouchersSold
        : b.totalCommission - a.totalCommission || b.vouchersSold - a.vouchersSold
    );
    return rows;
  }, [data, tab]);

  const totalMonthCommission = (data ?? []).reduce((s, r) => s + r.monthCommission, 0);
  const totalSold = (data ?? []).reduce((s, r) => s + r.vouchersSold, 0);
  const activeCount = (data ?? []).filter((r) => r.vouchersSold > 0).length;

  return (
    <>
      <Header title="Leaderboard Reseller" description="Peringkat komisi & penjualan reseller" />
      <div className="p-6 space-y-6 max-w-5xl mx-auto">
        {/* Ringkasan */}
        <div className="grid grid-cols-3 gap-2.5 md:gap-4">
          <Card className="border shadow-sm">
            <CardContent className="p-3 md:p-4">
              <p className="text-[10px] md:text-xs text-muted-foreground">Komisi Bulan Ini</p>
              <p className="text-base md:text-xl font-bold text-emerald-600 mt-1">{formatRupiah(totalMonthCommission)}</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-3 md:p-4">
              <p className="text-[10px] md:text-xs text-muted-foreground">Voucher Terjual</p>
              <p className="text-base md:text-xl font-bold mt-1">{totalSold}</p>
            </CardContent>
          </Card>
          <Card className="border shadow-sm">
            <CardContent className="p-3 md:p-4">
              <p className="text-[10px] md:text-xs text-muted-foreground">Reseller Aktif Jual</p>
              <p className="text-base md:text-xl font-bold mt-1">{activeCount}</p>
            </CardContent>
          </Card>
        </div>

        {/* Tab periode */}
        <div className="flex justify-center">
          <div className="flex rounded-xl border p-1">
            {(['month', 'total'] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cn(
                  'px-6 py-2 rounded-lg text-sm font-semibold transition-colors',
                  tab === t ? 'bg-blue-600 text-white shadow' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t === 'month' ? 'Komisi Bulan Ini' : 'Komisi Total'}
              </button>
            ))}
          </div>
        </div>

        {/* Leaderboard */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Trophy className="w-5 h-5 text-yellow-500" />
              {tab === 'month' ? 'Peringkat Komisi Bulan Ini' : 'Peringkat Komisi Total'}
            </CardTitle>
            <CardDescription>
              Komisi = selisih harga customer &amp; harga reseller untuk voucher yang sudah dipakai pelanggan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <TableSkeleton rows={6} columns={5} />
            ) : sorted.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-muted-foreground">
                <Trophy className="w-12 h-12 mb-3 opacity-25" />
                <p className="font-medium text-foreground">Belum ada reseller terdaftar</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {sorted.map((r, idx) => {
                  const rankStyle = idx < 3 ? RANK_STYLE[idx] : null;
                  const RankIcon = rankStyle?.icon ?? null;
                  const score = tab === 'month' ? r.monthCommission : r.totalCommission;
                  return (
                    <div
                      key={r.id}
                      className={cn(
                        'flex items-center gap-3 md:gap-4 p-3 md:p-4 rounded-xl border transition-colors',
                        idx === 0 && score > 0
                          ? 'border-yellow-500/40 bg-yellow-500/5'
                          : 'border bg-card hover:bg-muted/30'
                      )}
                    >
                      {/* Rank */}
                      <div
                        className={cn(
                          'w-10 h-10 rounded-full flex items-center justify-center font-bold shrink-0',
                          rankStyle ? rankStyle.cls : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {RankIcon ? <RankIcon className="w-5 h-5" /> : idx + 1}
                      </div>

                      {/* Info */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-foreground truncate">
                            {r.fullName || r.username}
                          </p>
                          {!r.isActive && <Badge variant="secondary" className="text-[10px]">Nonaktif</Badge>}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <BadgeCheck className="w-3.5 h-3.5 text-green-500" /> {r.vouchersSold} terjual
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Ticket className="w-3.5 h-3.5" /> {r.vouchersBought} dibeli
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <ShoppingBag className="w-3.5 h-3.5" /> {formatRupiah(r.totalSpent)}
                          </span>
                        </div>
                      </div>

                      {/* Komisi */}
                      <div className="text-right shrink-0">
                        <p className={cn('font-bold', score > 0 ? 'text-emerald-600' : 'text-muted-foreground')}>
                          {formatRupiah(tab === 'month' ? r.monthCommission : r.totalCommission)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {tab === 'month' ? 'bulan ini' : 'total'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
