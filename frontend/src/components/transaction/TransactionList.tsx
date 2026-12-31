'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatRupiah, formatDateTime } from '@/lib/utils';
import { Transaction } from '@/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Eye } from 'lucide-react';

export function TransactionList() {
  const router = useRouter();
  const { user } = useAuthStore();
  const basePath = user?.role === 'RESELLER' ? '/reseller' : user?.role === 'ADMIN' ? '/admin' : '/customer';

  const { data, isLoading } = useQuery({
    queryKey: ['transactions'],
    queryFn: async () => {
      const res = await api.get('/transactions');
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
      case 'CANCELLED': return <Badge variant="destructive">Dibatalkan</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (isLoading) {
    return (
      <TableSkeleton rows={5} columns={6} />
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground bg-card rounded-lg border">
        Belum ada riwayat transaksi.
      </div>
    );
  }

  return (
    <div className="bg-card rounded-lg border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead>Referensi</TableHead>
            <TableHead>Tipe</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Waktu</TableHead>
            <TableHead className="text-right">Aksi</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((trx) => (
            <TableRow key={trx.id}>
              <TableCell className="font-mono text-sm">{trx.referenceId}</TableCell>
              <TableCell>
                <span className="text-sm font-medium">{trx.type}</span>
                <span className="block text-xs text-muted-foreground">{trx.paymentMethod}</span>
              </TableCell>
              <TableCell className="font-semibold text-blue-600">
                {formatRupiah(trx.finalAmount)}
              </TableCell>
              <TableCell>{getStatusBadge(trx.status)}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {formatDateTime(trx.createdAt)}
              </TableCell>
              <TableCell className="text-right">
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => router.push(`${basePath}/transactions/${trx.id}`)}
                >
                  <Eye className="w-4 h-4 mr-1" /> Detail
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}