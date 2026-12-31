'use client';

import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Send, Sparkles, Bot, User } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS = [
  'Bagaimana pendapatan hari ini dibanding kemarin?',
  'Paket voucher mana yang stoknya paling sedikit?',
  'Siapa saja yang tagihannya belum dibayar?',
  'Beri insight penjualan minggu ini',
];

export default function AdminAiAssistant() {
  useProtectedRoute(['ADMIN']);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const copilotMutation = useMutation({
    mutationFn: async (message: string) => {
      const res = await api.post('/admin/ai/copilot', { message });
      return res.data.data.answer as string;
    },
    onSuccess: (answer) => {
      setMessages((m) => [...m, { role: 'assistant', content: answer }]);
    },
    onError: (err: any) => {
      setMessages((m) => [
        ...m,
        { role: 'assistant', content: err?.response?.data?.message || 'Terjadi kesalahan. Coba lagi.' },
      ]);
    },
  });

  const send = (text?: string) => {
    const msg = (text ?? draft).trim();
    if (!msg || copilotMutation.isPending) return;
    setMessages((m) => [...m, { role: 'user', content: msg }]);
    setDraft('');
    copilotMutation.mutate(msg);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  return (
    <>
      <Header title="AI Assistant" description="Tanya apa saja tentang data bisnis Anda" />
      <div className="p-4 md:p-6 max-w-3xl mx-auto h-[calc(100vh-10rem)] flex flex-col">
        {/* Chat area */}
        <Card className="flex-1 flex flex-col overflow-hidden border shadow-sm">
          <CardContent className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/20">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3 py-10">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shadow-lg">
                  <Sparkles className="w-7 h-7 text-white" />
                </div>
                <p className="font-medium text-foreground">Tanya apa hari ini?</p>
                <p className="text-sm text-center max-w-sm">
                  Tanyakan pendapatan, stok voucher, tagihan, atau aktivitas user — saya akan ambil dari data nyata.
                </p>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={cn('flex gap-2.5', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                {m.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 text-white" />
                  </div>
                )}
                <div
                  className={cn(
                    'max-w-[80%] px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-line',
                    m.role === 'user'
                      ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-md'
                      : 'bg-card border rounded-bl-md text-foreground'
                  )}
                >
                  {m.content}
                </div>
                {m.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-muted-foreground" />
                  </div>
                )}
              </div>
            ))}

            {copilotMutation.isPending && (
              <div className="flex gap-2.5 justify-start">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div className="bg-card border rounded-2xl rounded-bl-md px-4 py-3">
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </CardContent>

          {/* Quick prompts saat kosong */}
          <div className="p-3 border-t flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => send(p)}
                disabled={copilotMutation.isPending}
                className="text-xs px-3 py-1.5 rounded-full border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="p-3 border-t flex gap-2"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Tanya tentang pendapatan, stok, tagihan..."
              className="flex-1 h-11 rounded-lg border border-input bg-background px-4 text-sm"
              maxLength={1000}
            />
            <Button type="submit" size="icon" className="bg-violet-600 shrink-0 h-11 w-11" disabled={!draft.trim() || copilotMutation.isPending}>
              {copilotMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
