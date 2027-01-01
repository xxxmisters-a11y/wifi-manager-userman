'use client';

import { useState } from 'react';
import axios from 'axios';
import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { usePppoeSubscriptions, usePppoeSubscriptionActions } from '@/hooks/useAdminPppoe';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Loader2, MoreHorizontal, Ban, Trash2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { PppoeStatus, PppoeSubscription } from '@/types';

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Semua status' },
  { value: 'ACTIVE', label: 'Aktif' },
  { value: 'SUSPENDED', label: 'Ditangguhkan' },
  { value: 'EXPIRED', label: 'Kadaluarsa' },
  { value: 'TERMINATED', label: 'Dihentikan' },
];

export function PppoeAdminList() {
  const [status, setStatus] = useState('');
  const { data, isLoading } = usePppoeSubscriptions(status || undefined);
  const actions = usePppoeSubscriptionActions();

  const [confirm, setConfirm] = useState<
    | { kind: 'terminate'; sub: PppoeSubscription; reason: string }
    | { kind: 'delete'; sub: PppoeSubscription }
    | { kind: 'reactivate'; sub: PppoeSubscription }
    | null
  >(null);
  const busy = actions.terminate.isPending || actions.remove.isPending || actions.reactivate.isPending;

  const getStatusBadge = (s: PppoeStatus) => {
    switch (s) {
      case 'ACTIVE': return <Badge className="bg-green-500">Aktif</Badge>;
      case 'SUSPENDED': return <Badge variant="destructive">Ditangguhkan</Badge>;
      case 'EXPIRED': return <Badge variant="secondary">Kadaluarsa</Badge>;
      case 'TERMINATED': return <Badge className="bg-slate-700 dark:bg-slate-500">Dihentikan</Badge>;
      default: return <Badge variant="outline">{s}</Badge>;
    }
  };

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    try {
      await fn();
      toast.success(okMsg);
      setConfirm(null);
    } catch (err) {
      toast.error(axios.isAxiosError(err) ? err.response?.data?.message || 'Aksi gagal' : 'Aksi gagal');
    }
  };

  if (isLoading) return <TableSkeleton rows={5} columns={6} />;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Label htmlFor="pppoe-status" className="text-sm text-muted-foreground">Status:</Label>
        <select
          id="pppoe-status"
          className="border rounded-md text-sm p-1 bg-background"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {data && (
          <span className="text-xs text-muted-foreground">{data.length} langganan</span>
        )}
      </div>

      {!data || data.length === 0 ? (
        <div className="text-center p-8 bg-card border rounded-lg text-muted-foreground">
          {status ? 'Tidak ada langganan dengan status ini.' : 'Belum ada langganan PPPoE.'}
        </div>
      ) : (
        <div className="bg-card rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Customer</TableHead>
                <TableHead>Username PPPoE</TableHead>
                <TableHead>Paket</TableHead>
                <TableHead>Jatuh Tempo</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((sub) => (
                <TableRow key={sub.id} className={sub.status === 'TERMINATED' ? 'opacity-70' : undefined}>
                  <TableCell>
                    <div className="font-medium">{sub.user?.fullName || '-'}</div>
                    <div className="text-xs text-muted-foreground">{sub.user?.username}</div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">{sub.username}</TableCell>
                  <TableCell>
                    <div className="text-sm">{sub.profile?.name}</div>
                    <div className="text-xs text-muted-foreground">{formatRupiah(sub.profile?.price || 0)}/bln</div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {formatDate(sub.dueDate)}
                    {sub.status === 'TERMINATED' && sub.terminatedAt && (
                      <div className="text-xs text-muted-foreground max-w-[200px] truncate" title={sub.terminationReason ?? undefined}>
                        Dihentikan {formatDate(sub.terminatedAt)}
                        {sub.terminationReason ? ` · ${sub.terminationReason}` : ''}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{getStatusBadge(sub.status)}</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="inline-flex items-center justify-center rounded-md h-8 w-8 hover:bg-muted"
                        aria-label={`Aksi untuk ${sub.username}`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {sub.status !== 'ACTIVE' && (
                          <DropdownMenuItem
                            onClick={() => setConfirm({ kind: 'reactivate', sub })}
                            className="text-green-600"
                          >
                            <RotateCcw className="w-4 h-4 mr-2" /> Aktifkan ulang
                          </DropdownMenuItem>
                        )}
                        {sub.status !== 'TERMINATED' && (
                          <DropdownMenuItem
                            onClick={() => setConfirm({ kind: 'terminate', sub, reason: '' })}
                            className="text-orange-600"
                          >
                            <Ban className="w-4 h-4 mr-2" /> Hentikan langganan
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => setConfirm({ kind: 'delete', sub })}
                          className="text-red-600"
                        >
                          <Trash2 className="w-4 h-4 mr-2" /> Hapus permanen
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Hentikan: akun router dinonaktifkan, tagihan & pengingat berhenti */}
      <Dialog open={confirm?.kind === 'terminate'} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hentikan langganan {confirm?.kind === 'terminate' ? confirm.sub.username : ''}?</DialogTitle>
            <DialogDescription>
              Akun dinonaktifkan di router, semua tagihan yang belum dibayar dibatalkan, dan pengingat
              WhatsApp berhenti dikirim. Pelanggan tetap tercatat dan bisa diaktifkan ulang nanti.
            </DialogDescription>
          </DialogHeader>
          {confirm?.kind === 'terminate' && (
            <div className="space-y-2">
              <Label htmlFor="terminate-reason">Alasan (tampil di catatan admin)</Label>
              <Input
                id="terminate-reason"
                placeholder="Mis. tidak dibayar, berhenti berlangganan, pindah alamat"
                value={confirm.reason}
                onChange={(e) => setConfirm({ ...confirm, reason: e.target.value })}
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>Batal</Button>
            <Button
              className="bg-orange-600 hover:bg-orange-600/90"
              disabled={busy || !confirm || (confirm.kind === 'terminate' && !confirm.reason.trim())}
              onClick={() =>
                confirm?.kind === 'terminate' &&
                run(() => actions.terminate.mutateAsync({ id: confirm.sub.id, reason: confirm.reason.trim() }),
                  `Langganan ${confirm.sub.username} dihentikan`)
              }
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4 mr-2" />}
              Hentikan langganan
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Hapus permanen */}
      <Dialog open={confirm?.kind === 'delete'} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus permanen {confirm?.kind === 'delete' ? confirm.sub.username : ''}?</DialogTitle>
            <DialogDescription>
              Akun dihapus dari router dan data langganan beserta tagihannya dihapus dari sistem.
              Tindakan ini tidak bisa dibatalkan. Kalau pelanggan hanya berhenti sementara,
              gunakan <strong>Hentikan langganan</strong> saja.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>Batal</Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                confirm?.kind === 'delete' &&
                run(() => actions.remove.mutateAsync(confirm.sub.id), `Langganan ${confirm.sub.username} dihapus`)
              }
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
              Hapus permanen
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Aktifkan ulang */}
      <Dialog open={confirm?.kind === 'reactivate'} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aktifkan ulang {confirm?.kind === 'reactivate' ? confirm.sub.username : ''}?</DialogTitle>
            <DialogDescription>
              Akun diaktifkan kembali di router dan masa aktif dihitung baru selama satu periode paket
              dari sekarang. Gunakan ini setelah pelanggan membayar di luar aplikasi.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>Batal</Button>
            <Button
              className="bg-green-600 hover:bg-green-600/90"
              disabled={busy}
              onClick={() =>
                confirm?.kind === 'reactivate' &&
                run(() => actions.reactivate.mutateAsync(confirm.sub.id), `Langganan ${confirm.sub.username} aktif kembali`)
              }
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-2" />}
              Aktifkan ulang
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
