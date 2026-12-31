'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { PppoeSubscription } from '@/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, QrCode, Banknote } from 'lucide-react';
import axios from 'axios';

interface Props {
  subscription: PppoeSubscription;
  isOpen: boolean;
  onClose: () => void;
}

export function RenewPppoeDialog({ subscription, isOpen, onClose }: Props) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'QRIS' | 'CASH'>('QRIS');

  const mutation = useMutation({
    mutationFn: async (method: 'QRIS' | 'CASH') => {
      const res = await api.post('/transactions/pppoe-renewal', {
        subscriptionId: subscription.id,
        paymentMethod: method,
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      router.push(`/customer/transactions/${data.transactionId}`);
    },
    onError: (err) => {
      if (axios.isAxiosError(err)) setError(err.response?.data?.message || 'Gagal memproses');
      else setError('Terjadi kesalahan');
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Perpanjang Langganan</DialogTitle>
          <DialogDescription>Pilih metode pembayaran untuk {subscription.username}</DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          <div className="bg-muted/40 p-4 rounded-lg flex justify-between items-center">
            <div>
              <p className="font-semibold">{subscription.profile?.name}</p>
              <p className="text-sm text-muted-foreground">1 Bulan</p>
            </div>
            <p className="text-lg font-bold text-blue-600">{formatRupiah(subscription.profile?.price || 0)}</p>
          </div>

          {error && <div className="text-red-600 text-sm bg-red-50 p-2 rounded">{error}</div>}

          <div className="space-y-3">
            <label className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer ${paymentMethod === 'QRIS' ? 'border-blue-600 bg-blue-600/10' : 'border-border'}`}>
              <input type="radio" checked={paymentMethod === 'QRIS'} onChange={() => setPaymentMethod('QRIS')} className="hidden" />
              <QrCode className="w-6 h-6 text-blue-600" />
              <div>
                <p className="font-semibold">QRIS (Otomatis)</p>
                <p className="text-xs text-muted-foreground">Aktif langsung setelah bayar</p>
              </div>
            </label>

            <label className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer ${paymentMethod === 'CASH' ? 'border-blue-600 bg-blue-600/10' : 'border-border'}`}>
              <input type="radio" checked={paymentMethod === 'CASH'} onChange={() => setPaymentMethod('CASH')} className="hidden" />
              <Banknote className="w-6 h-6 text-green-600" />
              <div>
                <p className="font-semibold">Tunai / Transfer Manual</p>
                <p className="text-xs text-muted-foreground">Upload bukti, admin akan konfirmasi</p>
              </div>
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>Batal</Button>
          <Button onClick={() => mutation.mutate(paymentMethod)} disabled={mutation.isPending} className="bg-blue-600">
            {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Lanjutkan'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}