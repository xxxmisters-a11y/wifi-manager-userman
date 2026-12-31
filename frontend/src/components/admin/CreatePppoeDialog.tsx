'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usePppoeProfiles, useCreatePppoe } from '@/hooks/useAdminPppoe';
import { api } from '@/lib/api';
import { formatRupiah } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, AlertCircle, CheckCircle2, Search, UserCircle } from 'lucide-react';
import axios from 'axios';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

interface AdminUser {
  id: string;
  username: string;
  fullName: string | null;
  role: string;
}

function roleBadge(role: string) {
  if (role === 'ADMIN') return <Badge className="bg-purple-600 text-[10px]">Admin</Badge>;
  if (role === 'RESELLER') return <Badge className="bg-blue-600 text-[10px]">Reseller</Badge>;
  return <Badge variant="secondary" className="text-[10px]">Customer</Badge>;
}

export function CreatePppoeDialog({ isOpen, onClose }: Props) {
  const { data: profiles, isLoading: loadProfiles } = usePppoeProfiles();
  const createMutation = useCreatePppoe();

  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [form, setForm] = useState({
    profileId: '',
    username: '',
    password: '',
    paymentMethod: 'CASH' as 'QRIS' | 'CASH',
    note: '',
  });
  const [error, setError] = useState('');
  const [successData, setSuccessData] = useState<any>(null);

  // Daftar user dari database — dipilih lewat pencarian, bukan input ID manual
  const { data: users, isLoading: loadingUsers } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const res = await api.get('/admin/users');
      return res.data.data as AdminUser[];
    },
    enabled: isOpen,
  });

  const filteredUsers = (users ?? []).filter((u) => {
    const q = userSearch.toLowerCase();
    return (
      u.username.toLowerCase().includes(q) ||
      (u.fullName ?? '').toLowerCase().includes(q)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedUser || !form.profileId || !form.username || !form.password) {
      return setError('Semua field bertanda * wajib diisi');
    }

    try {
      const res = await createMutation.mutateAsync({
        userId: selectedUser.id,
        profileId: form.profileId,
        username: form.username,
        password: form.password,
        paymentMethod: form.paymentMethod,
        note: form.note,
      });
      setSuccessData(res);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || 'Gagal membuat langganan');
      } else {
        setError('Terjadi kesalahan');
      }
    }
  };

  if (successData) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="sm:max-w-[425px] text-center">
          <div className="py-6 space-y-4">
            <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto" />
            <DialogTitle>Langganan Berhasil Dibuat</DialogTitle>
            <div className="bg-muted/40 p-4 rounded-lg text-sm text-left space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Pelanggan</span>
                <span className="font-bold">
                  {selectedUser?.fullName || selectedUser?.username}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Username PPPoE</span>
                <span className="font-bold">{form.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status Pembayaran</span>
                <span className="font-medium text-green-600">
                  {form.paymentMethod === 'CASH' ? 'Lunas (Tunai)' : 'Menunggu Pembayaran (QRIS)'}
                </span>
              </div>
            </div>
            <Button onClick={onClose} className="w-full">Tutup</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !createMutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Buat Langganan PPPoE</DialogTitle>
          <DialogDescription>Buat akun PPPoE baru untuk customer</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          {error && <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md flex items-center gap-2"><AlertCircle className="w-4 h-4" />{error}</div>}

          {/* Pilih pelanggan dari database */}
          <div className="space-y-2">
            <Label>Pelanggan *</Label>
            {selectedUser ? (
              <div className="flex items-center gap-3 p-3 rounded-lg border bg-muted/30">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                  {(selectedUser.fullName || selectedUser.username).slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="font-medium text-sm truncate">{selectedUser.fullName || selectedUser.username}</p>
                    {roleBadge(selectedUser.role)}
                  </div>
                  <p className="text-xs text-muted-foreground">@{selectedUser.username}</p>
                </div>
                <Button
                  type="button" variant="ghost" size="sm"
                  onClick={() => setSelectedUser(null)}
                >
                  Ganti
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari username / nama pelanggan..."
                    className="pl-10"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto border rounded-lg divide-y">
                  {loadingUsers ? (
                    <div className="flex justify-center p-4">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    </div>
                  ) : filteredUsers.length === 0 ? (
                    <p className="text-center text-sm text-muted-foreground py-4">Tidak ada user cocok.</p>
                  ) : (
                    filteredUsers.slice(0, 30).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedUser(u)}
                        className="w-full flex items-center gap-3 p-2.5 hover:bg-muted/50 transition-colors text-left"
                      >
                        <UserCircle className="w-8 h-8 text-muted-foreground shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-medium truncate">{u.fullName || u.username}</p>
                            {roleBadge(u.role)}
                          </div>
                          <p className="text-xs text-muted-foreground">@{u.username}</p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          <div className="space-y-2">
            <Label>Paket PPPoE *</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={form.profileId}
              onChange={(e) => setForm({ ...form, profileId: e.target.value })}
              required
            >
              <option value="">-- Pilih Paket --</option>
              {profiles?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatRupiah(p.price)}/bln - {p.rateLimit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Username PPPoE *</Label>
              <Input
                placeholder="user_pppoe"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Password *</Label>
              <Input
                type="text" // Sengaja text agar admin bisa copy
                placeholder="Rahasia123"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Metode Pembayaran *</Label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="payment"
                  checked={form.paymentMethod === 'CASH'}
                  onChange={() => setForm({ ...form, paymentMethod: 'CASH' })}
                />
                <span>Tunai (Lunas)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="payment"
                  checked={form.paymentMethod === 'QRIS'}
                  onChange={() => setForm({ ...form, paymentMethod: 'QRIS' })}
                />
                <span>QRIS (Tagih Customer)</span>
              </label>
            </div>
          </div>

          {form.paymentMethod === 'CASH' && (
            <div className="space-y-2">
              <Label>Catatan (Opsional)</Label>
              <Input
                placeholder="Contoh: Dibayar tunai di kantor"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={createMutation.isPending}>Batal</Button>
            <Button type="submit" className="bg-blue-600" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Buat Langganan'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
