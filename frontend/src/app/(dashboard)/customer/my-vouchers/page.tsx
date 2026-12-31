'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { MyVouchers } from '@/components/voucher/MyVouchers';

export default function Page() {
  useProtectedRoute(['CUSTOMER']);
  return (
    <>
      <Header title="Voucher Saya" description="Detail semua voucher yang Anda miliki" />
      <div className="p-6 max-w-6xl mx-auto">
        <MyVouchers />
      </div>
    </>
  );
}
