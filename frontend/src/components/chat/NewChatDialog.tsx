'use client';

import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, API_ORIGIN } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search } from 'lucide-react';
import type { ChatPartner } from '@/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onStarted: (conversationId: string) => void;
}

const roleBadge = (role: string) => {
  if (role === 'ADMIN') return <Badge className="bg-purple-600 text-[10px]">Admin</Badge>;
  if (role === 'RESELLER') return <Badge className="bg-blue-600 text-[10px]">Reseller</Badge>;
  return <Badge variant="secondary" className="text-[10px]">Customer</Badge>;
};

/** Dialog pilih lawan bicara untuk memulai chat baru */
export function NewChatDialog({ isOpen, onClose, onStarted }: Props) {
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const { data: partners, isLoading } = useQuery({
    queryKey: ['chat-partners'],
    queryFn: async () => {
      const res = await api.get('/chat/partners');
      return res.data.data as ChatPartner[];
    },
    enabled: isOpen,
  });

  const startMutation = useMutation({
    mutationFn: async (partnerId: string) => {
      const res = await api.post('/chat/conversations', { partnerId });
      return res.data.data.conversationId as string;
    },
    onSuccess: (conversationId) => {
      onClose();
      setSearch('');
      onStarted(conversationId);
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Gagal memulai percakapan');
    },
  });

  const filtered = (partners ?? []).filter((p) => {
    const q = search.toLowerCase();
    return (
      p.username.toLowerCase().includes(q) ||
      (p.fullName ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !startMutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Chat Baru</DialogTitle>
          <DialogDescription>Pilih user untuk memulai percakapan.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {error && (
            <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari username / nama..."
              className="pl-10"
            />
          </div>

          <div className="max-h-[320px] overflow-y-auto -mx-1 px-1 space-y-1">
            {isLoading ? (
              <div className="flex justify-center p-6">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-center text-sm text-muted-foreground py-6">Tidak ada user cocok.</p>
            ) : (
              filtered.map((p) => (
                <button
                  key={p.id}
                  onClick={() => startMutation.mutate(p.id)}
                  disabled={startMutation.isPending}
                  className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-muted/60 transition-colors text-left"
                >
                  {p.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.avatarUrl.startsWith('http') ? p.avatarUrl : `${API_ORIGIN}${p.avatarUrl}`}
                      alt=""
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                      {(p.fullName || p.username).slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium text-foreground truncate">
                        {p.fullName || p.username}
                      </p>
                      {roleBadge(p.role)}
                    </div>
                    <p className="text-xs text-muted-foreground">@{p.username}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
