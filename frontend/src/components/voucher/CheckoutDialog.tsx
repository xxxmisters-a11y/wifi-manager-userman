'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatRupiah } from '@/lib/utils';
import { VoucherCatalogItem } from '@/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, Wallet, QrCode } from 'lucide-react';
import axios from 'axios';

interface Props {
  voucher: VoucherCatalogItem;
  isOpen: boolean;
  onClose: () => void;
}

export function CheckoutDialog({ voucher, isOpen, onClose }: Props) {
  const router = useRouter();
  const { user } = useAuthStore();
  const [error, setError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'QRIS' | 'SALDO'>('QRIS');

  const isReseller = user?.role === 'RESELLER';
  const balance = parseFloat(user?.balance || '0');
  const price = parseFloat(voucher.price);

  const mutation = useMutation({
    mutationFn: async (method: 'QRIS' | 'SALDO') => {
      const res = await api.post('/transactions/voucher', {
        profileId: voucher.id,
        paymentMethod: method,
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      // Jika sukses, redirect ke halaman detail transaksi
      const basePath = isReseller ? '/reseller' : '/customer';
      router.push(`${basePath}/transactions/${data.transactionId}`);
    },
    onError: (err) => {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || 'Terjadi kesalahan saat memproses pembelian');
      } else {
        setError('Terjadi kesalahan');
      }
    },
  });

  const handleCheckout = () => {
    setError('');
    mutation.mutate(paymentMethod);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Konfirmasi Pembelian</DialogTitle>
          <DialogDescription>Pilih metode pembayaran untuk melanjutkan</DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {/* Ringkasan Voucher */}
          <div className="bg-muted/40 p-4 rounded-lg flex justify-between items-center">
            <div>
              <p className="font-semibold text-foreground">{voucher.name}</p>
              <p className="text-sm text-muted-foreground">Masa aktif: {voucher.validity}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="text-lg font-bold text-blue-600">{formatRupiah(price)}</p>
            </div>
          </div>

          {error && (
            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md border border-destructive/20">
              {error}
            </div>
          )}

          {/* Pilihan Metode Pembayaran */}
          <div className="space-y-3">
            <p className="text-sm font-medium text-foreground">Metode Pembayaran</p>
            
            <label className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${paymentMethod === 'QRIS' ? 'border-blue-600 bg-blue-600/10' : 'border-border hover:border-muted-foreground/40'}`}>
              <input 
                type="radio" 
                name="paymentMethod" 
                value="QRIS" 
                checked={paymentMethod === 'QRIS'} 
                onChange={() => setPaymentMethod('QRIS')}
                className="hidden" 
              />
              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm">
                <QrCode className="w-5 h-5 text-blue-600" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-foreground">QRIS (GoPay)</p>
                <p className="text-xs text-muted-foreground">Scan QR dengan aplikasi e-wallet</p>
              </div>
            </label>

            {isReseller && (
              <label className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${paymentMethod === 'SALDO' ? 'border-blue-600 bg-blue-600/10' : 'border-border hover:border-muted-foreground/40'} ${balance < price ? 'opacity-50 cursor-not-allowed' : ''}`}>
                <input 
                  type="radio" 
                  name="paymentMethod" 
                  value="SALDO" 
                  checked={paymentMethod === 'SALDO'} 
                  onChange={() => setPaymentMethod('SALDO')}
                  disabled={balance < price}
                  className="hidden" 
                />
                <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm">
                  <Wallet className="w-5 h-5 text-blue-600" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-foreground">Saldo Reseller</p>
                  <p className="text-xs text-muted-foreground">
                    Saldo Anda: {formatRupiah(balance)} {balance < price && '(Tidak cukup)'}
                  </p>
                </div>
              </label>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Batal
          </Button>
          <Button onClick={handleCheckout} disabled={mutation.isPending} className="bg-blue-600 hover:bg-blue-700">
            {mutation.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Memproses...
              </>
            ) : (
              'Lanjutkan'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}