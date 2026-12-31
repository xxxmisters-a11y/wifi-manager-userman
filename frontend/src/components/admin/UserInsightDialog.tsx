'use client';

import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, Sparkles } from 'lucide-react';

interface Props {
  user: { id: string; username: string; fullName: string | null } | null;
  isOpen: boolean;
  onClose: () => void;
}

/** Dialog Analisis AI: insight perilaku pelanggan untuk admin */
export function UserInsightDialog({ user, isOpen, onClose }: Props) {
  const [insight, setInsight] = useState<string | null>(null);
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/admin/ai/user-insight', { userId: user!.id });
      return res.data.data.insight as string;
    },
    onSuccess: (text) => setInsight(text),
    onError: (err: any) =>
      setError(err?.response?.data?.message || 'Gagal menganalisis. Pastikan AI aktif di Pengaturan.'),
  });

  // Jalankan analisis otomatis saat dialog dibuka
  useEffect(() => {
    if (isOpen && user) {
      setInsight(null);
      setError('');
      mutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user?.id]);

  const close = () => {
    setInsight(null);
    setError('');
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-600" /> Analisis AI — {user?.fullName || user?.username}
          </DialogTitle>
        </DialogHeader>

        {mutation.isPending ? (
          <div className="flex flex-col items-center py-10 gap-3 text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin text-violet-600" />
            <p className="text-sm">AI sedang menganalisis data pelanggan...</p>
          </div>
        ) : error ? (
          <p className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg">{error}</p>
        ) : insight ? (
          <p className="text-sm text-foreground whitespace-pre-line leading-relaxed bg-violet-500/5 border border-violet-500/20 rounded-lg p-4">
            {insight}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button variant="ghost" onClick={close}>Tutup</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
