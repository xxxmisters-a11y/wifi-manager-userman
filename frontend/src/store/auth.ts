import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User, Role } from '@/types';
import { api, setAccessToken } from '@/lib/api';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isHydrated: boolean;
  setHydrated: (state: boolean) => void;
  login: (identifier: string, password: string) => Promise<{ requiresOtp: true; pendingToken: string; phoneMasked: string } | null>;
  setSession: (accessToken: string, user: User) => void;
  register: (data: { username: string; email: string; password: string; fullName?: string; phone?: string }) => Promise<void>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  hasRole: (roles: Role[]) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      isHydrated: false,

      setHydrated: (state) => set({ isHydrated: state }),

      login: async (identifier, password) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/login', { identifier, password });
          const d = res.data.data;
          // 2FA admin: OTP dikirim — JANGAN buat sesi, minta kode verifikasi dulu
          if (d?.requiresOtp) return d as { requiresOtp: true; pendingToken: string; phoneMasked: string };
          setAccessToken(d.accessToken);
          set({ user: d.user, isAuthenticated: true });
          return null;
        } finally {
          set({ isLoading: false });
        }
      },

      /** Sesi langsung (dipakai alur 2FA setelah OTP terverifikasi) */
      setSession: (accessToken, user) => {
        setAccessToken(accessToken);
        set({ user, isAuthenticated: true });
      },

      register: async (data) => {
        set({ isLoading: true });
        try {
          await api.post('/auth/register', data);
        } finally {
          set({ isLoading: false });
        }
      },

      logout: async () => {
        try {
          await api.post('/auth/logout');
        } catch {
          // ignore
        }
        setAccessToken(null);
        set({ user: null, isAuthenticated: false });
      },

      fetchMe: async () => {
        try {
          const res = await api.get('/auth/me');
          set({ user: res.data.data, isAuthenticated: true });
        } catch {
          set({ user: null, isAuthenticated: false });
        }
      },

      hasRole: (roles) => {
        const user = get().user;
        return !!user && roles.includes(user.role);
      },
    }),
    {
      name: 'wifi-auth',
      partialize: (state) => ({ user: state.user, isAuthenticated: state.isAuthenticated }),
      // Ini akan memicu isHydrated = true setelah localStorage selesai dibaca
      onRehydrateStorage: () => (state) => {
        if (state) state.setHydrated(true);
      },
    }
  )
);