'use client';

import { useState } from 'react';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Plus, FileSpreadsheet } from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { PppoeAdminList } from '@/components/admin/PppoeAdminList';
import { CreatePppoeDialog } from '@/components/admin/CreatePppoeDialog';
import { PppoeProfileManager } from '@/components/admin/PppoeProfileManager';
import { InvoiceList } from '@/components/invoice/InvoiceList';

export default function AdminPppoe() {
  useProtectedRoute(['ADMIN']);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  return (
    <>
      <Header title="Kelola PPPoE" description="Kelola paket dan langganan PPPoE customer" />
      <div className="p-6 space-y-10">
        <InvoiceList adminMode />
        <PppoeProfileManager />

        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-foreground">Daftar Langganan</h2>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    const res = await api.get('/pppoe/subscriptions/export', { responseType: 'blob' });
                    const url = URL.createObjectURL(res.data as Blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `langganan-pppoe-${new Date().toISOString().slice(0, 10)}.xlsx`;
                    a.click();
                    URL.revokeObjectURL(url);
                    toast.success('Daftar langganan diunduh (.xlsx)');
                  } catch {
                    toast.error('Gagal mengunduh daftar langganan');
                  }
                }}
              >
                <FileSpreadsheet className="w-4 h-4 mr-2" /> Export Excel
              </Button>
              <Button onClick={() => setIsCreateOpen(true)} className="bg-blue-600">
                <Plus className="w-4 h-4 mr-2" /> Buat Langganan Baru
              </Button>
            </div>
          </div>

          <PppoeAdminList />

          {isCreateOpen && (
            <CreatePppoeDialog
              isOpen={isCreateOpen}
              onClose={() => setIsCreateOpen(false)}
            />
          )}
        </div>
      </div>
    </>
  );
}
