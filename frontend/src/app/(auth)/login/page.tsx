'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AuthInput, AuthPasswordInput } from '@/components/auth/AuthInput';
import { OtpStep } from '@/components/auth/OtpStep';
import { useAppName } from '@/hooks/useAppName';
import { User, Loader2, LogIn, AlertCircle, ArrowRight } from 'lucide-react';
import axios from 'axios';

export default function LoginPage() {
  const router = useRouter();
  const appName = useAppName();
  const { login } = useAuthStore();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [otp, setOtp] = useState<{ pendingToken: string; phoneMasked: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(identifier, password);
      // 2FA: OTP terkirim — tampilkan langkah verifikasi
      if (result?.requiresOtp) {
        setOtp({ pendingToken: result.pendingToken, phoneMasked: result.phoneMasked });
        return;
      }
      const user = useAuthStore.getState().user;
      if (user?.role === 'ADMIN') router.push('/admin');
      else if (user?.role === 'RESELLER') router.push('/reseller');
      else router.push('/customer');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || 'Login gagal');
      } else {
        setError('Terjadi kesalahan');
      }
    } finally {
      setLoading(false);
    }
  };

  if (otp) {
    return (
      <OtpStep
        pendingToken={otp.pendingToken}
        phoneMasked={otp.phoneMasked}
        onBack={() => {
          setOtp(null);
          setPassword('');
        }}
      />
    );
  }

  return (
    <Card className="shadow-2xl shadow-blue-900/10 border bg-card/95 backdrop-blur">
      <CardHeader className="space-y-2 pb-2">
        <div className="flex items-center gap-3">
          <span className="w-1.5 h-9 rounded-full bg-gradient-to-b from-blue-600 to-indigo-600" />
          <div>
            <CardTitle className="text-2xl">Masuk ke Akun</CardTitle>
            <CardDescription>Selamat datang kembali di {appName}</CardDescription>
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

          <div className="space-y-2">
            <Label htmlFor="identifier">Username atau Email</Label>
            <AuthInput
              id="identifier"
              icon={User}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Masukkan username atau email"
              required
              autoComplete="username"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <AuthPasswordInput
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              required
              autoComplete="current-password"
            />
          </div>

          <Button
            type="submit"
            className="w-full h-11 bg-gradient-to-r from-blue-600 to-indigo-600 hover:opacity-90 shadow-lg shadow-blue-600/25"
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Memproses...
              </>
            ) : (
              <>
                <LogIn className="mr-2 h-4 w-4" /> Masuk
              </>
            )}
          </Button>

          <p className="text-sm text-muted-foreground text-center">
            Belum punya akun?{' '}
            <Link
              href="/register"
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              Daftar sekarang <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </p>
        </CardContent>
      </form>
    </Card>
  );
}
