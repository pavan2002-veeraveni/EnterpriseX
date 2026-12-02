import axios, { InternalAxiosRequestConfig } from 'axios';
import { store } from '@/store';
import { setCredentials, clearCredentials } from '@/features/auth/auth.slice';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, '')
    : 'http://localhost:4000';

export const api = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('refreshToken') : null;
      if (!refreshToken) throw new Error('No refresh token available');
      const res = await axios.post(`${API_BASE_URL}/api/v1/auth/refresh`, { refreshToken });
      const { tokens, user } = res.data.data;
      if (typeof window !== 'undefined') {
        localStorage.setItem('refreshToken', tokens.refreshToken);
      }
      store.dispatch(setCredentials({ user, accessToken: tokens.accessToken }));
      return tokens.accessToken as string;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

api.interceptors.request.use((config) => {
  const token = store.getState().auth.accessToken;
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config as InternalAxiosRequestConfig & { _retry?: boolean };
    if (
      err.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      try {
        const newToken = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch {
        if (typeof window !== 'undefined') localStorage.removeItem('refreshToken');
        store.dispatch(clearCredentials());
      }
    }
    return Promise.reject(err);
  }
);
