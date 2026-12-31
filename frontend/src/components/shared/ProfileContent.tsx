'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, API_ORIGIN } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { formatRupiah, formatDate } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, UserCircle, KeyRound, Save, Mail, CalendarDays, Wallet, Camera, Trash2, Trophy, LogOut } from 'lucide-react';

/** Konten halaman profil — dipakai semua role */
export function ProfileContent() {
  const { user, fetchMe, logout } = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const { data: myStats } = useQuery({
    queryKey: ['my-stats'],
    queryFn: async () => {
      const res = await api.get('/stats/me');
      return res.data.data as {
        rank: number | null;
        rankOf: number | null;
        rankLabel: string;
        vouchersSold?: number;
      };
    },
    staleTime: 60_000,
  });
  const [profile, setProfile] = useState({
    fullName: user?.fullName || '',
    phone: user?.phone || '',
  });
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [profileError, setProfileError] = useState('');
  const [pwdError, setPwdError] = useState('');

  const profileMutation = useMutation({
    mutationFn: async () => {
      const res = await api.patch('/auth/me', {
        ...(profile.fullName ? { fullName: profile.fullName } : {}),
        ...(profile.phone ? { phone: profile.phone } : {}),
      });
      return res.data;
    },
    onSuccess: async () => {
      toast.success('Profil diperbarui');
      await fetchMe();
    },
    onError: (err: any) => setProfileError(err?.response?.data?.message || 'Gagal menyimpan profil'),
  });

  const pwdMutation = useMutation({
    mutationFn: async () => {
      await api.post('/auth/change-password', {
        currentPassword: pwd.currentPassword,
        newPassword: pwd.newPassword,
      });
    },
    onSuccess: () => {
      toast.success('Password berhasil diganti');
      setPwd({ currentPassword: '', newPassword: '', confirm: '' });
    },
    onError: (err: any) => setPwdError(err?.response?.data?.message || 'Gagal mengganti password'),
  });

  const avatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/auth/avatar', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: async (res) => {
      toast.success('Foto profil diperbarui');
      if (res.data) useAuthStore.setState({ user: res.data });
      queryClient.invalidateQueries();
    },
    onError: (err: any) =>
      setProfileError(err?.response?.data?.message || 'Gagal mengunggah foto'),
  });

  const removeAvatarMutation = useMutation({
    mutationFn: async () => {
      await api.delete('/auth/avatar');
    },
    onSuccess: async () => {
      toast.success('Foto profil dihapus');
      await fetchMe();
      queryClient.invalidateQueries();
    },
    onError: () => setProfileError('Gagal menghapus foto'),
  });

  const submitProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    profileMutation.mutate();
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (pwd.newPassword.length < 8) return setPwdError('Password baru minimal 8 karakter');
    if (pwd.newPassword !== pwd.confirm) return setPwdError('Konfirmasi password tidak sama');
    pwdMutation.mutate();
  };

  if (!user) return null;

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      {/* Ringkasan akun */}
      <Card className="relative overflow-hidden border shadow-sm">
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-r from-blue-600 to-indigo-600" />
        <CardContent className="pt-14 pb-6 px-6 relative">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              {user?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl.startsWith('http') ? user.avatarUrl : `${API_ORIGIN}${user.avatarUrl}`}
                  alt="Foto profil"
                  className="w-16 h-16 rounded-2xl object-cover shadow-lg border-4 border-card"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg border-4 border-card">
                  <UserCircle className="w-9 h-9 text-white" />
                </div>
              )}
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) avatarMutation.mutate(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                title="Ganti foto profil"
                onClick={() => avatarInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-white dark:bg-slate-800 border shadow flex items-center justify-center hover:scale-110 transition-transform"
              >
                {avatarMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-foreground" />
                )}
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-xs text-muted-foreground">PNG, JPG, WebP &middot; maks 2MB</p>
              {user?.avatarUrl && (
                <button
                  type="button"
                  onClick={() => removeAvatarMutation.mutate()}
                  disabled={removeAvatarMutation.isPending}
                  className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 w-fit"
                >
                  <Trash2 className="w-3 h-3" /> Hapus foto
                </button>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-foreground">{user.fullName || user.username}</h2>
            {user.role === 'ADMIN' && <Badge className="bg-purple-600">Admin</Badge>}
            {user.role === 'RESELLER' && <Badge className="bg-blue-600">Reseller</Badge>}
            {user.role === 'CUSTOMER' && <Badge variant="secondary">Customer</Badge>}
            {myStats?.rank != null && user.role !== 'ADMIN' && (
              <Badge className="bg-gradient-to-r from-yellow-500 to-amber-500 text-white gap-1">
                <Trophy className="w-3 h-3" />
                Peringkat #{myStats.rank} {myStats.rankLabel}
              </Badge>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5"><Mail className="w-4 h-4" /> {user.username} / {user.email || '—'}</span>
            <span className="flex items-center gap-1.5"><CalendarDays className="w-4 h-4" /> Bergabung {formatDate(user.createdAt)}</span>
            {user.role === 'RESELLER' && (
              <span className="flex items-center gap-1.5 font-semibold text-blue-600">
                <Wallet className="w-4 h-4" /> {formatRupiah(user.balance || 0)}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Edit profil */}
      <Card>
        <CardHeader>
          <CardTitle>Data Profil</CardTitle>
          <CardDescription>Perbarui nama lengkap dan nomor HP Anda.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitProfile} className="space-y-4">
            {profileError && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{profileError}</div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Nama Lengkap</Label>
                <Input
                  value={profile.fullName}
                  onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                  placeholder="Nama lengkap"
                  maxLength={120}
                />
              </div>
              <div className="space-y-2">
                <Label>No. HP</Label>
                <Input
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  placeholder="08xxxxxxxxxx"
                  maxLength={20}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" className="bg-blue-600" disabled={profileMutation.isPending}>
                {profileMutation.isPending
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <><Save className="w-4 h-4 mr-2" /> Simpan Profil</>}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Ganti password */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="w-5 h-5" /> Ganti Password</CardTitle>
          <CardDescription>Password lama diverifikasi; sesi login di perangkat lain akan dicabut.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitPassword} className="space-y-4">
            {pwdError && <div className="text-destructive text-sm bg-destructive/10 p-2 rounded">{pwdError}</div>}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Password Saat Ini</Label>
                <Input
                  type="password" value={pwd.currentPassword}
                  onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })}
                  required autoComplete="current-password"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Password Baru (min. 8 karakter)</Label>
                  <Input
                    type="password" value={pwd.newPassword}
                    onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
                    required minLength={8} autoComplete="new-password"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Konfirmasi Password Baru</Label>
                  <Input
                    type="password" value={pwd.confirm}
                    onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })}
                    required minLength={8} autoComplete="new-password"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="destructive" disabled={pwdMutation.isPending}>
                {pwdMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ganti Password'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Keluar — hanya mobile (sidebar berisi tombol ini di desktop) */}
      <Card className="md:hidden border-red-500/25 shadow-sm">
        <CardContent className="p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Keluar dari akun</p>
            <p className="text-xs text-muted-foreground">Anda perlu login kembali untuk memakai aplikasi.</p>
          </div>
          <Button
            variant="outline"
            className="shrink-0 border-red-300 text-red-600 hover:bg-red-500/10 hover:text-red-700"
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
          >
            <LogOut className="w-4 h-4 mr-2" /> Keluar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
