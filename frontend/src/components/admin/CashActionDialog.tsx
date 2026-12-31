'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { Transaction } from '@/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';

interface Props {
  transaction: Transaction;
  actionType: 'CONFIRM' | 'REJECT';
  isOpen: boolean;
  onClose: () => void;
}

export function CashActionDialog({ transaction, actionType, isOpen, onClose }: Props) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: async () => {
      if (actionType === 'CONFIRM') {
        await api.post(`/admin/transactions/${transaction.id}/confirm-cash`, { note: note || undefined });
      } else {
        if (!note.trim()) throw new Error('Alasan penolakan wajib diisi');
        await api.post(`/admin/transactions/${transaction.id}/reject-cash`, { reason: note });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-pending-cash'] });
      onClose();
    },
    onError: (err: any) => {
      setError(err.message || 'Terjadi kesalahan');
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>
            {actionType === 'CONFIRM' ? 'Konfirmasi Pembayaran' : 'Tolak Pembayaran'}
          </DialogTitle>
          <DialogDescription>
            Transaksi {transaction.referenceId} sebesar <strong>{formatRupiah(transaction.finalAmount)}</strong>
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>}
          
          <div className="space-y-2">
            <Label>{actionType === 'CONFIRM' ? 'Catatan Admin (Opsional)' : 'Alasan Penolakan (Wajib)'}</Label>
            <Input
              placeholder={actionType === 'CONFIRM' ? 'Misal: Diterima oleh Admin A' : 'Misal: Bukti transfer tidak valid'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Batal</Button>
          <Button 
            onClick={() => mutation.mutate()} 
            disabled={mutation.isPending}
            className={actionType === 'CONFIRM' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}
          >
            {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : (actionType === 'CONFIRM' ? 'Konfirmasi Terima' : 'Tolak Transaksi')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}