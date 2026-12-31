'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Sidebar } from '@/components/layout/Sidebar';
import { BottomNav } from '@/components/layout/BottomNav';
import { Loader2 } from 'lucide-react';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useProtectedRoute();

  if (!isAuthenticated) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-b from-background via-background to-muted/40">
      <Sidebar />
      {/* pb-16 untuk memberi ruang agar konten tidak tertutup BottomNav di mobile */}
      <main className="flex-1 min-w-0 pb-16 md:pb-0">{children}</main>
      <BottomNav />
    </div>
  );
}