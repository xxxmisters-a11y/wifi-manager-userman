'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { CashConfirmationList } from '@/components/admin/CashConfirmationList';

export default function AdminCash() {
  useProtectedRoute(['ADMIN']);
  return (
    <>
      <Header title="Konfirmasi Pembayaran Tunai" description="Verifikasi bukti setor dari reseller/customer" />
      <div className="p-6">
        <CashConfirmationList />
      </div>
    </>
  );
}