'use client';

import { useEffect } from 'react';

/** Daftarkan service worker PWA sekali saat aplikasi dimuat */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') return; // hindari ganggu hot-reload di dev

    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // PWA opsional — kegagalan registrasi tidak mengganggu aplikasi
      });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
