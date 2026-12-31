'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AuthInput } from '@/components/auth/AuthInput';
import { useAppName } from '@/hooks/useAppName';
import { Loader2, ShieldCheck, AlertCircle, ArrowLeft, Smartphone } from 'lucide-react';
import axios from 'axios';
import { api } from '@/lib/api';
import { User as UserType } from '@/types';

interface Props {
  pendingToken: string;
  phoneMasked: string;
  onBack: () => void;
}

/** Langkah 2 dari login admin: masukkan kode OTP dari WhatsApp */
export function OtpStep({ pendingToken, phoneMasked, onBack }: Props) {
  const router = useRouter();
  const appName = useAppName();
  const setSession = useAuthStore((s) => s.setSession);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/verify-otp', { otp, pendingToken });
      const { accessToken, user } = res.data.data as { accessToken: string; user: UserType };
      setSession(accessToken, user);
      if (user.role === 'ADMIN') router.push('/admin');
      else if (user.role === 'RESELLER') router.push('/reseller');
      else router.push('/customer');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || 'Verifikasi gagal');
      } else {
        setError('Terjadi kesalahan');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="shadow-2xl shadow-blue-900/10 border bg-card/95 backdrop-blur">
      <CardHeader className="space-y-2 pb-2">
        <div className="flex items-center gap-3">
          <span className="w-1.5 h-9 rounded-full bg-gradient-to-b from-blue-600 to-indigo-600" />
          <div>
            <CardTitle className="text-2xl">Verifikasi Dua Langkah</CardTitle>
            <CardDescription>Keamanan ekstra untuk akun {appName}</CardDescription>
          </div>
        </div>
      </CardHeader>

      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-5 pt-4">
          {error && (
            <div className="flex items-start gap-2.5 bg-destructive/10 text-destructive text-sm p-3 rounded-lg border border-destructive/20">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-start gap-3 bg-blue-500/10 border border-blue-500/20 text-sm p-3 rounded-lg text-foreground">
            <Smartphone className="w-4 h-4 mt-0.5 shrink-0 text-blue-600" />
            <span>
              Kode verifikasi 6 digit telah dikirim via WhatsApp ke{' '}
              <b className="font-mono">{phoneMasked}</b>. Berlaku 5 menit.
            </span>
          </div>

          <div className="space-y-2">
            <Label htmlFor="otp">Kode Verifikasi</Label>
            <AuthInput
              id="otp"
              icon={ShieldCheck}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="______"
              className="font-mono text-lg tracking-[0.5em] text-center"
              required
              autoComplete="one-time-code"
              inputMode="numeric"
            />
          </div>

          <Button
            type="submit"
            className="w-full h-11 bg-gradient-to-r from-blue-600 to-indigo-600 hover:opacity-90 shadow-lg shadow-blue-600/25"
            disabled={loading || otp.length !== 6}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Memverifikasi...
              </>
            ) : (
              <>
                <ShieldCheck className="mr-2 h-4 w-4" /> Verifikasi &amp; Masuk
              </>
            )}
          </Button>

          <button
            type="button"
            onClick={onBack}
            className="text-sm text-muted-foreground hover:text-foreground mx-auto flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke halaman login
          </button>
        </CardContent>
      </form>
    </Card>
  );
}
