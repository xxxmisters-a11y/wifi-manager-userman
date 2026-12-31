'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { ProfileContent } from '@/components/shared/ProfileContent';

export default function Page() {
  useProtectedRoute(['RESELLER']);
  return (
    <>
      <Header title="Profil Saya" description="Kelola data akun dan password Anda" />
      <ProfileContent />
    </>
  );
}
