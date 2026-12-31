'use client';

import { useState } from 'react';
import { useAdminVoucherProfiles, useGenerateBatch } from '@/hooks/useAdminVouchers';
import { formatRupiah } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import axios from 'axios';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function GenerateBatchDialog({ isOpen, onClose }: Props) {
  const { data: profiles, isLoading: isLoadingProfiles } = useAdminVoucherProfiles();
  const generateMutation = useGenerateBatch();

  const [profileId, setProfileId] = useState('');
  const [quantity, setQuantity] = useState<number | ''>(10);
  const [label, setLabel] = useState('');
  const [isOffline, setIsOffline] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!profileId) return setError('Pilih profil voucher');
    if (!quantity || quantity < 1) return setError('Jumlah minimal 1');

    try {
      const res = await generateMutation.mutateAsync({
        profileId,
        quantity: Number(quantity),
        batchLabel: label || undefined,
        isOffline,
      });
      setResult(res);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || 'Gagal generate batch');
      } else {
        setError('Terjadi kesalahan');
      }
    }
  };

  const handleClose = () => {
    setResult(null);
    setProfileId('');
    setQuantity(10);
    setLabel('');
    setIsOffline(false);
    setError('');
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-[425px]">
        {result ? (
          // View Sukses
          <div className="text-center py-6 space-y-4">
            <div className="flex justify-center">
              <CheckCircle2 className="w-16 h-16 text-green-500" />
            </div>
            <DialogTitle className="text-xl">Batch Berhasil Dibuat</DialogTitle>
            <div className="bg-muted/40 p-4 rounded-lg text-sm space-y-2 border">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Batch ID</span>
                <span className="font-mono font-medium">{result.batchId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Dibuat</span>
                <span className="font-bold text-green-600">{result.totalCreated}</span>
              </div>
              {result.totalFailed > 0 && (
                <div className="flex justify-between text-red-600">
                  <span>Gagal</span>
                  <span className="font-bold">{result.totalFailed}</span>
                </div>
              )}
            </div>
            <Button onClick={handleClose} className="w-full">Tutup</Button>
          </div>
        ) : (
          // Form View
          <>
            <DialogHeader>
              <DialogTitle>Generate Batch Voucher</DialogTitle>
              <DialogDescription>Buat kode voucher massal dan sinkronisasi ke MikroTik</DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSubmit} className="space-y-4 py-4">
              {error && (
                <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" /> {error}
                </div>
              )}

              <div className="space-y-2">
                <Label>Profil Voucher</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  value={profileId}
                  onChange={(e) => setProfileId(e.target.value)}
                  disabled={isLoadingProfiles}
                  required
                >
                  <option value="">-- Pilih Profil --</option>
                  {profiles?.filter(p => p.isActive).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Hrg: {formatRupiah(p.priceCustomer)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label>Jumlah Voucher</Label>
                <Input
                  type="number"
                  min="1"
                  max="1000"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value ? Number(e.target.value) : '')}
                  required
                />
                <p className="text-xs text-muted-foreground">Maksimal 1000 per batch (proses memakan waktu).</p>
              </div>
              <div className="flex items-start gap-2 mt-1">
                <input
                  type="checkbox"
                  id="isOffline"
                  checked={isOffline}
                  onChange={(e) => setIsOffline(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 mt-0.5"
                />
                <label htmlFor="isOffline" className="text-sm cursor-pointer">
                  <span className="font-medium">Jual fisik</span>
                  <span className="text-muted-foreground"> — voucher batch ini tidak bisa dibeli online, khusus dijual lewat kertas cetak.</span>
                </label>
              </div>

              <div className="space-y-2">
                <Label>Label Batch (Opsional)</Label>
                <Input
                  placeholder="Contoh: Batch Promo Oktober"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <Button type="button" variant="outline" onClick={handleClose} disabled={generateMutation.isPending}>
                  Batal
                </Button>
                <Button type="submit" className="bg-blue-600" disabled={generateMutation.isPending}>
                  {generateMutation.isPending ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memproses...</>
                  ) : (
                    'Generate'
                  )}
                </Button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}