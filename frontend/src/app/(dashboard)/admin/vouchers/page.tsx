'use client';

import { useState } from 'react';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Plus, RefreshCcw, Wifi } from 'lucide-react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { GenerateBatchDialog } from '@/components/admin/GenerateBatchDialog';
import { BatchList } from '@/components/admin/BatchList';
import { VoucherSearch } from '@/components/admin/VoucherSearch';
import { VoucherProfileManager } from '@/components/admin/VoucherProfileManager';
import { PackageInsightCard } from '@/components/admin/PackageInsightCard';

export default function AdminVouchers() {
  useProtectedRoute(['ADMIN']);
  const queryClient = useQueryClient();
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);

  // Sinkron manual: tandai voucher terjual yang sudah pernah dipakai jadi USED
  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/vouchers/sync-usage');
      // physicalChecked belum ada di backend versi lama → jangan tampilkan "undefined"
      return res.data.data as { markedUsed: number; soldChecked: number; physicalChecked?: number };
    },
    onSuccess: (d) => {
      const fisik = typeof d.physicalChecked === 'number' ? `, ${d.physicalChecked} fisik` : '';
      toast.success(
        `${d.markedUsed} voucher ditandai Digunakan (diperiksa: ${d.soldChecked} terjual${fisik})`
      );
      queryClient.invalidateQueries({ queryKey: ['admin-voucher-batches'] });
      queryClient.invalidateQueries({ queryKey: ['batch-vouchers'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal sinkron — pastikan router terhubung');
    },
  });

  return (
    <>
      <Header title="Kelola Voucher" description="Kelola profil, generate batch, dan cetak voucher" />
      <div className="p-6 space-y-10">
        <VoucherProfileManager />

        <PackageInsightCard />

        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-foreground">Daftar Batch Voucher</h2>            <div className="flex gap-2">
              <Link href="/admin/vouchers/usage">
                <Button variant="outline">
                  <Wifi className="w-4 h-4 mr-2 text-green-600" /> Voucher Digunakan
                </Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                title="Cek ke router: voucher yang sudah pernah dipakai login akan ditandai Digunakan"
              >
                <RefreshCcw className={`w-4 h-4 mr-2 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
                Sinkron Status
              </Button>
              <Button onClick={() => setIsGenerateOpen(true)} className="bg-blue-600">
                <Plus className="w-4 h-4 mr-2" /> Generate Batch
              </Button>
            </div>
          </div>

          <VoucherSearch />

          <BatchList />

          {isGenerateOpen && (
            <GenerateBatchDialog
              isOpen={isGenerateOpen}
              onClose={() => setIsGenerateOpen(false)}
            />
          )}
        </div>
      </div>
    </>
  );
}
