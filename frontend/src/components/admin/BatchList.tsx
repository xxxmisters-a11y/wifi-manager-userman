'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useState } from 'react';
import { useAdminBatches } from '@/hooks/useAdminVouchers';
import { formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Eye, Printer, Search } from 'lucide-react';
import Link from 'next/link';
import { BatchVoucherDialog } from './BatchVoucherDialog';

export function BatchList() {
  const { data, isLoading } = useAdminBatches();
  const [selectedBatch, setSelectedBatch] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const filtered = (data ?? []).filter(
    (b) =>
      !filter ||
      b.batchId.toLowerCase().includes(filter.toLowerCase()) ||
      b.profileName.toLowerCase().includes(filter.toLowerCase())
  );

  if (isLoading) return <TableSkeleton rows={4} columns={5} />;
  if (!data || data.length === 0) return <div className="text-center p-8 bg-card border rounded-lg text-muted-foreground">Belum ada batch voucher.</div>;

  return (
    <>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter batch — Batch ID atau nama profil"
          className="pl-9"
        />
      </div>
      <div className="bg-card rounded-lg border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead>Batch ID</TableHead>
              <TableHead>Nama Profil</TableHead>
              <TableHead>Total Voucher</TableHead>
              <TableHead>Tanggal Dibuat</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                  Tidak ada batch yang cocok dengan "{filter}".
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((batch) => (
              <TableRow key={batch.batchId}>
                <TableCell className="font-mono text-sm">{batch.batchId}</TableCell>
                <TableCell className="font-medium">{batch.profileName}</TableCell>
                <TableCell>{batch.total} item</TableCell>
                <TableCell>{formatDate(batch.createdAt)}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setSelectedBatch(batch.batchId)}>
                    <Eye className="w-4 h-4 mr-1" /> Lihat Kode
                  </Button>
                  <Link href={`/print/vouchers?batchId=${batch.batchId}`} target="_blank">
                    <Button variant="ghost" size="sm" title="Cetak voucher batch ini">
                      <Printer className="w-4 h-4 text-blue-600" /> Cetak
                    </Button>
                  </Link>
                </TableCell>
              </TableRow>
            ))
            )}
          </TableBody>
        </Table>
      </div>

      {selectedBatch && (
        <BatchVoucherDialog 
          batchId={selectedBatch} 
          isOpen={!!selectedBatch} 
          onClose={() => setSelectedBatch(null)} 
        />
      )}
    </>
  );
}