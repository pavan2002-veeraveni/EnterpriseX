'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { setCredentials, clearCredentials } from '@/features/auth/auth.slice';
import { api } from '@/lib/api';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { isAuthenticated, isLoading } = useAppSelector((s) => s.auth);

  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      if (isAuthenticated) return;
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('refreshToken') : null;
      if (!refreshToken) {
        if (mounted) dispatch(clearCredentials());
        return;
      }
      try {
        const res = await api.post('/auth/refresh', { refreshToken });
        const { tokens, user } = res.data.data;
        localStorage.setItem('refreshToken', tokens.refreshToken);
        if (mounted) dispatch(setCredentials({ user, accessToken: tokens.accessToken }));
      } catch {
        localStorage.removeItem('refreshToken');
        if (mounted) dispatch(clearCredentials());
      }
    }
    restoreSession();
    return () => { mounted = false; };
  }, [dispatch, isAuthenticated]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
