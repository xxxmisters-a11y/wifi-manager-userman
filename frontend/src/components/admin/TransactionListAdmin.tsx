'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatRupiah, formatDateTime } from '@/lib/utils';
import { Transaction } from '@/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';

export function TransactionListAdmin() {
  // Catatan: Anda mungkin perlu menambahkan endpoint /admin/transactions di backend
  // Jika belum ada, kita bisa menggunakan endpoint yang sudah ada atau membuatnya nanti.
  const { data, isLoading } = useQuery({
    queryKey: ['admin-transactions'],
    queryFn: async () => {
      // Asumsi endpoint /admin/transactions sudah dibuat di backend
      const res = await api.get('/admin/transactions');
      return res.data.data.items as Transaction[];
    },
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID': return <Badge className="bg-green-500">Lunas</Badge>;
      case 'PAID_LATE': return <Badge className="bg-green-500">Lunas (Terlambat)</Badge>;
      case 'PENDING': return <Badge variant="outline" className="text-orange-500 border-orange-500">Menunggu</Badge>;
      case 'EXPIRED': return <Badge variant="secondary">Kadaluarsa</Badge>;
      case 'FAILED': return <Badge variant="destructive">Gagal</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (isLoading) return <TableSkeleton rows={5} columns={6} />;
  if (!data || data.length === 0) return <div className="text-center p-8 bg-card border rounded-lg text-muted-foreground">Belum ada transaksi.</div>;

  return (
    <div className="bg-card rounded-lg border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead>Referensi</TableHead>
            <TableHead>User</TableHead>
            <TableHead>Tipe</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Waktu</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((trx) => (
            <TableRow key={trx.id}>
              <TableCell className="font-mono text-sm">{trx.referenceId}</TableCell>
              <TableCell>
                <div className="font-medium">{trx.user?.username}</div>
                <div className="text-xs text-muted-foreground">{trx.paymentMethod}</div>
              </TableCell>
              <TableCell><span className="text-xs font-medium">{trx.type}</span></TableCell>
              <TableCell className="font-semibold text-blue-600">{formatRupiah(trx.finalAmount)}</TableCell>
              <TableCell>{getStatusBadge(trx.status)}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{formatDateTime(trx.createdAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}