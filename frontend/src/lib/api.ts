import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3050/api/v1';

// Origin API (tanpa /api/v1) — untuk aset publik mis. logo bisnis
export const API_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, '');

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true, // untuk refresh token cookie
  headers: { 'Content-Type': 'application/json' },
});

// === Token Management (in-memory, bukan localStorage) ===
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

// === Request Interceptor ===
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// === Response Interceptor (auto-refresh) ===
let refreshing: Promise<string> | null = null;

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Jika 401 dan bukan request ke /auth/*, coba refresh
    if (
      error.response?.status === 401 &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retry = true;

      if (!refreshing) {
        refreshing = api
          .post('/auth/refresh')
          .then((res) => {
            const newToken = res.data.data.accessToken;
            setAccessToken(newToken);
            return newToken;
          })
          .finally(() => {
            refreshing = null;
          });
      }

      try {
        const newToken = await refreshing;
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch (err) {
        setAccessToken(null);
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
        return Promise.reject(err);
      }
    }

    return Promise.reject(error);
  }
);
