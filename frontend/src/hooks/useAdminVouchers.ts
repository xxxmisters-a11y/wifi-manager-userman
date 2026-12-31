import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { VoucherProfile } from '@/types';

export function useAdminVoucherProfiles() {
  return useQuery({
    queryKey: ['admin-voucher-profiles'],
    queryFn: async () => {
      const res = await api.get('/vouchers/profiles?all=true');
      return res.data.data as VoucherProfile[];
    },
  });
}

export function useAdminBatches() {
  return useQuery({
    queryKey: ['admin-voucher-batches'],
    queryFn: async () => {
      const res = await api.get('/vouchers/batches');
      return res.data.data as any[];
    },
  });
}

export function useGenerateBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { profileId: string; quantity: number; batchLabel?: string; isOffline?: boolean }) => {
      const res = await api.post('/vouchers/batches', data);
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-voucher-batches'] });
      queryClient.invalidateQueries({ queryKey: ['voucher-catalog'] });
    },
  });
}