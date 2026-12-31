'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Plus, Minus } from 'lucide-react';

interface Props {
  user: any;
  isOpen: boolean;
  onClose: () => void;
}

export function AdjustBalanceDialog({ user, isOpen, onClose }: Props) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: async (payload: { amount: number; note: string }) => {
      const res = await api.post(`/admin/users/${user.id}/adjust-balance`, payload);
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(
        `Saldo ${user.username}: ${formatRupiah(res.data.balanceBefore)} → ${formatRupiah(res.data.balanceAfter)}`
      );
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      onClose();
      setAmount(0);
      setNote('');
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Gagal menyesuaikan saldo');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (amount === 0) {
      setError('Jumlah tidak boleh 0');
      return;
    }
    if (note.trim().length < 3) {
      setError('Catatan wajib diisi (min. 3 karakter)');
      return;
    }
    mutation.mutate({ amount, note: note.trim() });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Atur Saldo — {user.username}</DialogTitle>
          <DialogDescription>
            Saldo saat ini: <span className="font-semibold">{formatRupiah(user.balance)}</span>. Setiap penyesuaian tercatat di mutasi saldo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          {error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>}

          <div className="space-y-2">
            <Label>Jumlah (bisa negatif untuk mengurangi)</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setAmount((a) => -Math.abs(a || 0))}
                title="Ubah tanda menjadi kurang"
              >
                <Minus className="w-4 h-4" />
              </Button>
              <Input
                inputMode="numeric"
                value={amount.toLocaleString('id-ID')}
                onChange={(e) => {
                  const negative = e.target.value.trim().startsWith('-');
                  const abs = Number(e.target.value.replace(/\D/g, '')) || 0;
                  setAmount(negative ? -abs : abs);
                }}
                className={amount < 0 ? 'text-red-600' : 'text-green-600'}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setAmount((a) => Math.abs(a || 0))}
                title="Ubah tanda menjadi tambah"
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Preview: {formatRupiah((Number(user.balance) || 0) + amount)}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Catatan *</Label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: setor tunai di counter"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
              Batal
            </Button>
            <Button type="submit" className="bg-blue-600" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Simpan Penyesuaian'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
