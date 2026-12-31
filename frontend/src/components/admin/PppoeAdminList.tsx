'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { usePppoeSubscriptions } from '@/hooks/useAdminPppoe';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';
import { PppoeStatus } from '@/types';

export function PppoeAdminList() {
  const { data, isLoading } = usePppoeSubscriptions();

  const getStatusBadge = (status: PppoeStatus) => {
    switch (status) {
      case 'ACTIVE': return <Badge className="bg-green-500">Aktif</Badge>;
      case 'SUSPENDED': return <Badge variant="destructive">Ditangguhkan</Badge>;
      case 'EXPIRED': return <Badge variant="secondary">Kadaluarsa</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (isLoading) return <TableSkeleton rows={5} columns={6} />;
  if (!data || data.length === 0) return <div className="text-center p-8 bg-card border rounded-lg text-muted-foreground">Belum ada langganan PPPoE.</div>;

  return (
    <div className="bg-card rounded-lg border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead>Customer</TableHead>
            <TableHead>Username PPPoE</TableHead>
            <TableHead>Paket</TableHead>
            <TableHead>Jatuh Tempo</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((sub) => (
            <TableRow key={sub.id}>
              <TableCell>
                <div className="font-medium">{sub.user?.fullName || '-'}</div>
                <div className="text-xs text-muted-foreground">{sub.user?.username}</div>
              </TableCell>
              <TableCell className="font-mono text-sm">{sub.username}</TableCell>
              <TableCell>
                <div className="text-sm">{sub.profile?.name}</div>
                <div className="text-xs text-muted-foreground">{formatRupiah(sub.profile?.price || 0)}/bln</div>
              </TableCell>
              <TableCell className="text-sm">{formatDate(sub.dueDate)}</TableCell>
              <TableCell>{getStatusBadge(sub.status)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}