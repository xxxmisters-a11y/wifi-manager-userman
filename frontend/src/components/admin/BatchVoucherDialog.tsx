'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { VoucherStatus } from '@/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Loader2, Printer } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

interface Props {
  batchId: string;
  isOpen: boolean;
  onClose: () => void;
}

export function BatchVoucherDialog({ batchId, isOpen, onClose }: Props) {
  const [filter, setFilter] = useState<string>('ALL');

  const { data, isLoading } = useQuery({
    queryKey: ['batch-vouchers', batchId],
    queryFn: async () => {
      const res = await api.get(`/vouchers/batches/${batchId}/vouchers`);
      return res.data.data;
    },
  });

  const filteredData = data?.filter((v: any) => filter === 'ALL' || v.status === filter);

  const getStatusBadge = (status: VoucherStatus) => {
    switch (status) {
      case 'AVAILABLE': return <Badge className="bg-blue-500">Tersedia</Badge>;
      case 'SOLD': return <Badge className="bg-green-500">Terjual</Badge>;
      case 'USED': return <Badge variant="secondary">Digunakan</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between pr-6">
            Detail Batch: {batchId}
            <Link href={`/print/vouchers?batchId=${batchId}`} target="_blank">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 bg-blue-600 text-white text-xs font-medium px-3 py-1.5 rounded-lg hover:opacity-90"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak Voucher
              </button>
            </Link>
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2 py-2">
          <span className="text-sm font-medium mr-2">Filter Status:</span>
          <select 
            className="border rounded-md text-sm p-1"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="ALL">Semua</option>
            <option value="AVAILABLE">Tersedia</option>
            <option value="SOLD">Terjual</option>
            <option value="USED">Digunakan</option>
          </select>
          <div className="flex-1" />
          <Button variant="outline" size="sm" onClick={() => window.print()} className="hidden md:flex">
            <Printer className="w-4 h-4 mr-2" /> Cetak
          </Button>
        </div>

        <div className="flex-1 overflow-auto border rounded-md">
          <Table>
            <TableHeader className="sticky top-0 bg-muted/50 z-10 shadow-sm">
              <TableRow>
                <TableHead>Kode Voucher</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Pembeli</TableHead>
                <TableHead>Tgl Terjual</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8"><Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-600" /></TableCell></TableRow>
              ) : filteredData?.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Tidak ada data.</TableCell></TableRow>
              ) : (
                filteredData?.map((v: any) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-mono font-bold text-lg tracking-wider text-foreground">{v.code}</TableCell>
                    <TableCell>{getStatusBadge(v.status)}{v.isOffline && <Badge variant="outline" className="ml-1 text-[10px]">Fisik</Badge>}</TableCell>
                    <TableCell>{v.soldTo?.username || '-'}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{v.soldAt ? formatDate(v.soldAt) : '-'}</TableCell>
                    <TableCell className="text-right">
                      <Link href={`/print/vouchers?batchId=${batchId}&code=${v.code}`} target="_blank">
                        <Button variant="ghost" size="sm" title="Cetak ulang voucher ini">
                          <Printer className="w-4 h-4 text-blue-600" />
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}