'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '@/lib/api';
import { formatRupiah, formatDate, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Loader2, ReceiptText, QrCode, Banknote, Copy } from 'lucide-react';
import type { PppoeInvoiceItem } from '@/types';

function statusBadge(s: string) {
  if (s === 'PAID') return <Badge className="bg-green-500">Lunas</Badge>;
  if (s === 'PAID_LATE') return <Badge className="bg-green-500">Lunas (Terlambat)</Badge>;
  if (s === 'PENDING') return <Badge variant="outline" className="text-orange-500 border-orange-500">Belum Bayar</Badge>;
  if (s === 'CANCELLED') return <Badge variant="secondary">Dibatalkan</Badge>;
  return <Badge variant="secondary">{s}</Badge>;
}

/** Daftar tagihan PPPoE — dipakai customer (dengan aksi bayar) & admin (read-only) */
export function InvoiceList({ adminMode = false }: { adminMode?: boolean }) {
  const queryClient = useQueryClient();
  const [payDialog, setPayDialog] = useState<PppoeInvoiceItem | null>(null);
  const [remindDialog, setRemindDialog] = useState<{
    recipients: number; overdueInvoices: number; totalAmount: number; withoutPhone: number;
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', adminMode],
    queryFn: async () => {
      const res = await api.get(adminMode ? '/invoices/admin/all' : '/invoices');
      return res.data.data as (PppoeInvoiceItem & { user?: { username: string; fullName: string | null } })[];
    },
    refetchInterval: adminMode ? 60_000 : 30_000,
  });

  const invoices = data ?? [];
  const pending = invoices.filter((i) => i.status === 'PENDING');
  const totalPending = pending.reduce((s, i) => s + Number(i.amount), 0);

  const remindMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/invoices/admin/remind-overdue');
      return res.data as { message: string };
    },
    onSuccess: (r) => {
      toast.success(r.message || 'Pengingat terkirim');
      setRemindDialog(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Gagal mengirim pengingat'),
  });

  return (
    <div className="space-y-4">
      {/* Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Tagihan</p>
            <p className="text-xl font-bold mt-1">{invoices.length}</p>
          </CardContent>
        </Card>
        <Card className="border shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Belum Bayar</p>
            <p className="text-xl font-bold text-orange-500 mt-1">{pending.length}</p>
          </CardContent>
        </Card>
        <Card className="border shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Nominal Belum Bayar</p>
            <p className="text-xl font-bold text-orange-500 mt-1">{formatRupiah(totalPending)}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Tagihan PPPoE</CardTitle>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <CardDescription>
              {adminMode
                ? 'Semua tagihan pelanggan. Pembayaran tunai dikonfirmasi lewat menu Konfirmasi Tunai.'
                : 'Tagihan bulanan langganan PPPoE Anda. Bayar via QRIS atau tunai.'}
            </CardDescription>
            {adminMode && (
              <Button
                variant="outline"
                size="sm"
                className="border-emerald-300 text-emerald-700 hover:bg-emerald-500/10 shrink-0"
                onClick={async () => {
                  try {
                    const res = await api.get('/invoices/admin/overdue-summary');
                    const d = res.data.data as { recipients: number; overdueInvoices: number; totalAmount: number; withoutPhone: number };
                    if (d.recipients === 0) {
                      toast.info('Tidak ada tagihan lewat tempo (atau pelanggan tanpa nomor HP).');
                      return;
                    }
                    setRemindDialog(d);
                  } catch {
                    toast.error('Gagal menghitung tagihan tertunggak');
                  }
                }}
              >
                Reminder WA Tertunggak
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <TableSkeleton rows={4} columns={5} />
          ) : invoices.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-muted-foreground">
              <ReceiptText className="w-12 h-12 mb-3 opacity-25" />
              <p className="font-medium text-foreground">Belum ada tagihan</p>
              <p className="text-sm mt-1">Tagihan dibuat otomatis mendekati jatuh tempo langganan.</p>
            </div>
          ) : (
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Periode</TableHead>
                    {adminMode && <TableHead>Pelanggan</TableHead>}
                    <TableHead>Akun PPPoE</TableHead>
                    <TableHead>Nominal</TableHead>
                    <TableHead>Jatuh Tempo</TableHead>
                    <TableHead>Status</TableHead>
                    {!adminMode && <TableHead className="text-right">Aksi</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="text-sm font-medium">
                        {new Date(inv.period).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
                      </TableCell>
                      {adminMode && (
                        <TableCell>
                          <div className="text-sm font-medium">{inv.user?.fullName || inv.user?.username}</div>
                          <div className="text-xs text-muted-foreground">@{inv.user?.username}</div>
                        </TableCell>
                      )}
                      <TableCell className="font-mono text-sm">{inv.subscription?.username}</TableCell>
                      <TableCell className="font-semibold">{formatRupiah(inv.amount)}</TableCell>
                      <TableCell className="text-sm">{formatDate(inv.dueDate)}</TableCell>
                      <TableCell>{statusBadge(inv.status)}</TableCell>
                      {!adminMode && (
                        <TableCell className="text-right">
                          {inv.status === 'PENDING' ? (
                            <Button size="sm" className="bg-blue-600" onClick={() => setPayDialog(inv)}>
                              Bayar
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {inv.paidAt ? formatDateTime(inv.paidAt) : ''}
                            </span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog bayar */}
      <PayInvoiceDialog
        invoice={payDialog}
        onClose={() => setPayDialog(null)}
      />

      {/* R3: Konfirmasi reminder massal */}
      <Dialog open={!!remindDialog} onOpenChange={(open) => !open && setRemindDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Kirim Reminder WA Massal</DialogTitle>
            <DialogDescription>
              Pengingat akan dikirim via WhatsApp ke pelanggan dengan tagihan lewat jatuh tempo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <p>• Penerima: <b>{remindDialog?.recipients}</b> pelanggan</p>
            <p>• Tagihan tertunggak: <b>{remindDialog?.overdueInvoices}</b> tagihan</p>
            <p>• Total nilai: <b>{formatRupiah(remindDialog?.totalAmount ?? 0)}</b></p>
            {!!remindDialog?.withoutPhone && (
              <p className="text-xs text-muted-foreground">{remindDialog.withoutPhone} pelanggan tanpa nomor HP akan dilewati.</p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRemindDialog(null)}>Batal</Button>
            <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={remindMutation.isPending} onClick={() => remindMutation.mutate()}>
              {remindMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Kirim Sekarang
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}


function PayInvoiceDialog({
  invoice,
  onClose,
}: {
  invoice: PppoeInvoiceItem | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [qris, setQris] = useState<{
    qrisCode: string;
    finalAmount: number;
    uniqueCode: number;
    expiresAt: string;
    referenceId: string;
  } | null>(null);
  const [cashDone, setCashDone] = useState<{ referenceId: string } | null>(null);
  const [error, setError] = useState('');

  const qrisMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/invoices/${invoice!.id}/pay-qris`);
      return res.data.data as {
        qrisCode: string;
        finalAmount: number;
        uniqueCode: number;
        expiresAt: string;
        referenceId: string;
      };
    },
    onSuccess: (d) => setQris(d),
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Gagal membuat QRIS — pastikan gateway pembayaran aktif');
    },
  });

  const cashMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post(`/invoices/${invoice!.id}/pay-cash`, {});
      return res.data.data as { referenceId: string };
    },
    onSuccess: (d) => {
      setCashDone(d);
      toast.success('Pilihan tunai tercatat — upload bukti di detail transaksi, lalu admin konfirmasi');
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err: any) => setError(err?.response?.data?.message || 'Gagal'),
  });

  const close = () => {
    setQris(null);
    setCashDone(null);
    setError('');
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
    onClose();
  };

  return (
    <Dialog open={!!invoice} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-[420px]">
        {invoice && (
          <>
            <DialogHeader>
              <DialogTitle>Bayar Tagihan</DialogTitle>
              <DialogDescription>
                PPPoE {invoice.subscription?.username} · periode{' '}
                {new Date(invoice.period).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
              </DialogDescription>
            </DialogHeader>

            {error && <div className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg">{error}</div>}

            {!qris && !cashDone && (
              <div className="space-y-3 py-2">
                <div className="flex justify-between text-sm bg-muted/40 p-3 rounded-lg">
                  <span className="text-muted-foreground">Nominal</span>
                  <span className="font-bold text-foreground">{formatRupiah(invoice.amount)}</span>
                </div>
                <Button
                  className="w-full h-11 bg-gradient-to-r from-blue-600 to-indigo-600"
                  onClick={() => qrisMutation.mutate()}
                  disabled={qrisMutation.isPending}
                >
                  <QrCode className="w-4 h-4 mr-2" />
                  {qrisMutation.isPending ? 'Membuat QRIS...' : 'Bayar via QRIS'}
                </Button>
                <Button
                  variant="outline"
                  className="w-full h-11"
                  onClick={() => cashMutation.mutate()}
                  disabled={cashMutation.isPending}
                >
                  <Banknote className="w-4 h-4 mr-2" /> Bayar Tunai ke Admin
                </Button>
              </div>
            )}

            {qris && (
              <div className="flex flex-col items-center gap-3 py-2">
                <div className="bg-white p-3 rounded-xl shadow border">
                  <QRCodeSVG value={qris.qrisCode} size={180} level="M" />
                </div>
                <p className="text-sm">
                  Bayar <span className="font-bold">{formatRupiah(qris.finalAmount)}</span> (termasuk kode unik{' '}
                  {qris.uniqueCode})
                </p>
                <Button
                  variant="outline" size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(String(qris.finalAmount));
                    toast.success('Nominal disalin');
                  }}
                >
                  <Copy className="w-3.5 h-3.5 mr-1" /> Salin Nominal
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  Berlaku sampai {formatDateTime(qris.expiresAt)}.
                  <br />
                  Voucher/tagihan aktif otomatis setelah pembayaran terkonfirmasi.
                </p>
                <Button variant="ghost" className="w-full" onClick={close}>Tutup</Button>
              </div>
            )}

            {cashDone && (
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <Banknote className="w-12 h-12 text-green-600" />
                <p className="font-medium">Pilihan bayar tunai tercatat</p>
                <p className="text-sm text-muted-foreground">
                  Ref: <span className="font-mono">{cashDone.referenceId}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Upload bukti setor di halaman Riwayat → detail transaksi, lalu admin akan mengonfirmasi.
                </p>
                <Button variant="ghost" className="w-full" onClick={close}>Tutup</Button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
