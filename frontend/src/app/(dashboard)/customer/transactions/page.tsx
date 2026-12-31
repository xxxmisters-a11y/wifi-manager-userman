'use client';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { TransactionList } from '@/components/transaction/TransactionList';

export default function CustomerTransactions() {
  useProtectedRoute(['CUSTOMER', 'RESELLER']);
  return (
    <>
      <Header title="Riwayat Transaksi" description="Daftar semua transaksi Anda" />
      <div className="p-6">
        <TransactionList />
      </div>
    </>
  );
}