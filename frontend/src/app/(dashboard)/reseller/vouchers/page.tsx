'use client';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { VoucherCatalog } from '@/components/voucher/VoucherCatalog';

export default function ResellerVouchers() {
  useProtectedRoute(['RESELLER']);
  return (
    <>
      <Header title="Beli Voucher (Reseller)" description="Harga khusus reseller" />
      <div className="p-6">
        <VoucherCatalog />
      </div>
    </>
  );
}