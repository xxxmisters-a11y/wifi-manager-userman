'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import type { AppInfo } from '@/types';

interface Props {
  info?: AppInfo | null; // null = buat baru
  isOpen: boolean;
  onClose: () => void;
}

export function InfoFormDialog({ info, isOpen, onClose }: Props) {
  const queryClient = useQueryClient();
  const isEdit = !!info;
  const [form, setForm] = useState({
    title: '',
    body: '',
    audience: 'ALL' as 'ALL' | 'CUSTOMER' | 'RESELLER',
    isActive: true,
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (info) {
      setForm({ title: info.title, body: info.body, audience: info.audience, isActive: info.isActive ?? true });
    } else {
      setForm({ title: '', body: '', audience: 'ALL', isActive: true });
    }
  }, [info, isOpen]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (isEdit) await api.patch(`/admin/infos/${info!.id}`, form);
      else await api.post('/admin/infos', form);
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Info diperbarui' : 'Info dipublikasikan');
      queryClient.invalidateQueries({ queryKey: ['admin-infos'] });
      onClose();
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Gagal menyimpan info');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.title.trim().length < 3 || form.body.trim().length < 3) {
      setError('Judul dan isi minimal 3 karakter');
      return;
    }
    mutation.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Info' : 'Buat Info Baru'}</DialogTitle>
          <DialogDescription>
            Info aktif tampil di dashboard customer/reseller sesuai target pembacanya.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          {error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>}

          <div className="space-y-2">
            <Label>Judul *</Label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Contoh: Maintenance jaringan malam ini"
              required
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            <Label>Isi *</Label>
            <textarea
              className="flex min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              placeholder="Tulis isi pengumuman di sini..."
              required
              maxLength={5000}
            />
            <p className="text-xs text-muted-foreground">{form.body.length}/5000 karakter</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Target Pembaca</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value as any })}
              >
                <option value="ALL">Semua (Customer &amp; Reseller)</option>
                <option value="CUSTOMER">Hanya Customer</option>
                <option value="RESELLER">Hanya Reseller</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.isActive ? '1' : '0'}
                onChange={(e) => setForm({ ...form, isActive: e.target.value === '1' })}
              >
                <option value="1">Aktif (tampil)</option>
                <option value="0">Nonaktif (disembunyikan)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
              Batal
            </Button>
            <Button type="submit" className="bg-blue-600" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : isEdit ? 'Simpan' : 'Publikasikan'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
