'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Save, Store, Server, SlidersHorizontal, Loader2, CheckCircle2, XCircle, Info, Upload, Trash2, ImagePlus, Send, Wifi, Sparkles, ReceiptText, ShieldCheck } from 'lucide-react';
import { TableSkeleton, CardListSkeleton, ContentSkeleton } from '@/components/shared/LoadingSkeletons';
import { AppLogo } from '@/components/shared/AppLogo';
import { useVoucherBgUrl } from '@/hooks/useAppName';

interface AppSettings {
  appName: string;
  businessPhone: string;
  logoUrl: string;
  voucherBgUrl: string;
  voucherLoginUrl: string;
  voucherWarningText: string;
  voucherShowPrice: boolean;
  voucherShowDuration: boolean;
  voucherShowLogin: boolean;
  voucherShowWarning: boolean;
  voucherShowCs: boolean;
  voucherShowDate: boolean;
  voucherShowBadge: boolean;
  voucherShowLogo: boolean;
  aboutContent: string;
  minTopupAmount: number;
  qrisActiveMinutes: number;
  cashExpiresDays: number;
  pppoeReminderDays: number;
  pppoeAutoTerminateDays: number;
  invoiceMaxReminders: number;
  chatEnabled: boolean;
  voucherCleanupEnabled: boolean;
  voucherCleanupDays: number;
  whatsappEnabled: boolean;
  whatsappUrl: string;
  whatsappSession: string;
  whatsappApiKey: string;
  // Fallback membaca data setting lama saat migrasi
  wahaEnabled?: boolean;
  wahaUrl?: string;
  wahaSession?: string;
  wahaApiKey?: string;
  invoiceGenerateDays: number;
  portalEnabled: boolean;
  portalBuyEnabled: boolean;
  aiEnabled: boolean;
  aiProvider: string;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  admin2faEnabled: boolean;
  lowStockThreshold: number;
}

type PingState = 'idle' | 'checking' | 'ok' | 'fail';

