'use client';

import { ContentSkeleton } from '@/components/shared/LoadingSkeletons';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatRupiah, formatDateTime } from '@/lib/utils';
import { Transaction } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Clock, Copy, AlertCircle, Loader2, UploadCloud, FileImage } from 'lucide-react';
import axios from 'axios';

export function TransactionDetail({ id }: { id: string }) {
  const router = useRouter();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const basePath = user?.role === 'RESELLER' ? '/reseller' : user?.role === 'ADMIN' ? '/admin' : '/customer';

  const [file, setFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState('');

  const { data: trx, isLoading, isError } = useQuery({
    queryKey: ['transaction', id],
    queryFn: async () => {
      const res = await api.get(`/transactions/${id}`);
      return res.data.data as Transaction;
    },
    refetchInterval: (query) => {
      const data = query.state.data as Transaction | undefined;
      return data?.status === 'PENDING' ? 3000 : false;
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      await api.post(`/transactions/${id}/proof`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transaction', id] });
      setFile(null);
    },
    onError: (err) => {
      if (axios.isAxiosError(err)) {
        setUploadError(err.response?.data?.message || 'Gagal upload bukti');
      } else {
        setUploadError('Terjadi kesalahan');
      }
    },
  });

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');
    if (!file) return setUploadError('Pilih file terlebih dahulu');
    if (file.size > 5 * 1024 * 1024) return setUploadError('Maksimal ukuran file 5MB');

    const formData = new FormData();
    formData.append('file', file);
    uploadMutation.mutate(formData);
  };

  const copyToClipboard = (text: string) => {
  // Fallback method yang bekerja di HTTP biasa
  const textArea = document.createElement("textarea");
  textArea.value = text;
  // Sembunyikan elemen
  textArea.style.position = "absolute";
  textArea.style.left = "-999999px";
  document.body.prepend(textArea);
  textArea.select();
  try {
    document.execCommand('copy');
    alert('Berhasil disalin!');
  } catch (error) {
    console.error(error);
    alert('Gagal menyalin teks');
  } finally {
    textArea.remove();
  }
};

  if (isLoading) {
    return <ContentSkeleton lines={6} />;
  }

  if (isError || !trx) {
    return <div className="p-6 text-destructive">Transaksi tidak ditemukan.</div>;
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <Card>
        <CardHeader className="text-center pb-2">
          <CardTitle className="text-2xl">Status Transaksi</CardTitle>
          <p className="text-sm text-muted-foreground font-mono">{trx.referenceId}</p>
        </CardHeader>
        <CardContent className="flex flex-col items-center pt-4">
          
          {/* Status Icon */}
          {trx.status === 'PENDING' && (
            <div className="text-orange-500 flex flex-col items-center mb-6">
              <Clock className="w-16 h-16 mb-2" />
              <h3 className="text-xl font-bold">Menunggu Pembayaran</h3>
              <p className="text-sm text-muted-foreground text-center mt-1">
                Selesaikan pembayaran sebelum {formatDateTime(trx.expiresAt)}
              </p>
            </div>
          )}

          {(trx.status === 'PAID' || trx.status === 'PAID_LATE') && (
            <div className="text-green-500 flex flex-col items-center mb-6">
              <CheckCircle2 className="w-16 h-16 mb-2" />
              <h3 className="text-xl font-bold text-foreground">
                {trx.status === 'PAID_LATE' ? 'Pembayaran Diterima (Terlambat)' : 'Pembayaran Berhasil'}
              </h3>
              {trx.voucherCode && (
                <div className="mt-4 bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/20 p-4 rounded-lg text-center w-full">
                  <p className="text-sm text-green-700 dark:text-green-400 mb-1">Kode Voucher Anda:</p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-2xl font-mono font-bold text-green-800 dark:text-green-300 tracking-wider">
                      {trx.voucherCode.code}
                    </span>
                    <Button variant="ghost" size="icon" onClick={() => copyToClipboard(trx.voucherCode!.code)}>
                      <Copy className="w-4 h-4 text-green-700" />
                    </Button>
                  </div>
                  <p className="text-xs text-green-600 dark:text-green-400 mt-2">Gunakan kode ini untuk login ke hotspot.</p>
                </div>
              )}
            </div>
          )}

          {trx.status === 'EXPIRED' && (
            <div className="text-red-500 flex flex-col items-center mb-6">
              <AlertCircle className="w-16 h-16 mb-2" />
              <h3 className="text-xl font-bold text-foreground">Transaksi Kadaluarsa</h3>
            </div>
          )}

          {/* QRIS Code */}
          {trx.status === 'PENDING' && trx.paymentMethod === 'QRIS' && trx.qrisCode && (
            <div className="bg-white dark:bg-white p-4 rounded-xl shadow-sm border mb-6">
              <QRCodeSVG value={trx.qrisCode} size={220} level="M" />
            </div>
          )}

          {/* Form Upload Bukti untuk CASH */}
          {trx.status === 'PENDING' && trx.paymentMethod === 'CASH' && (
            <div className="w-full mb-6 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 p-4 rounded-lg">
              <h4 className="font-semibold text-blue-800 mb-2 flex items-center gap-2">
                <UploadCloud className="w-5 h-5" /> Upload Bukti Setor Tunai
              </h4>
              {trx.proofPath ? (
                <div className="text-sm text-green-700 dark:text-green-400 flex items-center gap-2 bg-green-50 dark:bg-green-500/10 p-3 rounded border border-green-200 dark:border-green-500/20">
                  <FileImage className="w-5 h-5" />
                  Bukti sudah diunggah. Menunggu konfirmasi admin.
                </div>
              ) : (
                <form onSubmit={handleUpload} className="space-y-3">
                  {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
                  <input 
                    type="file" 
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-700"
                  />
                  <p className="text-xs text-muted-foreground">Format: JPG, PNG, PDF. Maks 5MB.</p>
                  <Button type="submit" disabled={!file || uploadMutation.isPending} className="w-full">
                    {uploadMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                    Unggah Bukti
                  </Button>
                </form>
              )}
            </div>
          )}

          {/* Detail Rincian */}
          <div className="w-full space-y-3 bg-muted/40 p-4 rounded-lg">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Tipe</span>
              <span className="font-medium">{trx.type}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Metode Pembayaran</span>
              <span className="font-medium">{trx.paymentMethod}</span>
            </div>
            
            {trx.paymentMethod === 'QRIS' && (
              <>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Harga Dasar</span>
                  <span className="font-medium">{formatRupiah(trx.baseAmount)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Kode Unik</span>
                  <span className="font-medium">{trx.uniqueCode}</span>
                </div>
              </>
            )}
            
            <div className="border-t pt-3 flex justify-between items-center mt-2">
              <span className="font-semibold text-foreground">Total</span>
              <span className="text-xl font-bold text-blue-600">{formatRupiah(trx.finalAmount)}</span>
            </div>
          </div>

          {/* Tombol Kembali */}
          {trx.status !== 'PENDING' && (
            <Button className="w-full mt-6" onClick={() => router.push(`${basePath}/transactions`)}>
              Kembali ke Riwayat
            </Button>
          )}
          
          {trx.status === 'PENDING' && (
             <Button variant="outline" className="w-full mt-6" onClick={() => router.push(`${basePath}/transactions`)}>
              Kembali ke Riwayat
            </Button>
          )}

        </CardContent>
      </Card>
    </div>
  );
}