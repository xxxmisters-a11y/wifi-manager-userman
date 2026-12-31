'use client';

import { TableSkeleton } from '@/components/shared/LoadingSkeletons';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Loader2, Plus, Pencil, Power, Ticket } from 'lucide-react';
import type { VoucherProfile } from '@/types';

interface UmProfile {
  name: string;
  validity?: string;
}

interface FormState {
  name: string;
  umProfileName: string;
  priceCustomer: number;
  priceReseller: number;
  validity: string;
  timeLimit: string;
  dataLimit: string;
  isActive: boolean;
}

const emptyForm: FormState = {
  name: '',
  umProfileName: '',
  priceCustomer: 0,
  priceReseller: 0,
  validity: '',
  timeLimit: '',
  dataLimit: '',
  isActive: true,
};

/** Kelola profil voucher: tambah, ubah harga, aktif/nonaktif */
export function VoucherProfileManager() {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<{ open: boolean; profile: VoucherProfile | null }>({
    open: false,
    profile: null,
  });
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState('');

  const { data: profiles, isLoading } = useQuery({
    queryKey: ['admin-voucher-profiles'],
    queryFn: async () => {
      const res = await api.get('/vouchers/profiles?all=true');
      return res.data.data as VoucherProfile[];
    },
  });

  // Profil yang tersedia di MikroTik User Manager — untuk pilihan dropdown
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
      if (dialog.profile) {
        setForm({
          name: dialog.profile.name,
          umProfileName: dialog.profile.umProfileName,
          priceCustomer: Number(dialog.profile.priceCustomer),
          priceReseller: Number(dialog.profile.priceReseller),
          validity: dialog.profile.validity,
          timeLimit: dialog.profile.timeLimit ?? '',
          dataLimit: dialog.profile.dataLimit ?? '',
          isActive: dialog.profile.isActive,
        });
      } else {
        setForm(emptyForm);
      }
      setError('');
    }
  }, [dialog]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        umProfileName: form.umProfileName,
        priceCustomer: form.priceCustomer,
        priceReseller: form.priceReseller,
        validity: form.validity,
        ...(form.timeLimit ? { timeLimit: form.timeLimit } : {}),
        ...(form.dataLimit ? { dataLimit: form.dataLimit } : {}),
        ...(dialog.profile ? { isActive: form.isActive } : {}),
      };
      if (dialog.profile) {
        await api.put(`/vouchers/profiles/${dialog.profile.id}`, payload);
      } else {
        await api.post('/vouchers/profiles', payload);
      }
    },
    onSuccess: () => {
      toast.success(dialog.profile ? 'Profil diperbarui' : 'Profil voucher dibuat');
      queryClient.invalidateQueries({ queryKey: ['admin-voucher-profiles'] });
      queryClient.invalidateQueries({ queryKey: ['voucher-catalog'] });
      setDialog({ open: false, profile: null });
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Gagal menyimpan profil');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (p: VoucherProfile) => {
      await api.put(`/vouchers/profiles/${p.id}`, { isActive: !p.isActive });
    },
    onSuccess: () => {
      toast.success('Status profil diubah');
      queryClient.invalidateQueries({ queryKey: ['admin-voucher-profiles'] });
      queryClient.invalidateQueries({ queryKey: ['voucher-catalog'] });
    },
    onError: () => toast.error('Gagal mengubah status profil'),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.name || !form.umProfileName || !form.validity) {
      return setError('Nama, profil MikroTik, dan masa aktif wajib diisi');
    }
    if (form.priceCustomer <= 0 || form.priceReseller <= 0) {
      return setError('Harga harus lebih dari 0');
    }
    if (form.priceReseller > form.priceCustomer) {
      return setError('Harga reseller seharusnya tidak melebihi harga customer');
    }
    saveMutation.mutate();
  };

  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

  // Saat pilih profil UM: isi otomatis nama & masa aktif jika masih kosong
  const onUmProfileChange = (name: string) => {
    const um = umProfiles?.find((p) => p.name === name);
    setForm((f) => ({
      ...f,
      umProfileName: name,
      name: f.name || name,
      validity: f.validity || (um?.validity ?? ''),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold text-foreground">Profil Voucher</h2>
        <Button onClick={() => setDialog({ open: true, profile: null })} className="bg-blue-600">
          <Plus className="w-4 h-4 mr-2" /> Tambah Profil
        </Button>
      </div>

      {isLoading ? (
        <TableSkeleton rows={4} columns={5} />
      ) : !profiles || profiles.length === 0 ? (
        <div className="flex flex-col items-center py-10 text-muted-foreground bg-card rounded-lg border">
          <Ticket className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">Belum ada profil voucher. Klik "Tambah Profil" untuk membuat.</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Nama Profil</TableHead>
                <TableHead>Profil MikroTik</TableHead>
                <TableHead>Harga Customer</TableHead>
                <TableHead>Harga Reseller</TableHead>
                <TableHead>Masa Aktif</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{p.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.createdAt ? `dibuat ${formatDate(p.createdAt)}` : ''}
                      {p.timeLimit ? ` · waktu ${p.timeLimit}` : ''}
                      {p.dataLimit ? ` · kuota ${p.dataLimit}` : ''}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">{p.umProfileName}</TableCell>
                  <TableCell className="font-semibold">{formatRupiah(p.priceCustomer)}</TableCell>
                  <TableCell className="text-blue-600 font-semibold">{formatRupiah(p.priceReseller)}</TableCell>
                  <TableCell className="text-sm">{p.validity}</TableCell>
                  <TableCell>
                    {p.isActive ? (
                      <Badge className="bg-green-500">Aktif</Badge>
                    ) : (
                      <Badge variant="secondary">Nonaktif</Badge>
                    )}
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

      {/* Dialog tambah/edit profil */}
      <Dialog open={dialog.open} onOpenChange={(open) => !open && !saveMutation.isPending && setDialog({ open: false, profile: null })}>
        <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{dialog.profile ? 'Edit Profil Voucher' : 'Tambah Profil Voucher'}</DialogTitle>
            <DialogDescription>
              Profil MikroTik diambil langsung dari User Manager router.
            </DialogDescription>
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
                    placeholder="Tulis nama profil manual, contoh: 7hari"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Daftar profil tidak bisa dimuat (router tidak terjangkau). Tulis nama profil
                    sesuai yang ada di User Manager, atau{' '}
                    <button
                      type="button"
                      className="text-blue-600 hover:underline"
                      onClick={() => umQuery.refetch()}
                    >
                      coba muat ulang
                    </button>
                    .
                  </p>
                </div>
              ) : (
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.umProfileName}
                  onChange={(e) => onUmProfileChange(e.target.value)}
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
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Voucher 7 Hari"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Masa Aktif *</Label>
                <Input
                  value={form.validity}
                  onChange={(e) => setForm({ ...form, validity: e.target.value })}
                  placeholder="1d, 3d, 7d, 30d"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Harga Customer (Rp) *</Label>
                <Input
                  inputMode="numeric"
                  value={form.priceCustomer.toLocaleString('id-ID')}
                  onChange={(e) => setForm({ ...form, priceCustomer: num(e.target.value) })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Harga Reseller (Rp) *</Label>
                <Input
                  inputMode="numeric"
                  value={form.priceReseller.toLocaleString('id-ID')}
                  onChange={(e) => setForm({ ...form, priceReseller: num(e.target.value) })}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Batas Waktu (opsional)</Label>
                <Input
                  value={form.timeLimit}
                  onChange={(e) => setForm({ ...form, timeLimit: e.target.value })}
                  placeholder="Contoh: 3h"
                />
              </div>
              <div className="space-y-2">
                <Label>Batas Kuota (opsional)</Label>
                <Input
                  value={form.dataLimit}
                  onChange={(e) => setForm({ ...form, dataLimit: e.target.value })}
                  placeholder="Contoh: 5G"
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
                  <option value="1">Aktif — tampil di katalog</option>
                  <option value="0">Nonaktif — disembunyikan</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={() => setDialog({ open: false, profile: null })} disabled={saveMutation.isPending}>
                Batal
              </Button>
              <Button type="submit" className="bg-blue-600" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : dialog.profile ? 'Simpan' : 'Buat Profil'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
