'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { ChatContent } from '@/components/chat/ChatContent';

export default function Page() {
  useProtectedRoute(['RESELLER']);
  return (
    <>
      <Header title="Live Chat" description="Pesan langsung dengan admin dan pengguna lain" />
      <ChatContent />
    </>
  );
}
