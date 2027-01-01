import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { PppoeProfile, PppoeSubscription, User } from '@/types';

export function usePppoeProfiles() {
  return useQuery({
    queryKey: ['pppoe-profiles'],
    queryFn: async () => {
      const res = await api.get('/pppoe/profiles?all=true');
      return res.data.data as PppoeProfile[];
    },
  });
}

export function usePppoeSubscriptions(status?: string) {
  return useQuery({
    queryKey: ['pppoe-subscriptions', status],
    queryFn: async () => {
      const url = status ? `/pppoe/subscriptions/all?status=${status}` : '/pppoe/subscriptions/all';
      const res = await api.get(url);
      return res.data.data as PppoeSubscription[];
    },
  });
}

export function useCreatePppoe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      userId: string;
      profileId: string;
      username: string;
      password: string;
      paymentMethod: 'QRIS' | 'CASH';
      note?: string;
    }) => {
      const res = await api.post('/pppoe/subscriptions', data);
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pppoe-subscriptions'] });
    },
  });
}

/** Aksi admin pada langganan: hentikan (dengan alasan), hapus permanen, aktifkan ulang */
export function usePppoeSubscriptionActions() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['pppoe-subscriptions'] });
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
  };
  return {
    terminate: useMutation({
      mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
        (await api.post(`/pppoe/subscriptions/${id}/terminate`, { reason })).data.data,
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => (await api.delete(`/pppoe/subscriptions/${id}`)).data.data,
      onSuccess: invalidate,
    }),
    reactivate: useMutation({
      mutationFn: async (id: string) => (await api.post(`/pppoe/subscriptions/${id}/reactivate`)).data.data,
      onSuccess: invalidate,
    }),
  };
}

// Hook untuk mencari user (Customer) menggunakan endpoint admin users
export function useCustomers(search: string) {
  return useQuery({
    queryKey: ['admin-users', search],
    queryFn: async () => {
      // Asumsi endpoint /admin/users sudah ada (atau gunakan endpoint lain yang tersedia)
      const res = await api.get(`/admin/users?role=CUSTOMER&search=${search}`);
      return res.data.data as User[];
    },
    enabled: search.length > 2,
  });
}