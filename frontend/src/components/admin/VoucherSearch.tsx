'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { VoucherStatus } from '@/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Search, Eye, X } from 'lucide-react';
import { BatchVoucherDialog } from './BatchVoucherDialog';

interface SearchResult {
  id: string;
  code: string;
  status: VoucherStatus;
  isOffline: boolean;
  batchId: string;
  soldAt: string | null;
  usedAt: string | null;
  profile: { name: string; priceCustomer: string; validity: string };
  soldTo?: { id: string; username: string; fullName: string | null } | null;
}

function StatusBadge({ status }: { status: VoucherStatus }) {
  switch (status) {
    case 'AVAILABLE': return <Badge className="bg-blue-500">Tersedia</Badge>;
    case 'SOLD': return <Badge className="bg-green-500">Terjual</Badge>;
    case 'USED': return <Badge variant="secondary">Digunakan</Badge>;
    case 'EXPIRED': return <Badge variant="outline">Kedaluwarsa</Badge>;
    default: return <Badge variant="outline">{status}</Badge>;
  }
}

/** Kotak pencarian voucher lintas batch untuk halaman Kelola Voucher (admin) */
export function VoucherSearch() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [openBatch, setOpenBatch] = useState<string | null>(null);

  // Debounce ketikan agar tidak menembak API tiap huruf
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 400);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching } = useQuery({
    queryKey: ['voucher-search', debounced],
    queryFn: async () => {
      const res = await api.get(`/vouchers/search?q=${encodeURIComponent(debounced)}`);
      return res.data.data as SearchResult[];
    },
    enabled: debounced.length >= 2,
  });

  const showResults = debounced.length >= 2;

  return (
    <div className="bg-card rounded-lg border p-4">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari kode voucher — ketik sebagian, mis. CGZS"
          className="pl-9 pr-9 font-mono"
          maxLength={20}
        />
        {isFetching && showResults && (
          <Loader2 className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-blue-600" />
        )}
        {!isFetching && q && (
          <button
            type="button"
            onClick={() => { setQ(''); setDebounced(''); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            title="Bersihkan"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showResults && (
        <div className="mt-3 border rounded-md overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Kode</TableHead>
                <TableHead>Profil</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Pembeli</TableHead>
                <TableHead>Tgl Beli</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data && data.length > 0 ? (
                data.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-mono font-bold tracking-wider text-foreground">
                      {v.code.length === 8 ? `${v.code.slice(0, 4)}-${v.code.slice(4)}` : v.code}
                    </TableCell>
                    <TableCell>{v.profile.name}</TableCell>
                    <TableCell>
                      <StatusBadge status={v.status} />
                      {v.isOffline && <Badge variant="outline" className="ml-1 text-[10px]">Fisik</Badge>}
                    </TableCell>
                    <TableCell>{v.soldTo?.username || '-'}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{v.soldAt ? formatDate(v.soldAt) : '-'}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => setOpenBatch(v.batchId)}>
                        <Eye className="w-4 h-4 mr-1" /> Lihat Batch
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                    {isFetching ? 'Mencari...' : `Tidak ada voucher yang cocok dengan "${debounced}".`}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {openBatch && (
        <BatchVoucherDialog batchId={openBatch} isOpen={!!openBatch} onClose={() => setOpenBatch(null)} />
      )}
    </div>
  );
}
