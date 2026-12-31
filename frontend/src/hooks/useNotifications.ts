'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

/** Jumlah notifikasi belum dibaca (badge lonceng) */
export function useUnreadNotifications() {
  const { data } = useQuery({
    queryKey: ['notif-unread'],
    queryFn: async () => {
      const res = await api.get('/notifications/unread-count');
      return res.data.data as { unread: number };
    },
    refetchInterval: 30_000,
  });
  return data?.unread ?? 0;
}

const LAST_SEEN_KEY = 'notif-last-seen';

/**
 * Push notification browser: polling notifikasi terbaru, dan jika ada item
 * baru (id > last seen) tampilkan Notification desktop. Izin diminta
 * lewat klik lonceng (lihat komponen Header).
 */
export function useNotificationPush() {
  const { data } = useQuery({
    queryKey: ['notif-latest'],
    queryFn: async () => {
      const res = await api.get('/notifications?pageSize=5');
      return res.data.data.items as NotificationItem[];
    },
    refetchInterval: 30_000,
  });

  const initialized = useRef(false);

  useEffect(() => {
    if (!data || data.length === 0) return;
    const newestId = data[0].id;

    if (!initialized.current) {
      // polling pertama: catat posisi tanpa memunculkan notifikasi lama
      localStorage.setItem(LAST_SEEN_KEY, newestId);
      initialized.current = true;
      return;
    }

    const lastSeen = localStorage.getItem(LAST_SEEN_KEY);
    if (lastSeen === newestId) return;

    const fresh = lastSeen ? data.filter((n) => n.id > lastSeen) : [];
    localStorage.setItem(LAST_SEEN_KEY, newestId);

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      for (const n of fresh.slice(0, 3)) {
        try {
          new Notification(n.title, { body: n.message, tag: n.id });
        } catch {
          // beberapa browser membatasi; abaikan
        }
      }
    }
  }, [data]);
}
