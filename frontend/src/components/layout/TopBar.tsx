'use client';

import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { toggleSidebar } from '@/store/ui.slice';
import { clearCredentials } from '@/features/auth/auth.slice';
import { Menu, Bell, User, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function TopBar() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const { user } = useAppSelector((s) => s.auth);

  const handleLogout = () => {
    dispatch(clearCredentials());
    router.push('/login');
  };

  return (
    <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6">
      <div className="flex items-center gap-4">
        <button
          onClick={() => dispatch(toggleSidebar())}
          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="font-semibold text-slate-800 dark:text-white">
          Enterprise Resource Planning
        </div>
      </div>

      <div className="flex items-center gap-4">
        <button className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 relative">
          <Bell className="w-5 h-5" />
          <span className="absolute top-1 right-1 w-2 h-2 bg-blue-600 rounded-full" />
        </button>

        <div className="flex items-center gap-3 pl-4 border-l border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200 flex items-center justify-center font-semibold text-sm">
            {user?.firstName ? user.firstName[0] : 'U'}
          </div>
          <div className="text-left text-xs hidden md:block">
            <div className="font-medium text-slate-900 dark:text-white">
              {user?.firstName ? `${user.firstName} ${user.lastName}` : 'Admin User'}
            </div>
            <div className="text-slate-500">{user?.roles?.[0] || 'Administrator'}</div>
          </div>
          <button
            onClick={handleLogout}
            title="Logout"
            className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
