'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Loader2, Plus, Pencil, Power, Network } from 'lucide-react';

interface PppoeProfileRow {
  id: string;
  name: string;
  umProfileName: string;
  price: string;
  rateLimit: string;
  validityDays: number;
  isActive: boolean;
}

interface UmProfile {
  name: string;
  validity?: string;
}

interface FormState {
  name: string;
  umProfileName: string;
  price: number;
  rateLimit: string;
  validityDays: number;
  isActive: boolean;
}

const emptyForm: FormState = {
  name: '',
  umProfileName: '',
  price: 0,
  rateLimit: '10M/10M',
  validityDays: 30,
  isActive: true,
};

/** Kelola paket PPPoE: tambah, ubah harga/kecepatan, aktif/nonaktif */
export function PppoeProfileManager() {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<{ open: boolean; profile: PppoeProfileRow | null }>({
    open: false,
    profile: null,
  });
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState('');

  const { data: profiles, isLoading } = useQuery({
    queryKey: ['admin-pppoe-profiles'],
    queryFn: async () => {
      const res = await api.get('/pppoe/profiles?all=true');
      return res.data.data as PppoeProfileRow[];
    },
  });

  const umQuery = useQuery({
    queryKey: ['mikrotik-profiles'],
    queryFn: async () => {
      const res = await api.get('/admin/mikrotik/profiles');
      return (res.data.data ?? []) as UmProfile[];
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const umProfiles = umQuery.data;
  const umGagal = umQuery.isError || (!umQuery.isLoading && (!umProfiles || umProfiles.length === 0));

  useEffect(() => {
    if (dialog.open) {
      setForm(
        dialog.profile
          ? {
              name: dialog.profile.name,
              umProfileName: dialog.profile.umProfileName,
              price: Number(dialog.profile.price),
              rateLimit: dialog.profile.rateLimit,
              validityDays: dialog.profile.validityDays,
              isActive: dialog.profile.isActive,
            }
          : emptyForm
      );
      setError('');
    }
  }, [dialog]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-pppoe-profiles'] });
    queryClient.invalidateQueries({ queryKey: ['pppoe-profiles'] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        umProfileName: form.umProfileName,
        price: form.price,
        rateLimit: form.rateLimit,
        validityDays: form.validityDays,
        ...(dialog.profile ? { isActive: form.isActive } : {}),
      };
      if (dialog.profile) {
        await api.put(`/pppoe/profiles/${dialog.profile.id}`, payload);
      } else {
        await api.post('/pppoe/profiles', payload);
      }
    },
    onSuccess: () => {
      toast.success(dialog.profile ? 'Paket diperbarui' : 'Paket PPPoE dibuat');
      invalidate();
      setDialog({ open: false, profile: null });
    },
    onError: (err: any) => setError(err?.response?.data?.message || 'Gagal menyimpan paket'),
  });

  const toggleMutation = useMutation({
    mutationFn: async (p: PppoeProfileRow) => {
      await api.put(`/pppoe/profiles/${p.id}`, { isActive: !p.isActive });
    },
    onSuccess: () => {
      toast.success('Status paket diubah');
      invalidate();
    },
    onError: () => toast.error('Gagal mengubah status'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.name || !form.umProfileName || !form.rateLimit) {
      return setError('Nama, profil MikroTik, dan rate limit wajib diisi');
    }
    if (form.price <= 0 || form.validityDays <= 0) {
      return setError('Harga dan masa aktif (hari) harus lebih dari 0');
    }
    saveMutation.mutate();
  };

  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold text-foreground">Paket PPPoE</h2>
        <Button onClick={() => setDialog({ open: true, profile: null })} className="bg-blue-600">
          <Plus className="w-4 h-4 mr-2" /> Tambah Paket
        </Button>
      </div>

      {isLoading ? (
        <TableSkeleton rows={4} columns={5} />
      ) : !profiles || profiles.length === 0 ? (
        <div className="flex flex-col items-center py-10 text-muted-foreground bg-card rounded-lg border">
          <Network className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">Belum ada paket PPPoE. Klik "Tambah Paket" untuk membuat.</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Nama Paket</TableHead>
                <TableHead>Profil MikroTik</TableHead>
                <TableHead>Harga / {profiles[0]?.validityDays ? 'per' : 'per'} Masa</TableHead>
                <TableHead>Rate Limit</TableHead>
                <TableHead>Masa Aktif</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="font-mono text-sm">{p.umProfileName}</TableCell>
                  <TableCell className="font-semibold">{formatRupiah(p.price)}</TableCell>
                  <TableCell className="font-mono text-sm">{p.rateLimit}</TableCell>
                  <TableCell className="text-sm">{p.validityDays} hari</TableCell>
                  <TableCell>
                    {p.isActive ? <Badge className="bg-green-500">Aktif</Badge> : <Badge variant="secondary">Nonaktif</Badge>}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost" size="sm" title={p.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        onClick={() => toggleMutation.mutate(p)}
                        disabled={toggleMutation.isPending}
                      >
                        <Power className={`w-4 h-4 ${p.isActive ? 'text-orange-500' : 'text-green-600'}`} />
                      </Button>
                      <Button variant="ghost" size="sm" title="Edit" onClick={() => setDialog({ open: true, profile: p })}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={dialog.open} onOpenChange={(open) => !open && !saveMutation.isPending && setDialog({ open: false, profile: null })}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{dialog.profile ? 'Edit Paket PPPoE' : 'Tambah Paket PPPoE'}</DialogTitle>
            <DialogDescription>Profil MikroTik diambil dari User Manager router.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-4">
            {error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>}

            <div className="space-y-2">
              <Label>Profil MikroTik (User Manager) *</Label>
              {umGagal ? (
                <div className="space-y-2">
                  <Input
                    value={form.umProfileName}
                    onChange={(e) => setForm({ ...form, umProfileName: e.target.value })}
                    placeholder="Tulis nama profil manual, contoh: PPP10M"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Router tidak terjangkau — tulis manual atau{' '}
                    <button type="button" className="text-blue-600 hover:underline" onClick={() => umQuery.refetch()}>
                      coba muat ulang
                    </button>.
                  </p>
                </div>
              ) : (
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.umProfileName}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((f) => ({ ...f, umProfileName: name, name: f.name || name }));
                  }}
                  required
                >
                  <option value="">-- Pilih Profil di Router --</option>
                  {umProfiles?.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} {p.validity ? `(${p.validity})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Nama Tampilan *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="space-y-2">
                <Label>Harga (Rp) *</Label>
                <Input
                  inputMode="numeric"
                  value={form.price.toLocaleString('id-ID')}
                  onChange={(e) => setForm({ ...form, price: num(e.target.value) })}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Rate Limit *</Label>
                <Input
                  value={form.rateLimit}
                  onChange={(e) => setForm({ ...form, rateLimit: e.target.value })}
                  placeholder="10M/10M"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Masa Aktif (hari) *</Label>
                <Input
                  inputMode="numeric"
                  value={String(form.validityDays)}
                  onChange={(e) => setForm({ ...form, validityDays: num(e.target.value) })}
                  required
                />
              </div>
            </div>

            {dialog.profile && (
              <div className="space-y-2">
                <Label>Status</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.isActive ? '1' : '0'}
                  onChange={(e) => setForm({ ...form, isActive: e.target.value === '1' })}
                >
                  <option value="1">Aktif — bisa dipilih saat buat langganan</option>
                  <option value="0">Nonaktif — disembunyikan</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => setDialog({ open: false, profile: null })} disabled={saveMutation.isPending}>
                Batal
              </Button>
              <Button type="submit" className="bg-blue-600" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : dialog.profile ? 'Simpan' : 'Buat Paket'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