export default function AdminSettings() {
  useProtectedRoute(['ADMIN']);
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const voucherBgPreview = useVoucherBgUrl();
  const [form, setForm] = useState<AppSettings | null>(null);
  const [ping, setPing] = useState<PingState>('idle');
  const [waPhone, setWaPhone] = useState('');
  const [aiTesting, setAiTesting] = useState(false);
  const [aiSummary, setAiSummary] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [waTesting, setWaTesting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: async () => {
      const res = await api.get('/admin/settings');
      return res.data.data as AppSettings;
    },
  });

  useEffect(() => {
    if (data) {
      setForm({
        ...data,
        whatsappEnabled: data.whatsappEnabled ?? data.wahaEnabled ?? false,
        whatsappUrl: data.whatsappUrl ?? data.wahaUrl ?? 'http://127.0.0.1:3000',
        whatsappSession: data.whatsappSession ?? data.wahaSession ?? 'default',
        whatsappApiKey: data.whatsappApiKey ?? data.wahaApiKey ?? '',
      });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async (payload: AppSettings) => {
      const res = await api.put('/admin/settings', payload);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Pengaturan berhasil disimpan');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyimpan pengaturan');
    },
  });

  const logoMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/admin/settings/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Logo berhasil diperbarui');
      queryClient.invalidateQueries({ queryKey: ['app-name'] });
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengunggah logo');
    },
  });

  const removeLogoMutation = useMutation({
    mutationFn: async () => {
      await api.delete('/admin/settings/logo');
    },
    onSuccess: () => {
      toast.success('Logo dihapus, kembali ke default');
      queryClient.invalidateQueries({ queryKey: ['app-name'] });
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: () => toast.error('Gagal menghapus logo'),
  });

  const bgMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/admin/settings/voucher-bg', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Background voucher diperbarui');
      queryClient.invalidateQueries({ queryKey: ['app-name'] });
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengunggah background');
    },
  });

  const removeBgMutation = useMutation({
    mutationFn: async () => {
      await api.delete('/admin/settings/voucher-bg');
    },
    onSuccess: () => {
      toast.success('Background voucher dihapus');
      queryClient.invalidateQueries({ queryKey: ['app-name'] });
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: () => toast.error('Gagal menghapus background'),
  });

  const testWa = async () => {
    if (waPhone.replace(/\D/g, '').length < 9) {
      toast.error('Masukkan nomor WhatsApp yang valid');
      return;
    }
    setWaTesting(true);
    try {
      await api.post('/admin/settings/test-wa', { phone: waPhone });
      toast.success('Pesan tes terkirim — cek WhatsApp');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengirim pesan tes');
    } finally {
      setWaTesting(false);
    }
  };

  const testConnection = async () => {
    setPing('checking');
    try {
      await api.get('/admin/mikrotik/ping');
      setPing('ok');
      toast.success('Koneksi MikroTik berhasil');
    } catch {
      setPing('fail');
      toast.error('Tidak dapat terhubung ke MikroTik');
    }
  };

  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const set = (key: keyof AppSettings, value: string | number | boolean) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  if (isLoading || !form) {
    return (
      <>
        <Header title="Pengaturan Aplikasi" description="Konfigurasi aplikasi dan integrasi" />
        <div className="p-6"><ContentSkeleton lines={8} /></div>
      </>
    );
  }

  return (
    <>
      <Header title="Pengaturan Aplikasi" description="Konfigurasi bisnis, operasional, dan integrasi" />
      <div className="p-6 max-w-4xl space-y-6">

        {/* Profil Bisnis */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Store className="w-5 h-5" /> Profil Bisnis</CardTitle>
            <CardDescription>Informasi ini akan tampil pada struk dan halaman pembayaran.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Logo bisnis */}
            <div className="flex items-center gap-4 p-4 rounded-lg border bg-muted/30">
              <AppLogo className="w-16 h-16 rounded-2xl border bg-background p-1.5" />
              <div className="flex-1">
                <p className="text-sm font-medium">Logo Bisnis</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  PNG, JPG, WebP, atau SVG &middot; maks 2MB &middot; tampil di sidebar, login, dan halaman Tentang.
                </p>
                <div className="flex gap-2 mt-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) logoMutation.mutate(file);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={logoMutation.isPending}
                  >
                    {logoMutation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4 mr-1.5" />
                    )}
                    {data?.logoUrl ? 'Ganti Logo' : 'Unggah Logo'}
                  </Button>
                  {!!data?.logoUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => removeLogoMutation.mutate()}
                      disabled={removeLogoMutation.isPending}
                    >
                      <Trash2 className="w-4 h-4 mr-1.5" /> Hapus
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Kartu cetak voucher */}
            <div className="flex items-center gap-4 p-4 rounded-lg border bg-muted/30">
              <div
                className="w-20 h-14 rounded-lg border overflow-hidden bg-background flex items-center justify-center shrink-0"
                style={voucherBgPreview ? { backgroundImage: `url('${voucherBgPreview}')`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                {!voucherBgPreview && <ImagePlus className="w-5 h-5 text-muted-foreground" />}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">Background Kartu Voucher (opsional)</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Tanpa background: kartu memakai gradien warna yang berbeda per profil. PNG/JPG/WebP maks 2MB.
                </p>
                <div className="flex gap-2 mt-3">
                  <input
                    ref={bgInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) bgMutation.mutate(file);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => bgInputRef.current?.click()}
                    disabled={bgMutation.isPending}
                  >
                    {bgMutation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4 mr-1.5" />
                    )}
                    {data?.voucherBgUrl ? 'Ganti Background' : 'Unggah Background'}
                  </Button>
                  {!!data?.voucherBgUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => removeBgMutation.mutate()}
                      disabled={removeBgMutation.isPending}
                    >
                      <Trash2 className="w-4 h-4 mr-1.5" /> Hapus
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Komponen kartu cetak voucher */}
            <div className="p-4 rounded-lg border bg-muted/30 space-y-4">
              <div>
                <p className="text-sm font-medium flex items-center gap-1.5"><ReceiptText className="w-4 h-4 text-blue-500" /> Komponen Kartu Cetak Voucher</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Atur isi kartu saat mencetak voucher fisik. Perubahan langsung terlihat di halaman Cetak Voucher.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Alamat Login Hotspot</Label>
                  <Input
                    value={form.voucherLoginUrl}
                    onChange={(e) => set('voucherLoginUrl', e.target.value)}
                    placeholder="mis. login.g-net.id"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Teks Peringatan</Label>
                  <Input
                    value={form.voucherWarningText}
                    onChange={(e) => set('voucherWarningText', e.target.value)}
                    placeholder="Pastikan perangkat sudah terhubung..."
                    maxLength={160}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Komponen yang dicetak</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                  {([
                    ['voucherShowPrice', 'Harga'],
                    ['voucherShowDuration', 'Durasi'],
                    ['voucherShowLogin', 'Alamat Login'],
                    ['voucherShowWarning', 'Teks Peringatan'],
                    ['voucherShowCs', 'Nomor CS'],
                    ['voucherShowDate', 'Tanggal'],
                    ['voucherShowBadge', 'Label VOUCHER'],
                    ['voucherShowLogo', 'Logo/Ikon WiFi'],
                  ] as const).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs cursor-pointer hover:bg-background transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={form[key]}
                        onChange={(e) => set(key, e.target.checked)}
                        className="h-3.5 w-3.5 accent-blue-600"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Nama Bisnis</Label>
                <Input value={form.appName} onChange={(e) => set('appName', e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Nomor Telepon</Label>
                <Input
                  value={form.businessPhone}
                  onChange={(e) => set('businessPhone', e.target.value)}
                  placeholder="08xxxxxxxxxx"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Keamanan */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-emerald-600" /> Keamanan</CardTitle>
            <CardDescription>Lapisan perlindungan tambahan untuk akun admin.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 max-w-md">
              <Label>Verifikasi Dua Langkah (2FA)</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.admin2faEnabled ? '1' : '0'}
                onChange={(e) => set('admin2faEnabled', e.target.value === '1')}
              >
                <option value="1">Aktif — OTP WhatsApp setelah password</option>
                <option value="0">Nonaktif — password saja</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Saat aktif, login admin meminta kode 6 digit yang dikirim ke nomor HP admin (profil).
                Butuh WhatsApp Gateway (wa-express) aktif; bila gateway sedang bermasalah, login tetap bisa dilanjutkan tanpa OTP.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Halaman Tentang */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Info className="w-5 h-5" /> Halaman Tentang</CardTitle>
            <CardDescription>Konten ini tampil di halaman "Tentang" untuk semua pengguna.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label>Isi Halaman Tentang</Label>
              <textarea
                className="flex min-h-[140px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={form.aboutContent}
                onChange={(e) => set('aboutContent', e.target.value)}
                maxLength={5000}
                placeholder="Ceritakan tentang layanan Anda..."
              />
              <p className="text-xs text-muted-foreground">{form.aboutContent.length}/5000 karakter</p>
            </div>
          </CardContent>
        </Card>

        {/* Operasional */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><SlidersHorizontal className="w-5 h-5" /> Operasional</CardTitle>
            <CardDescription>Aturan transaksi langsung dipakai oleh sistem.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Minimal Top Up Saldo (Rp)</Label>
              <Input
                inputMode="numeric"
                value={form.minTopupAmount.toLocaleString('id-ID')}
                onChange={(e) => set('minTopupAmount', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Berlaku untuk top up saldo reseller.</p>
            </div>
            <div className="space-y-2">
              <Label>Umur QRIS (menit)</Label>
              <Input
                inputMode="numeric"
                value={form.qrisActiveMinutes}
                onChange={(e) => set('qrisActiveMinutes', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Transaksi QRIS expired setelah rentang ini.</p>
            </div>
            <div className="space-y-2">
              <Label>Umur Bukti Tunai (hari)</Label>
              <Input
                inputMode="numeric"
                value={form.cashExpiresDays}
                onChange={(e) => set('cashExpiresDays', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Batas waktu upload bukti setor tunai.</p>
            </div>
            <div className="space-y-2">
              <Label>Live Chat</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.chatEnabled ? '1' : '0'}
                onChange={(e) => set('chatEnabled', e.target.value === '1')}
              >
                <option value="1">Aktif — chat dapat digunakan</option>
                <option value="0">Nonaktif — menu chat disembunyikan</option>
              </select>
              <p className="text-xs text-muted-foreground">Matikan untuk menonaktifkan fitur chat sepenuhnya.</p>
            </div>
            <div className="space-y-2">
              <Label>Ambang Stok Voucher Menipis</Label>
              <Input
                inputMode="numeric"
                value={form.lowStockThreshold}
                onChange={(e) => set('lowStockThreshold', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Stok di bawah angka ini memicu peringatan WA ke admin. Isi 0 untuk mematikan.</p>
            </div>
            <div className="space-y-2">
              <Label>Pembersihan Voucher dari Router</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.voucherCleanupEnabled ? '1' : '0'}
                onChange={(e) => set('voucherCleanupEnabled', e.target.value === '1')}
              >
                <option value="1">Aktif — voucher terpakai dihapus dari router</option>
                <option value="0">Nonaktif — semua voucher tetap di router</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Data laporan di aplikasi tidak ikut terhapus. Dijalankan otomatis setiap hari.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Hapus voucher terpakai setelah (hari)</Label>
              <Input
                inputMode="numeric"
                value={form.voucherCleanupDays}
                onChange={(e) => set('voucherCleanupDays', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                Dihitung sejak voucher mulai dipakai pelanggan.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Reminder PPPoE (hari sebelum tempo)</Label>
              <Input
                inputMode="numeric"
                value={form.pppoeReminderDays}
                onChange={(e) => set('pppoeReminderDays', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Notifikasi pengingat dikirim harian pada rentang ini.</p>
            </div>
            <div className="space-y-2">
              <Label>Hentikan Otomatis jika Tak Dibayar (hari)</Label>
              <Input
                inputMode="numeric"
                value={form.pppoeAutoTerminateDays}
                onChange={(e) => set('pppoeAutoTerminateDays', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                Langganan yang lewat jatuh tempo selama ini dihentikan otomatis: akun router dinonaktifkan,
                tagihan dibatalkan, dan pengingat berhenti. 0 = nonaktif.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Maksimal Pengingat per Tagihan</Label>
              <Input
                inputMode="numeric"
                value={form.invoiceMaxReminders}
                onChange={(e) => set('invoiceMaxReminders', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                Setelah sebanyak ini, tagihan yang belum dibayar tidak lagi diingatkan via WhatsApp. 0 = tanpa batas.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Buat Tagihan PPPoE (hari sebelum tempo)</Label>
              <Input
                inputMode="numeric"
                value={form.invoiceGenerateDays}
                onChange={(e) => set('invoiceGenerateDays', num(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Tagihan bulanan dibuat otomatis pada rentang ini.</p>
            </div>
          </CardContent>
        </Card>

        {/* AI Assistant */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Sparkles className="w-5 h-5" /> AI Assistant</CardTitle>
            <CardDescription>Copilot admin &amp; ringkasan harian otomatis. Mendukung API kompatibel OpenAI dan Anthropic — endpoint bisa disesuaikan.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Status AI</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.aiEnabled ? '1' : '0'}
                onChange={(e) => set('aiEnabled', e.target.value === '1')}
              >
                <option value="1">Aktif — copilot &amp; ringkasan menyala</option>
                <option value="0">Nonaktif</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Provider</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.aiProvider}
                onChange={(e) => {
                  const v = e.target.value;
                  setForm((f) =>
                    f
                      ? {
                          ...f,
                          aiProvider: v,
                          aiBaseUrl: v === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1',
                          aiModel: v === 'anthropic' ? 'claude-3-5-haiku-latest' : 'gpt-4o-mini',
                        }
                      : f
                  );
                }}
              >
                <option value="openai">OpenAI-compatible</option>
                <option value="anthropic">Anthropic-compatible</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Base URL (bisa disesuaikan)</Label>
              <Input
                value={form.aiBaseUrl}
                onChange={(e) => set('aiBaseUrl', e.target.value)}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="space-y-2">
              <Label>Model</Label>
              <Input
                value={form.aiModel}
                onChange={(e) => set('aiModel', e.target.value)}
                placeholder="gpt-4o-mini"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label>API Key</Label>
              <Input
                type="password"
                value={form.aiApiKey}
                onChange={(e) => set('aiApiKey', e.target.value)}
                placeholder="sk-..."
              />
            </div>
          </CardContent>
        </Card>

        {/* Portal Publik */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Wifi className="w-5 h-5" /> Portal Publik (Captive Portal)</CardTitle>
            <CardDescription>
              Halaman tanpa login untuk pengguna WiFi: cek status voucher &amp; beli voucher langsung dari HP.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Status Portal</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.portalEnabled ? '1' : '0'}
                onChange={(e) => set('portalEnabled', e.target.value === '1')}
              >
                <option value="1">Aktif — halaman publik dapat diakses</option>
                <option value="0">Nonaktif — halaman publik ditutup</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Alamat portal: <span className="font-mono">/portal</span> di domain aplikasi Anda.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Pembelian di Portal</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.portalBuyEnabled ? '1' : '0'}
                onChange={(e) => set('portalBuyEnabled', e.target.value === '1')}
              >
                <option value="1">Boleh — pengguna bisa beli voucher via QRIS</option>
                <option value="0">Tidak — hanya cek status voucher</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Matikan jika ingin portal hanya untuk mengecek voucher yang sudah dibeli.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* WhatsApp Gateway (wa-express) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Store className="w-5 h-5" /> WhatsApp Gateway (wa-express)</CardTitle>
            <CardDescription>Kirim notifikasi otomatis melalui service wa-express: voucher, top-up, tagihan, OTP, dan pengingat PPPoE.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Status Gateway</Label>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.whatsappEnabled ? '1' : '0'}
                onChange={(e) => set('whatsappEnabled', e.target.value === '1')}
              >
                <option value="1">Aktif — notifikasi WA dikirim</option>
                <option value="0">Nonaktif — tanpa notifikasi WA</option>
              </select>
              <p className="text-xs text-muted-foreground">Nomor WA pelanggan diambil dari kolom No. HP profilnya.</p>
            </div>
            <div className="space-y-2">
              <Label>URL Gateway wa-express</Label>
              <Input
                value={form.whatsappUrl}
                onChange={(e) => set('whatsappUrl', e.target.value)}
                placeholder="http://127.0.0.1:3000"
              />
            </div>
            <div className="space-y-2">
              <Label>Nama Session</Label>
              <Input
                value={form.whatsappSession}
                onChange={(e) => set('whatsappSession', e.target.value)}
                placeholder="GnetAssistant"
              />
              <p className="text-xs text-muted-foreground">Harus sama persis dengan Session ID di wa-express, termasuk huruf besar-kecil. Contoh: <span className="font-mono">GnetAssistant</span>.</p>
            </div>
            <div className="space-y-2">
              <Label>API Key wa-express (opsional)</Label>
              <Input
                type="password"
                value={form.whatsappApiKey}
                onChange={(e) => set('whatsappApiKey', e.target.value)}
                placeholder="Kosongkan jika tanpa API key"
              />
            </div>

            <div className="md:col-span-2 p-4 rounded-lg border bg-muted/30 space-y-3">
              <div>
                <p className="text-sm font-medium">Uji Kirim WhatsApp</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Simpan pengaturan dulu, lalu masukkan nomor tujuan (contoh: 08123456789). Session wa-express harus sudah berstatus connected.
                </p>
              </div>
              <div className="flex gap-2">
                <Input
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className="flex-1"
                />
                <Button type="button" variant="outline" onClick={testWa} disabled={waTesting}>
                  {waTesting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
                  Kirim Tes
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* MikroTik */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Server className="w-5 h-5" /> Koneksi MikroTik CHR</CardTitle>
            <CardDescription>Status koneksi ke RouterOS API (host &amp; kredensial diatur lewat .env).</CardDescription>
          </CardHeader>
          <CardContent>
            <div
              className={`flex items-center justify-between p-4 border rounded-lg ${
                ping === 'ok'
                  ? 'bg-green-500/10 border-green-500/20'
                  : ping === 'fail'
                    ? 'bg-red-500/10 border-red-500/20'
                    : 'bg-muted/40'
              }`}
            >
              <div className="flex items-center gap-3">
                {ping === 'ok' ? (
                  <CheckCircle2 className="w-6 h-6 text-green-600" />
                ) : ping === 'fail' ? (
                  <XCircle className="w-6 h-6 text-red-600" />
                ) : null}
                <div>
                  <p className={`font-semibold ${ping === 'fail' ? 'text-red-600 dark:text-red-400' : 'text-foreground'}`}>
                    {ping === 'ok' ? 'Terhubung' : ping === 'fail' ? 'Gagal Terhubung' : 'Belum diuji'}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Menjalankan tes koneksi User Manager API.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={testConnection}
                disabled={ping === 'checking'}
              >
                {ping === 'checking' ? 'Menguji...' : 'Test Koneksi'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Payment Gateway — read-only info */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">Payment Gateway (GoPay)</CardTitle>
            <CardDescription>URL dan API Key gateway QRIS dikonfigurasi lewat file .env server.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="outline">GOPAY_GATEWAY_URL</Badge>
              <Badge variant="outline">GOPAY_GATEWAY_API_KEY</Badge>
              <span>— aman di server, tidak diekspos ke browser.</span>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              setAiTesting(true);
              try {
                const res = await api.post('/admin/ai/test');
                toast.success(`AI merespons: ${res.data.data.answer}`);
              } catch (err: any) {
                toast.error(err?.response?.data?.message || 'Gagal menguji AI');
              } finally {
                setAiTesting(false);
              }
            }}
            disabled={aiTesting}
          >
            {aiTesting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
            Uji AI
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              setAiSummary(true);
              try {
                const res = await api.post('/admin/ai/summary');
                setSummaryText(res.data.data.summary);
                toast.success(`Ringkasan dibuat${res.data.data.waSent ? ' & terkirim ke WA admin' : ' (WA nonaktif)'}`);
              } catch (err: any) {
                toast.error(err?.response?.data?.message || 'Gagal membuat ringkasan');
              } finally {
                setAiSummary(false);
              }
            }}
            disabled={aiSummary}
          >
            {aiSummary ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ReceiptText className="w-4 h-4 mr-2" />}
            Buat Ringkasan Harian
          </Button>
          <Button onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Menyimpan...</>
            ) : (
              <><Save className="w-4 h-4 mr-2" /> Simpan Perubahan</>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}
