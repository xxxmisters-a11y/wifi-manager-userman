'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { AboutContent } from '@/components/shared/AboutContent';

export default function Page() {
  useProtectedRoute(['CUSTOMER']);
  return (
    <>
      <Header title="Tentang Aplikasi" description="Tentang aplikasi dan informasi layanan" />
      <AboutContent />
    </>
  );
}
