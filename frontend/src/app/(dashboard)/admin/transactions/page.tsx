'use client';

import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { TransactionListAdmin } from '@/components/admin/TransactionListAdmin';

export default function AdminTransactions() {
  useProtectedRoute(['ADMIN']);
  return (
    <>
      <Header title="Riwayat Transaksi" description="Semua transaksi dari seluruh pengguna" />
      <div className="p-6">
        <TransactionListAdmin />
      </div>
    </>
  );
}