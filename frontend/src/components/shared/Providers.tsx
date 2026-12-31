'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState, useEffect } from 'react';
import { useAuthStore } from '@/store/auth';
import { api, setAccessToken } from '@/lib/api';
import { Loader2 } from 'lucide-react';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  const { fetchMe, isHydrated } = useAuthStore();
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  useEffect(() => {
    // 1. Tunggu sampai Zustand selesai membaca localStorage
    if (!isHydrated) return;

    let mounted = true;
    const bootstrap = async () => {
      try {
        // 2. Coba minta access token baru menggunakan cookie (jika ada)
        const res = await api.post('/auth/refresh');
        if (!mounted) return;
        setAccessToken(res.data.data.accessToken);
        await fetchMe();
      } catch (err) {
        // Gagal refresh berarti user belum login sama sekali
        if (mounted) {
          setAccessToken(null);
          useAuthStore.setState({ user: null, isAuthenticated: false });
        }
      } finally {
        if (mounted) setIsBootstrapping(false);
      }
    };

    bootstrap();

    return () => { mounted = false; };
  }, [isHydrated, fetchMe]);

  // 3. Tahan render sampai semuanya siap (mencegah flicker & logout paksa)
  if (!isHydrated || isBootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-10 h-10 animate-spin text-blue-600" />
          <p className="text-muted-foreground font-medium animate-pulse">Memuat sesi...</p>
        </div>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}