'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, QrCode, Banknote } from 'lucide-react';
import { formatRupiah } from '@/lib/utils';

export default function ResellerTopup() {
  useProtectedRoute(['RESELLER']);
  const router = useRouter();
  const [amount, setAmount] = useState<number | ''>('');
  const [method, setMethod] = useState<'QRIS' | 'CASH'>('QRIS');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: async () => {
      if (!amount || amount < 10000) throw new Error('Minimal top up Rp10.000');
      const res = await api.post('/transactions/topup', {
        amount: Number(amount),
        paymentMethod: method,
        note: method === 'CASH' ? note : undefined,
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      // Jika CASH, arahkan ke detail untuk upload bukti. Jika QRIS, arahkan ke QR.
      router.push(`/reseller/transactions/${data.transactionId}`);
    },
    onError: (err: any) => {
      setError(err.message || 'Gagal membuat transaksi');
    },
  });

  return (
    <>
      <Header title="Top Up Saldo" description="Tambahkan saldo untuk pembelian voucher" />
      <div className="p-6 max-w-lg">
        <Card>
          <CardHeader>
            <CardTitle>Form Top Up</CardTitle>
            <CardDescription>Pilih nominal dan metode pembayaran</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>}
            
            <div className="space-y-2">
              <Label>Nominal Top Up</Label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-muted-foreground font-medium">Rp</span>
                <Input 
                  type="number" 
                  className="pl-10 text-lg font-semibold" 
                  placeholder="100000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value ? Number(e.target.value) : '')}
                />
              </div>
              <p className="text-xs text-muted-foreground">Minimal Rp10.000</p>
            </div>

            <div className="space-y-3">
              <Label>Metode Pembayaran</Label>
              <div className="grid grid-cols-2 gap-3">
                <div 
                  onClick={() => setMethod('QRIS')}
                  className={`p-4 border-2 rounded-xl cursor-pointer flex flex-col items-center gap-2 transition-all ${method === 'QRIS' ? 'border-blue-600 bg-blue-600/10' : 'border-border hover:border-muted-foreground/40'}`}
                >
                  <QrCode className={`w-8 h-8 ${method === 'QRIS' ? 'text-blue-600' : 'text-muted-foreground'}`} />
                  <span className="font-semibold">QRIS</span>
                  <span className="text-xs text-muted-foreground text-center">Otomatis 24 Jam</span>
                </div>
                <div 
                  onClick={() => setMethod('CASH')}
                  className={`p-4 border-2 rounded-xl cursor-pointer flex flex-col items-center gap-2 transition-all ${method === 'CASH' ? 'border-blue-600 bg-blue-600/10' : 'border-border hover:border-muted-foreground/40'}`}
                >
                  <Banknote className={`w-8 h-8 ${method === 'CASH' ? 'text-blue-600' : 'text-muted-foreground'}`} />
                  <span className="font-semibold">Tunai</span>
                  <span className="text-xs text-muted-foreground text-center">Konfirmasi Manual</span>
                </div>
              </div>
            </div>

            {method === 'CASH' && (
              <div className="space-y-2">
                <Label>Catatan (Opsional)</Label>
                <Input 
                  placeholder="Contoh: Setor tunai di kantor pusat" 
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            )}

            <Button 
              className="w-full" 
              size="lg" 
              onClick={() => mutation.mutate()} 
              disabled={mutation.isPending || !amount}
            >
              {mutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : `Top Up ${amount ? formatRupiah(amount) : ''}`}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}