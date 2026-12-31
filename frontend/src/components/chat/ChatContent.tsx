'use client';

import { Skeleton } from '@/components/ui/skeleton';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, API_ORIGIN } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NewChatDialog } from '@/components/chat/NewChatDialog';
import { useChatEnabled } from '@/hooks/useAppName';
import { Loader2, MessageSquarePlus, Send, ArrowLeft, MessagesSquare, PanelLeftClose, PanelLeftOpen, Sparkles, Bot } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSocket } from '@/hooks/useSocket';
import type { ChatConversationSummary, ChatMessage } from '@/types';

const roleBadge = (role: string) => {
  if (role === 'ADMIN') return <Badge className="bg-purple-600 text-[10px]">Admin</Badge>;
  if (role === 'RESELLER') return <Badge className="bg-blue-600 text-[10px]">Reseller</Badge>;
  return <Badge variant="secondary" className="text-[10px]">Customer</Badge>;
};

function avatarSrc(url?: string | null) {
  if (!url) return null;
  return url.startsWith('http') ? url : `${API_ORIGIN}${url}`;
}

function PartnerAvatar({
  partner,
  className,
  textClass,
}: {
  partner: { fullName: string | null; username: string; avatarUrl?: string | null };
  className: string;
  textClass: string;
}) {
  const src = avatarSrc(partner.avatarUrl);
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={`${className} object-cover`} />;
  }
  return (
    <div className={`${className} bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center ${textClass}`}>
      {(partner.fullName || partner.username).slice(0, 2).toUpperCase()}
    </div>
  );
}

