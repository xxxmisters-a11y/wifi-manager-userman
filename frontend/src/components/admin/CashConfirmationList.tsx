'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import axios from 'axios';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getAccessToken } from '@/lib/api';
import { formatRupiah, formatDateTime } from '@/lib/utils';
import { Transaction } from '@/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, CheckCircle2, XCircle, FileImage } from 'lucide-react';
import { CashActionDialog } from './CashActionDialog';

export function CashConfirmationList() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-pending-cash'],
    queryFn: async () => {
      const res = await api.get('/admin/transactions/pending-cash');
      return res.data.data as Transaction[];
    },
    refetchInterval: 30000, // Polling tiap 30 detik
  });

  const [selectedTrx, setSelectedTrx] = useState<Transaction | null>(null);
  const [actionType, setActionType] = useState<'CONFIRM' | 'REJECT'>('CONFIRM');

  // Fungsi untuk membuka bukti transfer di tab baru
  // Di dalam CashConfirmationList.tsx

      const viewProof = async (id: string) => {
    try {
      // Panggil API seperti biasa (JSON), BUKAN responseType blob
      const res = await api.get(`/transactions/${id}/proof`);
      
      const base64Image = res.data.data.base64;
      
      // Buka tab baru
      const newWindow = window.open();
      if (newWindow) {
        newWindow.document.write(`
          <html>
            <head><title>Bukti Transfer</title></head>
            <body style="margin:0; display:flex; justify-content:center; align-items:center; background:#333; height:100vh;">
              <img src="${base64Image}" style="max-width:100%; max-height:100%; object-fit:contain;" />
            </body>
          </html>
        `);
        newWindow.document.close();
      } else {
        alert('Pop-up diblokir oleh browser. Harap izinkan pop-up.');
      }
    } catch (err: any) {
      console.error(err);
      alert(err.response?.data?.message || 'Gagal membuka bukti transfer.');
    }
  };

  if (isLoading) return <TableSkeleton rows={4} columns={5} />;
  if (!data || data.length === 0) return <div className="text-center p-8 bg-card border rounded-lg text-muted-foreground">Tidak ada transaksi tunai yang menunggu konfirmasi.</div>;

  return (
    <>
      <div className="bg-card rounded-lg border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead>Referensi / Tipe</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Nominal</TableHead>
              <TableHead>Catatan User</TableHead>
              <TableHead>Bukti</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((trx) => (
              <TableRow key={trx.id}>
                <TableCell>
                  <div className="font-mono text-sm">{trx.referenceId}</div>
                  <Badge variant="outline" className="mt-1 text-xs">{trx.type}</Badge>
                </TableCell>
                <TableCell>
                  <div className="font-medium">{trx.user?.username}</div>
                  <div className="text-xs text-muted-foreground">{trx.user?.fullName}</div>
                </TableCell>
                <TableCell className="font-bold text-blue-600">
                  {formatRupiah(trx.finalAmount)}
                </TableCell>
                <TableCell className="max-w-[150px] truncate text-sm text-muted-foreground" title={trx.cashNote}>
                  {trx.cashNote || '-'}
                </TableCell>
                <TableCell>
                  {trx.proofPath ? (
                    <Button variant="outline" size="sm" onClick={() => viewProof(trx.id)}>
                      <FileImage className="w-4 h-4 mr-1" /> Lihat
                    </Button>
                  ) : (
                    <span className="text-xs text-red-500">Belum Upload</span>
                  )}
                </TableCell>
                <TableCell className="text-right space-x-2">
                  <Button 
                    size="sm" 
                    className="bg-green-600 hover:bg-green-700"
                    onClick={() => { setSelectedTrx(trx); setActionType('CONFIRM'); }}
                    disabled={!trx.proofPath} // Wajib ada bukti sebelum konfirmasi
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Terima
                  </Button>
                  <Button 
                    size="sm" 
                    variant="destructive"
                    onClick={() => { setSelectedTrx(trx); setActionType('REJECT'); }}
                  >
                    <XCircle className="w-4 h-4 mr-1" /> Tolak
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {selectedTrx && (
        <CashActionDialog
          transaction={selectedTrx}
          actionType={actionType}
          isOpen={!!selectedTrx}
          onClose={() => setSelectedTrx(null)}
        />
      )}
    </>
  );
}