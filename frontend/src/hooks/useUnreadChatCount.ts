'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Total pesan chat belum dibaca — untuk badge menu (polling 30 detik) */
export function useUnreadChatCount() {
  const { data } = useQuery({
    queryKey: ['chat-unread'],
    queryFn: async () => {
      const res = await api.get('/chat/unread-count');
      return res.data.data as { unread: number };
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  return data?.unread ?? 0;
}
