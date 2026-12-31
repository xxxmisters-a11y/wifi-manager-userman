'use client';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { PppoeSubscriptionList } from '@/components/pppoe/PppoeSubscriptionList';

export default function CustomerPppoe() {
  useProtectedRoute(['CUSTOMER']);
  return (
    <>
      <Header title="Langganan PPPoE" description="Kelola dan perpanjang langganan internet Anda" />
      <div className="p-6"><PppoeSubscriptionList /></div>
    </>
  );
}