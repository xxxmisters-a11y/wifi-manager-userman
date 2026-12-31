'use client';

import { useState } from 'react';
import { useVoucherCatalog } from '@/hooks/useVouchers';
import { useAuthStore } from '@/store/auth';
import { formatRupiah } from '@/lib/utils';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Clock, Wifi, AlertCircle } from 'lucide-react';
import { CheckoutDialog } from './CheckoutDialog';
import { VoucherCatalogItem } from '@/types';

export function VoucherCatalog() {
  const { user } = useAuthStore();
  const { data: vouchers, isLoading, isError } = useVoucherCatalog();
  const [selectedVoucher, setSelectedVoucher] = useState<VoucherCatalogItem | null>(null);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(6)].map((_, i) => (
          <Card key={i} className="h-48">
            <CardContent className="p-6 space-y-4">
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-8 w-1/3 mt-8" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6 bg-destructive/10 text-destructive rounded-lg flex items-center gap-3">
        <AlertCircle className="w-5 h-5" />
        Gagal memuat katalog voucher. Silakan coba lagi.
      </div>
    );
  }

  if (!vouchers || vouchers.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        Belum ada voucher yang tersedia saat ini.
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {vouchers.map((voucher) => {
          const isSoldOut = voucher.stock === 0;
          // Harga sudah disesuaikan oleh backend berdasarkan role user
          const displayPrice = voucher.price;

          return (
            <Card key={voucher.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-lg text-foreground">{voucher.name}</h3>
                    <p className="text-sm text-muted-foreground">Profil: {voucher.umProfileName}</p>
                  </div>
                  {isSoldOut ? (
                    <span className="bg-red-500/15 text-red-600 dark:text-red-400 text-xs px-2 py-1 rounded font-medium">Habis</span>
                  ) : (
                    <span className="bg-green-500/15 text-green-700 dark:text-green-400 text-xs px-2 py-1 rounded font-medium">
                      Stok: {voucher.stock}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex-1 space-y-3">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <span>Masa Aktif: {voucher.validity}</span>
                </div>
                {voucher.timeLimit && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Wifi className="w-4 h-4 text-muted-foreground" />
                    <span>Batas Waktu: {voucher.timeLimit}</span>
                  </div>
                )}
                {voucher.dataLimit && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Wifi className="w-4 h-4 text-muted-foreground" />
                    <span>Kuota: {voucher.dataLimit}</span>
                  </div>
                )}
              </CardContent>
              <CardFooter className="pt-3 border-t flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Harga</p>
                  <p className="text-xl font-bold text-blue-600">{formatRupiah(displayPrice)}</p>
                </div>
                <Button 
                  disabled={isSoldOut}
                  onClick={() => setSelectedVoucher(voucher)}
                  className={isSoldOut ? 'bg-gray-300' : 'bg-blue-600 hover:bg-blue-700'}
                >
                  Beli
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {selectedVoucher && (
        <CheckoutDialog
          voucher={selectedVoucher}
          isOpen={!!selectedVoucher}
          onClose={() => setSelectedVoucher(null)}
        />
      )}
    </>
  );
}