'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api, API_ORIGIN } from '@/lib/api';
import { toast } from 'sonner';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Edit, UserPlus, Wallet, KeyRound, Sparkles, FileSpreadsheet } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';
import { EditUserDialog } from '@/components/admin/EditUserDialog';
import { CreateUserDialog } from '@/components/admin/CreateUserDialog';
import { AdjustBalanceDialog } from '@/components/admin/AdjustBalanceDialog';
import { ResetPasswordDialog } from '@/components/admin/ResetPasswordDialog';
import { UserInsightDialog } from '@/components/admin/UserInsightDialog';

type DialogState =
  | { kind: 'none' }
  | { kind: 'create' }
  | { kind: 'edit'; user: any }
  | { kind: 'balance'; user: any }
  | { kind: 'password'; user: any };
  // digunakan juga oleh dialog Analisis AI
  ;

export default function AdminUsers() {
  useProtectedRoute(['ADMIN']);
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' });
  const [insightUser, setInsightUser] = useState<any | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const res = await api.get('/admin/users');
      return res.data.data;
    },
  });

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'ADMIN': return <Badge className="bg-purple-600">Admin</Badge>;
      case 'RESELLER': return <Badge className="bg-blue-600">Reseller</Badge>;
      case 'CUSTOMER': return <Badge variant="secondary">Customer</Badge>;
      default: return <Badge variant="outline">{role}</Badge>;
    }
  };

  return (
    <>
      <Header
        title="Manajemen Users"
        description="Kelola pengguna, saldo, dan akses"
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const res = await api.get('/admin/users/export', { responseType: 'blob' });
                  const url = URL.createObjectURL(res.data as Blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `pelanggan-${new Date().toISOString().slice(0, 10)}.xlsx`;
                  a.click();
                  URL.revokeObjectURL(url);
                  toast.success('Daftar pengguna diunduh (.xlsx)');
                } catch {
                  toast.error('Gagal mengunduh daftar pengguna');
                }
              }}
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" /> Export Excel
            </Button>
            <Button onClick={() => setDialog({ kind: 'create' })} className="bg-blue-600">
              <UserPlus className="w-4 h-4 mr-2" /> Tambah User
            </Button>
          </div>
        }
      />
      <div className="p-6">
        {isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : (
          <div className="bg-card rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Username</TableHead>
                  <TableHead>Kontak</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Saldo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Terdaftar</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.map((user: any) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {user.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={user.avatarUrl.startsWith('http') ? user.avatarUrl : `${API_ORIGIN}${user.avatarUrl}`}
                            alt=""
                            className="w-9 h-9 rounded-full object-cover shrink-0 border"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                            {(user.fullName || user.username).slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-foreground">{user.username}</div>
                          <div className="text-xs text-muted-foreground">{user.fullName || '-'}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{user.email}</div>
                      <div className="text-xs text-muted-foreground">{user.phone || '-'}</div>
                    </TableCell>
                    <TableCell>{getRoleBadge(user.role)}</TableCell>
                    <TableCell className="font-semibold text-blue-600">{formatRupiah(user.balance)}</TableCell>
                    <TableCell>
                      {user.isActive ? <span className="text-green-600 text-sm font-medium">Aktif</span> : <span className="text-red-600 text-sm font-medium">Nonaktif</span>}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDate(user.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost" size="sm" title="Atur Saldo"
                          onClick={() => setDialog({ kind: 'balance', user })}
                        >
                          <Wallet className="w-4 h-4 text-green-600" />
                        </Button>
                        <Button
                          variant="ghost" size="sm" title="Reset Password"
                          onClick={() => setDialog({ kind: 'password', user })}
                        >
                          <KeyRound className="w-4 h-4 text-orange-500" />
                        </Button>
                        <Button
                          variant="ghost" size="sm" title="Analisis AI"
                          onClick={() => setInsightUser(user)}
                        >
                          <Sparkles className="w-4 h-4 text-violet-600" />
                        </Button>
                                                <Button
                          variant="ghost" size="sm" title="Edit User"
                          onClick={() => setDialog({ kind: 'edit', user })}
                        >
                          <Edit className="w-4 h-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {dialog.kind === 'create' && (
        <CreateUserDialog isOpen onClose={() => setDialog({ kind: 'none' })} />
      )}
      {dialog.kind === 'edit' && (
        <EditUserDialog user={dialog.user} isOpen onClose={() => setDialog({ kind: 'none' })} />
      )}
      {dialog.kind === 'balance' && (
        <AdjustBalanceDialog user={dialog.user} isOpen onClose={() => setDialog({ kind: 'none' })} />
      )}
      {dialog.kind === 'password' && (
        <ResetPasswordDialog user={dialog.user} isOpen onClose={() => setDialog({ kind: 'none' })} />
      )}

      {insightUser && (
        <UserInsightDialog
          user={insightUser}
          isOpen={!!insightUser}
          onClose={() => setInsightUser(null)}
        />
      )}
    </>
  );
}
