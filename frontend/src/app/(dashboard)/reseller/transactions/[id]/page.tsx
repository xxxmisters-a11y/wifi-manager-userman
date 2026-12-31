'use client';
import { use } from 'react';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { TransactionDetail } from '@/components/transaction/TransactionDetail';

export default function ResellerTransactionDetail({ params }: { params: Promise<{ id: string }> }) {
  useProtectedRoute(['RESELLER']);
  const resolvedParams = use(params);
  
  return (
    <>
      <Header title="Detail Transaksi" />
      <div className="p-6">
        <TransactionDetail id={resolvedParams.id} />
      </div>
    </>
  );
}