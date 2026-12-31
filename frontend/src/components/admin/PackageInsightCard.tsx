'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Lightbulb, Sparkles } from 'lucide-react';
import { CardListSkeleton } from '@/components/shared/LoadingSkeletons';

interface PackageSale {
  name: string;
  priceCustomer: number;
  priceReseller: number;
  margin: number;
  validity: string;
  isActive: boolean;
  sold: number;
  used: number;
  stockOnline: number;
  revenue: number;
  lastUsed: string | null;
}

/** Kartu Insight Penjualan: statistik per paket + narasi AI di halaman Voucher */
export function PackageInsightCard() {
  const [showAnalysis, setShowAnalysis] = useState(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['package-insights'],
    queryFn: async () => {
      const res = await api.get('/admin/ai/package-insights');
      return res.data.data as { packages: PackageSale[]; aiAnalysis: string | null };
    },
  });

  if (isLoading || !data) return <CardListSkeleton count={2} />;
  if (data.packages.length === 0) return null;

  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2">
          <Lightbulb className="w-5 h-5 text-amber-500" /> Insight Penjualan
        </CardTitle>
        <CardDescription>Performa tiap paket berdasarkan data penjualan nyata.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.packages.map((p) => (
            <div key={p.name} className="p-3 rounded-lg border bg-muted/30">
              <p className="text-sm font-semibold text-foreground">{p.name}</p>
              <div className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                <p>
                  Terjual: <span className="font-semibold text-foreground">{p.used}</span> dari{' '}
                  {p.sold} dibeli
                </p>
                <p>
                  Omzet: <span className="font-semibold text-foreground">{p.revenue > 0 ? `Rp ${p.revenue.toLocaleString('id-ID')}` : '—'}</span>
                </p>
                <p>
                  Stok online: <span className="font-semibold text-foreground">{p.stockOnline}</span>
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            onClick={() => {
              setShowAnalysis(true);
              refetch();
            }}
            disabled={isFetching}
          >
            {isFetching ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2 text-violet-600" />}
            Analisis AI
          </Button>
          <span className="text-xs text-muted-foreground">Butuh AI aktif di Pengaturan.</span>
        </div>

        {showAnalysis && (
          <div className="p-4 rounded-lg border border-violet-500/20 bg-violet-500/5">
            {data.aiAnalysis ? (
              <p className="text-sm text-foreground whitespace-pre-line leading-relaxed">{data.aiAnalysis}</p>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" /> AI sedang menganalisis...
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
