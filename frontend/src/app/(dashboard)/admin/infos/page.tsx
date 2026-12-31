'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Megaphone, Plus, Pencil, Trash2, Power, Sparkles } from 'lucide-react';
import { TableSkeleton } from '@/components/shared/LoadingSkeletons';
import { InfoFormDialog } from '@/components/admin/InfoFormDialog';
import { AiDraftDialog } from '@/components/admin/AiBroadcastDialog';
import type { AppInfo } from '@/types';

export default function AdminInfos() {
  useProtectedRoute(['ADMIN']);
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<{ open: boolean; info: AppInfo | null }>({ open: false, info: null });
  const [aiOpen, setAiOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-infos'],
    queryFn: async () => {
      const res = await api.get('/admin/infos');
      return res.data.data as AppInfo[];
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (info: AppInfo) => {
      await api.patch(`/admin/infos/${info.id}`, { isActive: !info.isActive });
    },
    onSuccess: () => {
      toast.success('Status info diubah');
      queryClient.invalidateQueries({ queryKey: ['admin-infos'] });
    },
    onError: () => toast.error('Gagal mengubah status'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/admin/infos/${id}`);
    },
    onSuccess: () => {
      toast.success('Info dihapus');
      queryClient.invalidateQueries({ queryKey: ['admin-infos'] });
    },
    onError: () => toast.error('Gagal menghapus info'),
  });

  const audienceBadge = (a: string) => {
    if (a === 'RESELLER') return <Badge className="bg-blue-600">Reseller</Badge>;
    if (a === 'CUSTOMER') return <Badge variant="secondary">Customer</Badge>;
    return <Badge className="bg-purple-600">Semua</Badge>;
  };

  return (
    <>
      <Header
        title="Info & Pengumuman"
        description="Buat pengumuman yang tampil di dashboard customer dan reseller"
        action={
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <Button variant="outline" onClick={() => setAiOpen(true)} className="h-11 flex-1 lg:h-8 lg:flex-none">
              <Sparkles className="w-4 h-4 text-violet-600" /> Buat dengan AI
            </Button>
            <Button onClick={() => setDialog({ open: true, info: null })} className="h-11 flex-1 bg-blue-600 lg:h-8 lg:flex-none">
              <Plus className="w-4 h-4" /> Buat Info
            </Button>
          </div>
        }
      />
      <div className="p-6">
        {isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : !data || data.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-muted-foreground bg-card rounded-lg border">
            <Megaphone className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium text-foreground">Belum ada info</p>
            <p className="text-sm">Klik &quot;Buat Info&quot; untuk membuat pengumuman pertama.</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Judul &amp; Isi</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Dibuat</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((info) => (
                  <TableRow key={info.id}>
                    <TableCell className="max-w-[380px]">
                      <div className="font-medium text-foreground">{info.title}</div>
                      <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5 whitespace-pre-line">
                        {info.body}
                      </div>
                      {info.createdBy && (
                        <div className="text-[11px] text-muted-foreground/70 mt-1">oleh {info.createdBy.username}</div>
                      )}
                    </TableCell>
                    <TableCell>{audienceBadge(info.audience)}</TableCell>
                    <TableCell>
                      {info.isActive ? (
                        <span className="text-green-600 text-sm font-medium">Aktif</span>
                      ) : (
                        <span className="text-muted-foreground text-sm font-medium">Nonaktif</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDate(info.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost" size="sm" title={info.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          disabled={toggleMutation.isPending}
                          onClick={() => toggleMutation.mutate(info)}
                        >
                          <Power className={`w-4 h-4 ${info.isActive ? 'text-orange-500' : 'text-green-600'}`} />
                        </Button>
                        <Button variant="ghost" size="sm" title="Edit" onClick={() => setDialog({ open: true, info })}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost" size="sm" title="Hapus"
                          disabled={deleteMutation.isPending}
                          onClick={() => {
                            if (confirm(`Hapus info "${info.title}"?`)) deleteMutation.mutate(info.id);
                          }}
                        >
                          <Trash2 className="w-4 h-4 text-red-600" />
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

      <InfoFormDialog
        info={dialog.info}
        isOpen={dialog.open}
        onClose={() => setDialog({ open: false, info: null })}
      />

      <AiDraftDialog isOpen={aiOpen} onClose={() => setAiOpen(false)} />
    </>
  );
}
