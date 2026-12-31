'use client';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { NotificationList } from '@/components/shared/NotificationList';

export default function ResellerNotifications() {
  useProtectedRoute(['RESELLER']);
  return (
    <>
      <Header title="Notifikasi" description="Pemberitahuan sistem dan transaksi" />
      <div className="p-6"><NotificationList /></div>
    </>
  );
}