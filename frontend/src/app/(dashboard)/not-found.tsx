'use client';

import Link from 'next/link';
import { useAuthStore } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { FileQuestion } from 'lucide-react';

export default function DashboardNotFound() {
  const { user } = useAuthStore();
  
  const basePath = user?.role === 'ADMIN' ? '/admin' : user?.role === 'RESELLER' ? '/reseller' : '/customer';

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
      <div className="w-20 h-20 bg-muted rounded-full flex items-center justify-center mb-6">
        <FileQuestion className="w-10 h-10 text-muted-foreground" />
      </div>
      <h1 className="text-3xl font-bold text-foreground mb-2">Halaman Belum Tersedia</h1>
      <p className="text-muted-foreground mb-8 max-w-md">
        Fitur ini sedang dalam tahap pengembangan atau URL yang Anda tuju tidak ditemukan.
      </p>
      <Link href={basePath}>
        <Button size="lg">Kembali ke Dashboard</Button>
      </Link>
    </div>
  );
}