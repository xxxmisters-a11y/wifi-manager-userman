'use client';

import { CardListSkeleton } from '@/components/shared/LoadingSkeletons';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatRupiah, formatDate } from '@/lib/utils';
import { PppoeSubscription } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Network, CalendarClock, RefreshCw } from 'lucide-react';
import { RenewPppoeDialog } from './RenewPppoeDialog';

export function PppoeSubscriptionList() {
  const [selectedSub, setSelectedSub] = useState<PppoeSubscription | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['my-pppoe'],
    queryFn: async () => {
      const res = await api.get('/pppoe/subscriptions');
      return res.data.data as PppoeSubscription[];
    },
  });

  if (isLoading) return <CardListSkeleton count={2} />;
  if (!data || data.length === 0) return <div className="text-center py-12 text-muted-foreground bg-card rounded-lg border">Anda belum memiliki langganan PPPoE.</div>;

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl">
        {data.map((sub) => {
          const isSuspended = sub.status === 'SUSPENDED';
          const due = new Date(sub.dueDate);
          const isDueSoon = due.getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000; // < 3 hari

          return (
            <Card key={sub.id} className={isSuspended ? 'border-red-200' : ''}>
              <CardHeader className="pb-2">
                <div className="flex justify-between items-center">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Network className="w-5 h-5 text-blue-600" /> {sub.username}
                  </CardTitle>
                  {sub.status === 'TERMINATED' ? (
                    <Badge variant="secondary">Dihentikan</Badge>
                  ) : isSuspended ? (
                    <Badge variant="destructive">Ditangguhkan</Badge>
                  ) : isDueSoon ? (
                    <Badge variant="outline" className="text-orange-500 border-orange-500">Segera Jatuh Tempo</Badge>
                  ) : (
                    <Badge className="bg-green-500">Aktif</Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">Profil: {sub.profile?.name} ({formatRupiah(sub.profile?.price || 0)}/bln)</p>
              </CardHeader>
              <CardContent className="space-y-4 pt-2">
                <div className="flex items-center gap-2 text-sm bg-muted/50 p-3 rounded-md">
                  <CalendarClock className="w-4 h-4 text-muted-foreground" />
                  <span>Jatuh Tempo: </span>
                  <span className={`font-semibold ${isSuspended ? 'text-red-600' : isDueSoon ? 'text-orange-600' : 'text-foreground'}`}>
                    {formatDate(sub.dueDate)}
                  </span>
                </div>
                <Button 
                  className="w-full" 
                  variant={isSuspended ? "default" : "outline"}
                  onClick={() => setSelectedSub(sub)}
                >
                  <RefreshCw className="w-4 h-4 mr-2" /> 
                  {isSuspended ? 'Aktifkan Kembali' : 'Perpanjang Langganan'}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {selectedSub && (
        <RenewPppoeDialog 
          subscription={selectedSub} 
          isOpen={!!selectedSub} 
          onClose={() => setSelectedSub(null)} 
        />
      )}
    </>
  );
}