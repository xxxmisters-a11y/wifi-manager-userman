'use client';

import { ContentSkeleton } from '@/components/shared/LoadingSkeletons';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Megaphone, Loader2 } from 'lucide-react';
import type { AppInfo } from '@/types';

/** Kartu Info & Pengumuman untuk dashboard customer/reseller */
export function InfoList() {
  const { data, isLoading } = useQuery({
    queryKey: ['infos'],
    queryFn: async () => {
      const res = await api.get('/infos');
      return res.data.data as AppInfo[];
    },
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <ContentSkeleton lines={3} />
    );
  }

  if (!data || data.length === 0) return null;

  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-4">
        <CardTitle className="text-xl font-bold flex items-center gap-2">
          <span className="p-1.5 rounded-lg bg-orange-500/10">
            <Megaphone className="w-5 h-5 text-orange-500" />
          </span>
          Info &amp; Pengumuman
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0">
        {data.map((info, i) => (
          <div
            key={info.id}
            className={`flex items-start gap-4 py-4 ${i !== data.length - 1 ? 'border-b' : ''}`}
          >
            <div className="mt-1 w-2 h-2 rounded-full bg-orange-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-foreground">{info.title}</p>
                {info.audience === 'RESELLER' && (
                  <Badge className="bg-blue-600 text-[10px]">Reseller</Badge>
                )}
                {info.audience === 'CUSTOMER' && (
                  <Badge variant="secondary" className="text-[10px]">Customer</Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-1 whitespace-pre-line leading-relaxed">
                {info.body}
              </p>
              <p className="text-xs text-muted-foreground/70 mt-2">
                {new Date(info.createdAt).toLocaleDateString('id-ID', {
                  day: 'numeric', month: 'long', year: 'numeric',
                })}
              </p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
