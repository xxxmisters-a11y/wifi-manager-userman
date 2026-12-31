import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { VoucherCatalogItem } from '@/types';

export function useVoucherCatalog() {
  return useQuery({
    queryKey: ['voucher-catalog'],
    queryFn: async () => {
      const res = await api.get('/vouchers/catalog');
      return res.data.data as VoucherCatalogItem[];
    },
  });
}