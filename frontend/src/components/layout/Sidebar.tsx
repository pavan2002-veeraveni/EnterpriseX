'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppSelector } from '@/hooks/redux';
import {
  LayoutDashboard,
  DollarSign,
  ShoppingCart,
  Boxes,
  TrendingUp,
  Building2,
  FileText,
  CreditCard,
  CheckSquare,
  BarChart3,
  Users,
  Settings,
} from 'lucide-react';

const menuItems = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  { label: 'Finance & GL', icon: DollarSign, href: '/finance' },
  { label: 'Procurement', icon: ShoppingCart, href: '/procurement' },
  { label: 'Inventory', icon: Boxes, href: '/inventory' },
  { label: 'Sales & Orders', icon: TrendingUp, href: '/sales' },
  { label: 'Vendors', icon: Building2, href: '/vendors' },
  { label: 'Invoices', icon: FileText, href: '/invoices' },
  { label: 'Approvals', icon: CheckSquare, href: '/approvals' },
  { label: 'Reports', icon: BarChart3, href: '/reports' },
  { label: 'Admin & Users', icon: Users, href: '/admin' },
];

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarOpen } = useAppSelector((s) => s.ui);

  if (!sidebarOpen) return null;

  return (
    <aside className="w-64 bg-slate-900 text-white flex flex-col border-r border-slate-800">
      <div className="h-16 flex items-center px-6 gap-3 border-b border-slate-800">
        <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white">
          EX
        </div>
        <div>
          <h1 className="font-bold text-base tracking-wide leading-none">EnterpriseX</h1>
          <span className="text-xs text-slate-400">Enterprise ERP</span>
        </div>
      </div>

      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
        <div>EnterpriseX v1.0.0</div>
        <div>Connected: Production DB</div>
      </div>
    </aside>
  );
}
