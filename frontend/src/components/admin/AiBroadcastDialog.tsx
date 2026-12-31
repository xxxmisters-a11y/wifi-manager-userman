'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Sparkles, Send, Megaphone, Users, CheckCircle2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

interface Draft {
  title: string;
  body: string;
  audience: 'ALL' | 'CUSTOMER' | 'RESELLER';
}

/**
 * Dialog "Buat dengan AI" di halaman Info & Pengumuman:
 * poin kasar → AI menulis draf (judul + isi, bisa diedit) →
 * terbitkan ke Info dan/atau broadcast WhatsApp dengan konfirmasi.
 */
export function AiDraftDialog({ isOpen, onClose }: Props) {
  const queryClient = useQueryClient();
  const [points, setPoints] = useState('');
  const [tone, setTone] = useState('formal');
  const [audience, setAudience] = useState('ALL');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [waResult, setWaResult] = useState<{ sent: number; failed: number; total: number } | null>(null);
  const [waConfirm, setWaConfirm] = useState(false);

  const { data: users } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const res = await api.get('/admin/users');
      return res.data.data as Array<{ id: string; role: string; isActive: boolean; phone: string | null }>;
    },
    enabled: isOpen,
  });

  const recipients = (users ?? []).filter(
    (u) =>
      u.isActive &&
      u.phone &&
      (audience === 'ALL' || u.role === audience) &&
      u.phone.replace(/\D/g, '').length >= 8
  ).length;

  const draftMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/admin/ai/draft-announcement', { points, tone, audience });
      return res.data.data as Draft;
    },
    onSuccess: (d) => setDraft(d),
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal membuat draf'),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      await api.post('/admin/infos', {
        title: draft!.title,
        body: draft!.body,
        audience: draft!.audience,
        isActive: true,
      });
    },
    onSuccess: () => {
      toast.success('Pengumuman terbit di Info');
      queryClient.invalidateQueries({ queryKey: ['admin-infos'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal menerbitkan'),
  });

  const broadcastMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/admin/ai/broadcast-wa', {
        message: draft!.body,
        audience: draft!.audience,
      });
      return res.data.data as { sent: number; failed: number; total: number };
    },
    onSuccess: (d) => {
      setWaResult(d);
      setWaConfirm(false);
      toast.success(`Broadcast selesai: ${d.sent} terkirim`);
    },
    onError: (err: any) => {
      setWaConfirm(false);
      toast.error(err?.response?.data?.message || 'Gagal broadcast');
    },
  });

  const close = () => {
    setPoints('');
    setDraft(null);
    setWaResult(null);
    setWaConfirm(false);
    onClose();
  };

  const canGenerate = points.trim().length >= 5;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-[560px] max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-600" /> Buat dengan AI
          </DialogTitle>
          <DialogDescription>
            Tulis poin kasar, AI menyusun pengumuman rapi — edit draf sebelum terbit/broadcast.
          </DialogDescription>
        </DialogHeader>

        {/* Langkah 1: poin & gaya */}
        {!draft && (
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Poin Kasar *</Label>
              <textarea
                value={points}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setPoints(e.target.value)}
                placeholder={'Contoh:\n- promo lebaran diskon 20%\n- berlaku sampai akhir bulan\n- min beli 2 voucher'}
                className="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                maxLength={1000}
              />
              <p className="text-xs text-muted-foreground">{points.length}/1000 karakter</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Gaya Bahasa</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                >
                  <option value="formal">Formal</option>
                  <option value="santai">Santai</option>
                  <option value="promosi">Promosi</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Target</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                >
                  <option value="ALL">Semua</option>
                  <option value="CUSTOMER">Customer</option>
                  <option value="RESELLER">Reseller</option>
                </select>
              </div>
            </div>
            <Button
              className="w-full bg-violet-600 hover:bg-violet-700"
              disabled={!canGenerate || draftMutation.isPending}
              onClick={() => draftMutation.mutate()}
            >
              {draftMutation.isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Menulis...</>
              ) : (
                <><Sparkles className="w-4 h-4 mr-2" /> Tulis dengan AI</>
              )}
            </Button>
          </div>
        )}

        {/* Langkah 2: draf hasil AI (bisa diedit) */}
        {draft && (
          <div className="space-y-4 py-2">
            {waResult && (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
                <p className="text-sm text-foreground">
                  Broadcast terkirim: <b>{waResult.sent} berhasil</b>, {waResult.failed} gagal dari {waResult.total} penerima.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <Label>Judul</Label>
              <Input value={draft.title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, title: e.target.value })} maxLength={120} />
            </div>
            <div className="space-y-2">
              <Label>Isi Pengumuman</Label>
              <textarea
                value={draft.body}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDraft({ ...draft, body: e.target.value })}
                className="flex min-h-[180px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                maxLength={2000}
              />
              <p className="text-xs text-muted-foreground">{draft.body.length}/2000 karakter — bisa diedit manual.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Target Info</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={draft.audience}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDraft({ ...draft, audience: e.target.value as Draft['audience'] })}
                >
                  <option value="ALL">Semua</option>
                  <option value="CUSTOMER">Customer</option>
                  <option value="RESELLER">Reseller</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Penerima WA: {recipients} nomor</Label>
                <div className="flex items-center h-10 px-3 rounded-md border bg-muted/30 text-sm text-muted-foreground gap-2">
                  <Users className="w-4 h-4" /> sesuai target
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <Button
                className="bg-blue-600 hover:bg-blue-700"
                disabled={publishMutation.isPending || draft.title.length < 3 || draft.body.length < 5}
                onClick={() => publishMutation.mutate()}
              >
                {publishMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Megaphone className="w-4 h-4 mr-2" />
                )}
                Terbitkan ke Info
              </Button>

              {!waResult && recipients > 0 && !waConfirm && (
                <Button
                  variant="outline"
                  disabled={broadcastMutation.isPending}
                  onClick={() => setWaConfirm(true)}
                >
                  <Send className="w-4 h-4 mr-2" /> Broadcast ke WhatsApp ({recipients} penerima)
                </Button>
              )}

              {waConfirm && (
                <div className="p-3 rounded-lg border border-orange-500/30 bg-orange-500/5 space-y-2">
                  <p className="text-sm text-foreground">
                    Kirim pesan ini ke <b>{recipients} nomor</b> WhatsApp ({audience === 'ALL' ? 'semua role' : audience.toLowerCase()})?
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="destructive" size="sm"
                      onClick={() => broadcastMutation.mutate()}
                      disabled={broadcastMutation.isPending}
                    >
                      {broadcastMutation.isPending ? (
                        <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Mengirim...</>
                      ) : (
                        'Ya, Kirim'
                      )}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setWaConfirm(false)}>Batal</Button>
                  </div>
                </div>
              )}

              {recipients === 0 && (
                <p className="text-xs text-muted-foreground">
                  Tidak ada penerima WA untuk target ini — pastikan user punya nomor HP di profilenya.
                </p>
              )}

              <Button variant="ghost" onClick={() => setDraft(null)}>
                Tulis Ulang
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
