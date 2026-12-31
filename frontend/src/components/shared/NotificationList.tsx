'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Notification } from '@/types';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Bell, Check } from 'lucide-react';

export function NotificationList() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get('/notifications');
      return res.data.data.items as Notification[];
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/notifications/${id}/read`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await api.patch('/notifications/read-all');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (isLoading) {
    return <TableSkeleton rows={5} columns={4} />;
  }

  if (!data || data.length === 0) {
    return <div className="text-center py-12 text-muted-foreground bg-card rounded-lg border">Tidak ada notifikasi.</div>;
  }

  const unreadCount = data.filter(n => !n.isRead).length;

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex justify-between items-center mb-2">
        <p className="text-sm text-muted-foreground">{unreadCount} belum dibaca</p>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={() => markAllReadMutation.mutate()}>
            Tandai semua dibaca
          </Button>
        )}
      </div>

      {data.map((notif) => (
        <Card key={notif.id} className={notif.isRead ? 'opacity-60' : 'border-blue-200 shadow-sm'}>
          <CardContent className="p-4 flex gap-4">
            <div className={`w-10 h-10 rounded-full flex flex-shrink-0 items-center justify-center ${notif.isRead ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary'}`}>
              <Bell className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <div className="flex justify-between items-start">
                <h4 className="font-semibold text-foreground">{notif.title}</h4>
                <span className="text-xs text-muted-foreground">{formatDateTime(notif.createdAt)}</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">{notif.message}</p>
            </div>
            {!notif.isRead && (
              <Button variant="ghost" size="icon" onClick={() => markReadMutation.mutate(notif.id)} title="Tandai dibaca">
                <Check className="w-4 h-4 text-blue-600" />
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}