function initials(name: string) {
  return name.slice(0, 2).toUpperCase();
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

/** Indikator "sedang mengetik" — tidak disimpan ke database, hanya status sementara */
function TypingBubble({ kind, label }: { kind: 'partner' | 'ai'; label?: string }) {
  const isAi = kind === 'ai';
  return (
    <div className="flex justify-start" aria-live="polite">
      <div
        className={cn(
          'max-w-[75%] px-3.5 py-2 rounded-2xl rounded-bl-md text-sm shadow-sm',
          isAi
            ? 'bg-violet-500/10 border border-violet-300/60 text-foreground'
            : 'bg-card border text-foreground'
        )}
      >
        <p
          className={cn(
            'text-[10px] font-semibold flex items-center gap-1 mb-1',
            isAi ? 'text-violet-600 dark:text-violet-400' : 'text-muted-foreground'
          )}
        >
          {isAi ? (
            <>
              <Bot className="w-3 h-3" /> {label || 'Asisten AI sedang mengetik'}
            </>
          ) : (
            label || 'Sedang mengetik'
          )}
        </p>
        <span className="flex items-center gap-1 h-4">
          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-45 animate-bounce [animation-delay:-0.3s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-45 animate-bounce [animation-delay:-0.15s]" />
          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-45 animate-bounce" />
        </span>
      </div>
    </div>
  );
}

/** Konten halaman chat — dipakai semua role */
export function ChatContent() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiDismissed, setAiDismissed] = useState<Set<string>>(new Set());
  const [typingPartnerId, setTypingPartnerId] = useState<string | null>(null);
  const [typingSeenAt, setTypingSeenAt] = useState(0);
  const [aiReplyTypingId, setAiReplyTypingId] = useState<string | null>(null);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const typingTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastTypingSent = useRef<Map<string, number>>(new Map());
  const bottomRef = useRef<HTMLDivElement>(null);
  const chatEnabled = useChatEnabled();

  const { data: conversations, isLoading } = useQuery({
    queryKey: ['chat-conversations'],
    queryFn: async () => {
      const res = await api.get('/chat/conversations');
      return res.data.data as ChatConversationSummary[];
    },
    refetchInterval: 30_000,
  });

  const selected = conversations?.find((c) => c.id === selectedId) ?? null;

  // Seed status online dari data daftar percakapan (di-refresh tiap 30 dtk);
  // event chat:presence kemudian memutakhirkan set ini secara real-time.
  useEffect(() => {
    if (!conversations) return;
    setOnlineIds(new Set(conversations.filter((c) => c.partnerOnline).map((c) => c.partner.id)));
  }, [conversations]);

  const { data: messages } = useQuery({
    queryKey: ['chat-messages', selectedId],
    queryFn: async () => {
      const res = await api.get(`/chat/conversations/${selectedId}/messages`);
      return res.data.data as ChatMessage[];
    },
    enabled: !!selectedId,
  });

  // WebSocket real-time: saat pesan baru masuk, update query cache langsung
  const socket = useSocket();
  const stopTyping = useCallback((conversationId: string | null) => {
    if (!conversationId) return;
    socket?.emit('chat:typing', { conversationId, isTyping: false });
  }, [socket]);

  useEffect(() => {
    if (!socket) return;
    const handler = (data: {
      conversationId: string;
      message: { id: string; senderId: string; body: string; createdAt: string; isFromAi?: boolean };
    }) => {
      // Update messages cache
      queryClient.setQueryData<ChatMessage[]>(
        ['chat-messages', data.conversationId],
        (old) => {
          if (!old) return old;
          if (old.some((m) => m.id === data.message.id)) return old;
          return [...old, data.message];
        }
      );
      if (data.message.senderId !== user?.id || data.message.isFromAi) {
        setTypingPartnerId((current) => current === data.conversationId ? null : current);
        setAiReplyTypingId((current) => current === data.conversationId ? null : current);
      }
      // Refresh conversations list (preview + unread count)
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['chat-unread'] });
    };
    const typingHandler = (data: { conversationId: string; userId: string; isTyping: boolean }) => {
      if (data.userId === user?.id) return;
      // timestamp membuat auto-expire ikut ter-reset di setiap start baru
      // (setState dgn nilai sama tidak memicu re-render/effect).
      if (data.isTyping) {
        setTypingPartnerId(data.conversationId);
        setTypingSeenAt(Date.now());
      } else {
        setTypingPartnerId((current) => current === data.conversationId ? null : current);
      }
    };
    const replyStatusHandler = (data: { conversationId: string; responder: 'AI' | 'ADMIN'; isTyping: boolean }) => {
      if (data.responder !== 'AI') return;
      setAiReplyTypingId((current) => data.isTyping ? data.conversationId : current === data.conversationId ? null : current);
    };
    // Mode percakapan berubah: refresh daftar; kalau admin ambil alih, indikator AI padam.
    const modeHandler = (data?: { conversationId?: string; mode?: 'ADMIN' | 'AI' }) => {
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
      if (data?.mode === 'ADMIN') {
        setAiReplyTypingId((current) =>
          data.conversationId ? (current === data.conversationId ? null : current) : null
        );
      }
    };
    // Admin baru online hanya menyegarkan daftar — AI bisa saja masih mengetik.
    const adminOnlineHandler = () => {
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
    };
    // Status online partner berubah (konek/putus) → perbarui set lokal
    const presenceHandler = (data: { userId: string; online: boolean }) => {
      setOnlineIds((current) => {
        const next = new Set(current);
        if (data.online) next.add(data.userId);
        else next.delete(data.userId);
        return next;
      });
    };
    socket.on('chat:message', handler);
    socket.on('chat:typing', typingHandler);
    socket.on('chat:reply_status', replyStatusHandler);
    socket.on('chat:mode_changed', modeHandler);
    socket.on('chat:admin_online', adminOnlineHandler);
    socket.on('chat:presence', presenceHandler);
    return () => {
      socket.off('chat:message', handler);
      socket.off('chat:typing', typingHandler);
      socket.off('chat:reply_status', replyStatusHandler);
      socket.off('chat:mode_changed', modeHandler);
      socket.off('chat:admin_online', adminOnlineHandler);
      socket.off('chat:presence', presenceHandler);
    };
  }, [socket, queryClient, selectedId, user?.id]);

  const modeMutation = useMutation({
    mutationFn: async ({ convId, mode }: { convId: string; mode: 'ADMIN' | 'AI' }) => {
      await api.post(`/chat/conversations/${convId}/mode`, { mode });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
    },
    onError: () => toast.error('Gagal mengubah mode percakapan'),
  });

  // Status typing: kirim "start" maksimal sekali per 2 detik, lalu "stop" bila diam 4,5 detik.
  // Berlaku dua arah — admin mengetik terlihat oleh pelanggan, dan sebaliknya.
  useEffect(() => {
    const timer = typingTimers.current.get(selectedId || '');
    if (timer) clearTimeout(timer);

    if (!selectedId || !draft.trim()) {
      stopTyping(selectedId);
      return;
    }

    const now = Date.now();
    const lastSent = lastTypingSent.current.get(selectedId) ?? 0;
    if (now - lastSent > 2000) {
      socket?.emit('chat:typing', { conversationId: selectedId, isTyping: true });
      lastTypingSent.current.set(selectedId, now);
    }
    const timeout = setTimeout(() => stopTyping(selectedId), 4500);
    typingTimers.current.set(selectedId, timeout);

    return () => {
      clearTimeout(timeout);
      typingTimers.current.delete(selectedId);
    };
  }, [draft, selectedId, socket, stopTyping]);

  // Bersihkan status lokal ketika berpindah percakapan atau unmount.
  useEffect(() => {
    setTypingPartnerId(null);
    setAiReplyTypingId(null);
    return () => {
      socket?.emit('chat:typing', { conversationId: selectedId, isTyping: false });
      const timer = typingTimers.current.get(selectedId || '');
      if (timer) clearTimeout(timer);
      typingTimers.current.delete(selectedId || '');
    };
  }, [selectedId, socket]);

  // Auto-expire partner typing bila event stop hilang (mis. reconnect);
  // re-arm setiap start baru berkat perubahan typingSeenAt.
  useEffect(() => {
    if (!typingPartnerId) return;
    const timeout = setTimeout(() => setTypingPartnerId(null), 8_000);
    return () => clearTimeout(timeout);
  }, [typingPartnerId, typingSeenAt]);

  // AI pending timeout: jaga UI tetap pulih jika event selesai terlewat.
  useEffect(() => {
    if (!aiReplyTypingId) return;
    const timeout = setTimeout(() => setAiReplyTypingId(null), 45_000);
    return () => clearTimeout(timeout);
  }, [aiReplyTypingId]);

  // Auto-scroll ke pesan terbaru
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages?.length, selectedId]);

  const aiSuggestMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/admin/ai/smart-reply', { conversationId: selectedId });
      return res.data.data.suggestions as string[];
    },
    onSuccess: (s) => setAiSuggestions(s),
    onError: (err: any) =>
      toast.error(err?.response?.data?.message || 'Gagal mengambil saran AI'),
  });

  const clearSuggestions = () => setAiSuggestions([]);

  const sendMutation = useMutation({
    mutationFn: async (body: string) => {
      await api.post(`/chat/conversations/${selectedId}/messages`, { body });
    },
    onSuccess: () => {
      setDraft('');
      setAiSuggestions([]);
      queryClient.invalidateQueries({ queryKey: ['chat-messages', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['chat-unread'] });
    },
    onError: () => toast.error('Gagal mengirim pesan'),
  });

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || !selectedId) return;
    stopTyping(selectedId);
    sendMutation.mutate(body);
  };

  if (!chatEnabled) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="border shadow-sm">
          <CardContent className="flex flex-col items-center py-16 text-muted-foreground gap-3">
            <MessagesSquare className="w-14 h-14 opacity-25" />
            <p className="font-medium text-foreground">Fitur chat dinonaktifkan</p>
            <p className="text-sm">Admin sedang menutup layanan chat. Silakan coba lagi nanti.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <div className={`grid gap-4 h-[calc(100vh-10rem)] min-h-[480px] ${listCollapsed ? "lg:grid-cols-[1fr]" : "lg:grid-cols-[320px,1fr]"}`}>
        {/* Daftar percakapan */}
        <Card
          className={cn(
            'flex flex-col overflow-hidden border shadow-sm',
            selectedId && 'hidden lg:flex',
            listCollapsed && 'lg:hidden'
          )}
        >
          <div className="p-4 border-b flex items-center justify-between">
            <h2 className="font-semibold">Percakapan</h2>
            <div className="flex items-center gap-1">
              <Button size="sm" className="bg-blue-600 h-8" onClick={() => setShowNewChat(true)}>
                <MessageSquarePlus className="w-4 h-4 mr-1" /> Baru
              </Button>
              <Button
                variant="ghost" size="icon" className="hidden lg:inline-flex h-8 w-8 text-muted-foreground"
                title="Sembunyikan daftar percakapan"
                onClick={() => setListCollapsed(true)}
              >
                <PanelLeftClose className="w-4 h-4" />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="space-y-3 p-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}</div>
            ) : !conversations || conversations.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-muted-foreground px-4 text-center">
                <MessagesSquare className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm">Belum ada percakapan.</p>
                <p className="text-xs mt-1">Klik "Baru" untuk mulai chat.</p>
              </div>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={cn(
                    'w-full text-left flex items-center gap-3 px-4 py-3 border-b transition-colors hover:bg-muted/50',
                    c.id === selectedId && 'bg-primary/10'
                  )}
                >
                  <div className="relative shrink-0">
                    <PartnerAvatar partner={c.partner} className="w-10 h-10 rounded-full text-white text-xs font-bold shrink-0" textClass="text-xs" />
                    {onlineIds.has(c.partner.id) && (
                      <span
                        title="Online"
                        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-500 border-2 border-card"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium text-sm text-foreground truncate">
                        {c.partner.fullName || c.partner.username}
                      </p>
                      {roleBadge(c.partner.role)}
                      {c.mode === 'AI' && (
                        <Badge className="bg-violet-600 text-[10px] gap-0.5" title="Percakapan ditangani AI">
                          <Bot className="w-2.5 h-2.5" /> AI
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {c.lastMessage || 'Belum ada pesan'}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] text-muted-foreground">{timeLabel(c.lastMessageAt)}</span>
                    {c.frustrated && (
                      <span className="text-[10px] font-semibold text-red-600" title="Pelanggan frustrasi">
                        ⚠️
                      </span>
                    )}
                    {c.unread > 0 && (
                      <span className="bg-red-500 text-white text-[10px] font-bold rounded-full min-w-5 h-5 px-1.5 flex items-center justify-center">
                        {c.unread > 9 ? '9+' : c.unread}
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        {/* Utas pesan */}
        <Card className={cn('flex flex-col overflow-hidden border shadow-sm', !selectedId && 'hidden lg:flex')}>
          {selected ? (
            <>
              <div className="p-4 border-b flex items-center gap-3">
                <Button
                  variant="ghost" size="icon" className="lg:hidden h-8 w-8"
                  onClick={() => setSelectedId(null)}
                >
                  <ArrowLeft className="w-4 h-4" />
                </Button>
                {listCollapsed && (
                  <Button
                    variant="ghost" size="icon" className="hidden lg:inline-flex h-8 w-8 text-muted-foreground"
                    title="Tampilkan daftar percakapan"
                    onClick={() => setListCollapsed(false)}
                  >
                    <PanelLeftOpen className="w-4 h-4" />
                  </Button>
                )}
                <div className="relative shrink-0">
                  <PartnerAvatar partner={selected.partner} className="w-9 h-9 rounded-full text-white text-xs font-bold" textClass="text-xs" />
                  {onlineIds.has(selected.partner.id) && (
                    <span
                      title="Online"
                      className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-card"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="font-semibold text-foreground truncate">
                      {selected.partner.fullName || selected.partner.username}
                    </p>
                    {roleBadge(selected.partner.role)}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    @{selected.partner.username}
                    {onlineIds.has(selected.partner.id) && (
                      <span className="ml-1.5 font-medium text-green-600 dark:text-green-400">· Online</span>
                    )}
                  </p>
                </div>
                {user?.role === 'ADMIN' && selected.mode === 'AI' && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 border-violet-300 text-violet-600 hover:bg-violet-500/10"
                    title="Ambil alih percakapan dari AI"
                    onClick={() => modeMutation.mutate({ convId: selected.id, mode: 'ADMIN' })}
                    disabled={modeMutation.isPending}
                  >
                    <Bot className="w-4 h-4" />
                    <span className="hidden sm:inline ml-1.5">Ambil Alih</span>
                  </Button>
                )}
                {user?.role === 'ADMIN' && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 text-violet-600 border-violet-300 hover:bg-violet-500/10"
                    title="Minta saran balasan dari AI"
                    onClick={() => {
                      setAiSuggestions([]);
                      aiSuggestMutation.mutate();
                    }}
                    disabled={aiSuggestMutation.isPending}
                  >
                    {aiSuggestMutation.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline ml-1.5">Saran AI</span>
                  </Button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-muted/20">
                {messages?.map((m) => {
                  const mine = m.senderId === user?.id && !m.isFromAi;
                  return (
                    <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                      <div
                        className={cn(
                          'max-w-[75%] px-3.5 py-2 rounded-2xl text-sm shadow-sm',
                          mine
                            ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-md'
                            : m.isFromAi
                              ? 'bg-violet-500/10 border border-violet-300/60 rounded-bl-md text-foreground'
                              : 'bg-card border rounded-bl-md text-foreground'
                        )}
                      >
                        {m.isFromAi && (
                          <p className="text-[10px] font-semibold text-violet-600 dark:text-violet-400 flex items-center gap-1 mb-0.5">
                            <Bot className="w-3 h-3" /> Asisten AI
                          </p>
                        )}
                        <p className="whitespace-pre-line break-words">{m.body}</p>
                        <p className={cn('text-[10px] mt-1', mine ? 'text-white/70' : 'text-muted-foreground')}>
                          {timeLabel(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                {selected.id === aiReplyTypingId && <TypingBubble kind="ai" />}
                {selected.id === typingPartnerId && selected.id !== aiReplyTypingId && (
                  <TypingBubble
                    kind="partner"
                    label={`${selected.partner.fullName || selected.partner.username} sedang mengetik`}
                  />
                )}
                <div ref={bottomRef} />
              </div>

              {aiSuggestions.length > 0 && (
                <div className="px-3 pt-3 flex flex-wrap gap-2">
                  {aiSuggestions.map((sg, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setDraft(sg)}
                      className="text-xs px-3 py-1.5 rounded-full border border-violet-300 text-violet-600 hover:bg-violet-500/10 transition-colors text-left"
                    >
                      {sg}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAiSuggestions([])}
                    className="text-xs px-2 py-1.5 text-muted-foreground hover:text-foreground"
                  >
                    Tutup
                  </button>
                </div>
              )}
              {/* Pilihan saat admin online tapi percakapan masih ditangani AI (sisi customer/reseller) */}
              {user?.role !== 'ADMIN' &&
                selected.partner.role === 'ADMIN' &&
                selected.mode === 'AI' &&
                selected.adminOnline &&
                !aiDismissed.has(selected.id) && (
                  <div className="mx-3 mt-3 rounded-xl border border-violet-300 bg-violet-500/10 px-3.5 py-2.5 flex flex-wrap items-center gap-2">
                    <Bot className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                    <p className="text-xs text-foreground flex-1 min-w-[12rem]">
                      Admin kini online — percakapan ini sedang ditangani AI. Lanjutkan dengan?
                    </p>
                    <Button
                      size="sm"
                      className="h-7 bg-blue-600"
                      disabled={modeMutation.isPending}
                      onClick={() => modeMutation.mutate({ convId: selected.id, mode: 'ADMIN' })}
                    >
                      Bicara dengan Admin
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 border-violet-300 text-violet-600 hover:bg-violet-500/10"
                      onClick={() => setAiDismissed((s) => new Set(s).add(selected.id))}
                    >
                      Lanjut dengan AI
                    </Button>
                  </div>
                )}
              <form onSubmit={handleSend} className="p-3 border-t flex gap-2">
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Tulis pesan..."
                  maxLength={2000}
                  className="flex-1"
                />
                <Button
                  type="submit"
                  size="icon"
                  className="bg-blue-600 shrink-0"
                  disabled={!draft.trim() || sendMutation.isPending}
                >
                  {sendMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </Button>
              </form>
            </>
          ) : (
            <CardContent className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-3">
              <MessagesSquare className="w-14 h-14 opacity-25" />
              <p className="text-sm">Pilih percakapan atau mulai chat baru.</p>
              {listCollapsed && (
                <Button
                  variant="outline" size="sm"
                  className="mt-2"
                  onClick={() => setListCollapsed(false)}
                >
                  <PanelLeftOpen className="w-4 h-4 mr-1.5" /> Tampilkan daftar percakapan
                </Button>
              )}
            </CardContent>
          )}
        </Card>
      </div>

      <NewChatDialog
        isOpen={showNewChat}
        onClose={() => setShowNewChat(false)}
        onStarted={(convId) => {
          setSelectedId(convId);
          queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
        }}
      />
    </div>
  );
}
