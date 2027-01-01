'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Search, ScrollText, RefreshCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';

interface AuditRow {
  id: string;
  userId: string | null;
  username: string | null;
  role: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  meta: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

/** Label ramah untuk action mentah */
const ACTION_LABEL: Record<string, string> = {
  'auth.login': 'Login',
  'auth.change_password': 'Ganti Password',
  'user.create': 'Buat User',
  'user.update': 'Ubah User',
  'user.reset_password': 'Reset Password',
  'user.adjust_balance': 'Atur Saldo',
  'cash.confirm': 'Konfirmasi Tunai',
  'cash.reject': 'Tolak Tunai',
  'voucher.generate_batch': 'Generate Voucher',
  'voucher.delete': 'Hapus Voucher',
  'voucher.mark_offline': 'Tandai Fisik',
  'voucher_profile.create': 'Buat Profil Voucher',
  'voucher_profile.update': 'Ubah Profil Voucher',
  'pppoe_profile.create': 'Buat Paket PPPoE',
  'pppoe_profile.update': 'Ubah Paket PPPoE',
  'pppoe_subscription.create': 'Buat Langganan PPPoE',
  'pppoe_subscription.terminate': 'Hentikan Langganan PPPoE',
  'pppoe_subscription.delete': 'Hapus Langganan PPPoE',
  'pppoe_subscription.reactivate': 'Aktifkan Ulang Langganan PPPoE',
  'info.create': 'Buat Info',
  'info.update': 'Ubah Info',
  'info.delete': 'Hapus Info',
  'settings.update': 'Ubah Pengaturan',
  'settings.logo_upload': 'Ganti Logo',
  'wa.broadcast': 'Broadcast WA',
  'wa.churn_offer': 'Penawaran Churn',
  'ai.copilot': 'AI Copilot',
  'ai.natural_query': 'Tanya Data',
};

function actionColor(action: string) {
  if (action.startsWith('auth.')) return 'bg-slate-600';
  if (action.includes('delete') || action.includes('reject')) return 'bg-red-600';
  if (action.includes('adjust') || action.includes('reset')) return 'bg-orange-600';
  if (action.includes('create') || action.includes('generate') || action.includes('confirm')) return 'bg-green-600';
  return 'bg-blue-600';
}

function summarize(meta: Record<string, unknown> | null): string {
  if (!meta) return '—';
  const skipKeys = new Set(['changes']);
  const entries = Object.entries(meta).filter(([k, v]) => !skipKeys.has(k) && v !== null && v !== undefined);
  const parts: string[] = [];
  for (const [k, v] of entries.slice(0, 4)) {
    const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
    parts.push(`${k}: ${val.length > 40 ? val.slice(0, 40) + '…' : val}`);
  }
  if (meta.changes && typeof meta.changes === 'object') {
    const ch = Object.entries(meta.changes as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${String(v)}`);
    if (ch.length) parts.push(ch.join(', '));
  }
  return parts.length ? parts.join(' · ') : '—';
}

export default function AdminAuditLogs() {
  useProtectedRoute(['ADMIN']);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['audit-logs', page, actionFilter],
    queryFn: async () => {
      const res = await api.get('/admin/audit-logs', {
        params: { page, pageSize: 50, action: actionFilter || undefined },
      });
      return res.data.data as { items: AuditRow[]; total: number; page: number; pageSize: number };
    },
  });

  const { data: actions } = useQuery({
    queryKey: ['audit-actions'],
    queryFn: async () => {
      const res = await api.get('/admin/audit-logs/actions');
      return res.data.data as Array<{ action: string }>;
    },
  });

  const rows = useMemo(() => {
    const items = data?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (r) =>
        (r.username ?? '').toLowerCase().includes(q) ||
        r.action.toLowerCase().includes(q) ||
        (r.entity ?? '').toLowerCase().includes(q) ||
        summarize(r.meta).toLowerCase().includes(q)
    );
  }, [data, search]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <Header title="Audit Log" description="Jejak semua aksi penting di aplikasi" />
      <div className="p-6 space-y-4 max-w-7xl mx-auto">
        <Card className="border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-blue-600" /> Riwayat Aktivitas
            </CardTitle>
            <CardDescription>
              Siapa melakukan apa dan kapan — dipakai untuk menelusuri selisih saldo atau perubahan data.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-52">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari user / aksi / detail..."
                  className="pl-10"
                />
              </div>
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Semua Aksi</option>
                {(actions ?? []).map((a) => (
                  <option key={a.action} value={a.action}>
                    {ACTION_LABEL[a.action] ?? a.action}
                  </option>
                ))}
              </select>
              <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCcw className={`w-4 h-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} /> Muat Ulang
              </Button>
            </div>

            {isLoading ? (
              <TableSkeleton rows={6} columns={5} />
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-muted-foreground">
                <ScrollText className="w-12 h-12 mb-3 opacity-25" />
                <p className="font-medium text-foreground">Belum ada aktivitas tercatat</p>
                <p className="text-sm mt-1">Log akan muncul setelah ada aksi admin atau login user.</p>
              </div>
            ) : (
              <>
                <div className="rounded-lg border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-44">Waktu</TableHead>
                        <TableHead>Pelaku</TableHead>
                        <TableHead>Aksi</TableHead>
                        <TableHead>Detail</TableHead>
                        <TableHead className="w-32">IP</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {formatDateTime(r.createdAt)}
                          </TableCell>
                          <TableCell>
                            <div className="text-sm font-medium">{r.username ?? '(sistem)'}</div>
                            <div className="text-xs text-muted-foreground capitalize">
                              {(r.role ?? '').toLowerCase() || '—'}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge className={`${actionColor(r.action)} text-[10px]`}>
                              {ACTION_LABEL[r.action] ?? r.action}
                            </Badge>
                            {r.entity && (
                              <div className="text-[10px] text-muted-foreground mt-1 font-mono">
                                {r.entity}
                                {r.entityId ? `:${r.entityId.slice(-6)}` : ''}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-md break-words">
                            {summarize(r.meta)}
                          </TableCell>
                          <TableCell className="text-xs font-mono text-muted-foreground">
                            {r.ip?.replace('::ffff:', '') ?? '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {data?.total ?? 0} entri · halaman {page} dari {totalPages}
                  </span>
                  <div className="flex gap-1">
                    <Button
                      variant="outline" size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="outline" size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
