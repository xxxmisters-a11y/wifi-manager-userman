'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Copy, Search, Ticket, BadgeCheck, ShoppingBag, Wifi } from 'lucide-react';

interface MyVoucher {
  id: string;
  code: string;
  status: string; // SOLD (belum dipakai) | USED (sudah dipakai)
  soldAt: string | null;
  usedAt: string | null;
  profile: { name: string; validity: string };
  transaction: { finalAmount: string; createdAt: string; referenceId: string } | null;
}

function prettyCode(code: string) {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

function statusBadge(status: string) {
  if (status === 'USED')
    return <Badge className="bg-slate-500">Sudah Dipakai</Badge>;
  if (status === 'SOLD')
    return <Badge className="bg-green-500">Siap Dipakai</Badge>;
  return <Badge variant="outline">{status}</Badge>;
}

/** Halaman "Voucher Saya" — detail semua voucher milik customer/reseller */
export function MyVouchers() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const { data: usage } = useQuery({
    queryKey: ['my-voucher-usage'],
    queryFn: async () => {
      const res = await api.get('/vouchers/my-usage');
      return res.data.data as Array<{
        code: string;
        profileName: string;
        validity: string;
        address: string | null;
        mac: string | null;
        uptime: string | null;
        sessionTimeLeft: string | null;
        startedAt: string | null;
      }>;
    },
    refetchInterval: 30_000,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['my-vouchers'],
    queryFn: async () => {
      const res = await api.get('/vouchers/my');
      return res.data.data as MyVoucher[];
    },
    staleTime: 30_000,
  });

  const vouchers = data ?? [];
  const ready = vouchers.filter((v) => v.status === 'SOLD').length;
  const used = vouchers.filter((v) => v.status === 'USED').length;
  const totalBelanja = vouchers.reduce((s, v) => s + Number(v.transaction?.finalAmount ?? 0), 0);

  const filtered = useMemo(
    () =>
      vouchers.filter((v) => {
        if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          v.code.toLowerCase().includes(q) ||
          v.profile.name.toLowerCase().includes(q)
        );
      }),
    [vouchers, search, statusFilter]
  );

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Kode ${prettyCode(code)} disalin`);
    } catch {
      toast.error('Gagal menyalin kode');
    }
  };

  return (
    <div className="space-y-4">
      {/* Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Total Voucher</p>
              <p className="text-xl font-bold">{vouchers.length}</p>
            </div>
            <Ticket className="w-8 h-8 text-blue-500/60" />
          </CardContent>
        </Card>
        <Card className="border shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Siap Dipakai</p>
              <p className="text-xl font-bold text-green-600">{ready}</p>
            </div>
            <BadgeCheck className="w-8 h-8 text-green-500/60" />
          </CardContent>
        </Card>
        <Card className="border shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Total Belanja</p>
              <p className="text-xl font-bold">{formatRupiah(totalBelanja)}</p>
            </div>
            <ShoppingBag className="w-8 h-8 text-purple-500/60" />
          </CardContent>
        </Card>
      </div>

      {/* R7: sesi hotspot aktif milik sendiri */}
      {!!usage?.length && (
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Wifi className="w-5 h-5 text-green-600" /> Koneksi Aktif Sekarang
            </CardTitle>
            <CardDescription>Perangkat yang sedang online memakai voucher Anda.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {usage.map((u) => (
              <div key={u.code + (u.mac ?? '')} className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-muted/30 flex-wrap">
                <div>
                  <p className="font-mono font-bold text-sm text-foreground">{u.code}</p>
                  <p className="text-xs text-muted-foreground">
                    {u.profileName} · {u.mac ?? u.address ?? 'perangkat tak dikenal'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-green-600">Online {u.uptime ?? '-'}</p>
                  {u.sessionTimeLeft && (
                    <p className="text-xs text-muted-foreground">Sisa waktu {u.sessionTimeLeft}</p>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Tabel */}
      <Card className="border shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Daftar Voucher</CardTitle>
          <CardDescription>Klik ikon salin untuk menyalin kode voucher.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-52">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode / nama paket..."
                className="pl-10"
              />
            </div>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">Semua Status</option>
              <option value="SOLD">Siap Dipakai</option>
              <option value="USED">Sudah Dipakai</option>
            </select>
          </div>

          {isLoading ? (
            <TableSkeleton rows={5} columns={5} />
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-muted-foreground">
              <Ticket className="w-12 h-12 mb-3 opacity-25" />
              <p className="font-medium text-foreground">
                {vouchers.length === 0 ? 'Belum punya voucher' : 'Tidak ada yang cocok'}
              </p>
              <p className="text-sm mt-1">
                {vouchers.length === 0
                  ? 'Beli voucher lewat menu Beli Voucher untuk mulai.'
                  : 'Coba ubah kata kunci atau filter status.'}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Kode</TableHead>
                    <TableHead>Paket</TableHead>
                    <TableHead>Harga Beli</TableHead>
                    <TableHead>Dibeli</TableHead>
                    <TableHead>Terakhir Dipakai</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-foreground tracking-wider">
                            {prettyCode(v.code)}
                          </span>
                          <Button
                            variant="ghost" size="icon" className="h-6 w-6"
                            title="Salin kode"
                            onClick={() => copyCode(v.code)}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                        {v.transaction?.referenceId && (
                          <div className="text-[10px] text-muted-foreground font-mono">{v.transaction.referenceId}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{v.profile.name}</div>
                        <div className="text-xs text-muted-foreground">aktif {v.profile.validity}</div>
                      </TableCell>
                      <TableCell className="font-semibold">
                        {v.transaction ? formatRupiah(v.transaction.finalAmount) : '—'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {v.soldAt ? formatDate(v.soldAt) : '—'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {v.usedAt ? formatDate(v.usedAt) : '—'}
                      </TableCell>
                      <TableCell>{statusBadge(v.status)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
