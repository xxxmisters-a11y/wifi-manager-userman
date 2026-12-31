'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, API_ORIGIN } from '@/lib/api';

/**
 * Nama bisnis dari pengaturan admin (Settings → Profil Bisnis).
 * Endpoint publik sehingga bisa dipakai juga di halaman login.
 */
export function useAppName() {
  const { data } = useQuery({
    queryKey: ['app-name'],
    queryFn: async () => {
      const res = await api.get('/settings/about');
      return res.data.data as { appName?: string; logoUrl?: string } | undefined;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const appName = data?.appName || 'WiFi Manager';

  // Ikutkan nama bisnis ke judul tab browser
  useEffect(() => {
    document.title = `${appName} — WiFi Manager`;
  }, [appName]);

  return appName;
}

/** URL logo bisnis dari pengaturan admin; null = pakai ikon default */
export function useAppLogo(): string | null {
  const { data } = useQuery({
    queryKey: ['app-name'],
    queryFn: async () => {
      const res = await api.get('/settings/about');
      return res.data.data as { logoUrl?: string } | undefined;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  if (!data?.logoUrl) return null;
  return data.logoUrl.startsWith('http') ? data.logoUrl : `${API_ORIGIN}${data.logoUrl}`;
}

/** Apakah fitur live chat aktif (dari pengaturan admin) */
export function useChatEnabled(): boolean {
  const { data } = useQuery({
    queryKey: ['app-name'],
    queryFn: async () => {
      const res = await api.get('/settings/about');
      return res.data.data as { chatEnabled?: boolean } | undefined;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  return data?.chatEnabled !== false; // default aktif
}

/** URL background kartu voucher dari pengaturan admin; null = pakai warna pastel */
export function useVoucherBgUrl(): string | null {
  const { data } = useQuery({
    queryKey: ['app-name'],
    queryFn: async () => {
      const res = await api.get('/settings/about');
      return res.data.data as { voucherBgUrl?: string } | undefined;
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  if (!data?.voucherBgUrl) return null;
  return data.voucherBgUrl.startsWith('http')
    ? data.voucherBgUrl
    : `${API_ORIGIN}${data.voucherBgUrl}`;
}
