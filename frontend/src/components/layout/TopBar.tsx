'use client';

import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { toggleSidebar, toggleTheme } from '@/store/ui.slice';
import { clearCredentials } from '@/features/auth/auth.slice';
import { api } from '@/lib/api';
import { Menu, LogOut, Moon, Sun } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function TopBar() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { user } = useAppSelector((s) => s.auth);
  const { theme } = useAppSelector((s) => s.ui);

  const handleToggleTheme = () => {
    dispatch(toggleTheme());
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark');
    }
  };

  const handleLogout = async () => {
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // ignore errors during logout cleanup
    } finally {
      localStorage.removeItem('refreshToken');
      dispatch(clearCredentials());
      router.push('/login');
    }
  };

  return (
    <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6">
      <div className="flex items-center gap-4">
        <button
          type="button"
          aria-label="Toggle sidebar"
          onClick={() => dispatch(toggleSidebar())}
          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="font-semibold text-slate-800 dark:text-white">
          Enterprise Resource Planning
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Toggle theme"
          onClick={handleToggleTheme}
          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="flex items-center gap-3 pl-4 border-l border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-semibold text-sm">
            {user?.firstName ? user.firstName[0] : 'U'}
          </div>
          <div className="text-left text-xs hidden md:block">
            <div className="font-medium text-slate-900 dark:text-white">
              {user ? `${user.firstName} ${user.lastName}` : 'User'}
            </div>
            <div className="text-slate-500">{user?.roles?.[0] || 'User'}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            aria-label="Logout"
            className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
