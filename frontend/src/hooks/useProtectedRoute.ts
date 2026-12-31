'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth';
import { Role } from '@/types';

export function useProtectedRoute(allowedRoles?: Role[]) {
  const router = useRouter();
  // Zustand menyediakan `hasHydrated` jika kita mengaktifkan opsi onRehydrateStorage
  const { user, isAuthenticated } = useAuthStore();

  useEffect(() => {
    // Tunggu sebentar untuk memastikan Zustand selesai membaca localStorage
    const timer = setTimeout(() => {
      if (!isAuthenticated || !user) {
        router.replace('/login');
        return;
      }

      if (allowedRoles && !allowedRoles.includes(user.role)) {
        if (user.role === 'ADMIN') router.replace('/admin');
        else if (user.role === 'RESELLER') router.replace('/reseller');
        else router.replace('/customer');
      }
    }, 100); // Jeda 100ms untuk mencegah false positive

    return () => clearTimeout(timer);
  }, [isAuthenticated, user, allowedRoles, router]);

  return { user, isAuthenticated };
}