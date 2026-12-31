'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Loader2 } from 'lucide-react';

export function DashboardGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useProtectedRoute();

  // Tampilkan loading saat memverifikasi sesi
  if (!isAuthenticated || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return <>{children}</>;
}