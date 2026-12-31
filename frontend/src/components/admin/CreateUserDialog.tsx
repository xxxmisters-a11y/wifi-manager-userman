'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateUserDialog({ isOpen, onClose }: Props) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    username: '',
    email: '',
    password: '',
    fullName: '',
    phone: '',
    role: 'CUSTOMER',
    initialBalance: 0,
  });
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: async () => {
      await api.post('/admin/users', {
        ...form,
        email: form.email || undefined,
        fullName: form.fullName || undefined,
        phone: form.phone || undefined,
      });
    },
    onSuccess: () => {
      toast.success(`User ${form.username} berhasil dibuat`);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      onClose();
      setForm({ username: '', email: '', password: '', fullName: '', phone: '', role: 'CUSTOMER', initialBalance: 0 });
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || 'Gagal membuat user');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('Password minimal 8 karakter');
      return;
    }
    mutation.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Tambah User Baru</DialogTitle>
          <DialogDescription>Buat akun customer, reseller, atau admin lainnya.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          {error && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{error}</div>}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Username *</Label>
              <Input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="username"
                required
                minLength={3}
              />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="CUSTOMER">Customer</option>
                <option value="RESELLER">Reseller</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Email</Label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="email@contoh.com"
            />
          </div>

          <div className="space-y-2">
            <Label>Password * (min. 8 karakter)</Label>
            <Input
              type="text"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Password awal"
              required
              minLength={8}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Nama Lengkap</Label>
              <Input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Opsional"
              />
            </div>
            <div className="space-y-2">
              <Label>No. HP</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Opsional"
              />
            </div>
          </div>

          {form.role === 'RESELLER' && (
            <div className="space-y-2">
              <Label>Saldo Awal (Rp)</Label>
              <Input
                inputMode="numeric"
                value={form.initialBalance.toLocaleString('id-ID')}
                onChange={(e) =>
                  setForm({ ...form, initialBalance: Number(e.target.value.replace(/\D/g, '')) || 0 })
                }
              />
              <p className="text-xs text-muted-foreground">Dicatat sebagai mutasi saldo awal.</p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
              Batal
            </Button>
            <Button type="submit" className="bg-blue-600" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Buat User'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
