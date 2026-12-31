'use client';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { VoucherCatalog } from '@/components/voucher/VoucherCatalog';

export default function CustomerVouchers() {
  useProtectedRoute(['CUSTOMER', 'RESELLER']); // Reseller juga boleh akses
  return (
    <>
      <Header title="Beli Voucher" description="Pilih paket voucher yang sesuai dengan kebutuhan Anda" />
      <div className="p-6">
        <VoucherCatalog />
      </div>
    </>
  );
}