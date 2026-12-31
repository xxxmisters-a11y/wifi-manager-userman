'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { InvoiceList } from '@/components/invoice/InvoiceList';

export default function Page() {
  useProtectedRoute(['RESELLER']);
  return (
    <>
      <Header title="Tagihan PPPoE" description="Tagihan bulanan langganan Anda" />
      <div className="p-6 max-w-6xl mx-auto">
        <InvoiceList />
      </div>
    </>
  );
}
