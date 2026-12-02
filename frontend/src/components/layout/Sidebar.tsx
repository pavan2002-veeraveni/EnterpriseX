'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppSelector } from '@/hooks/redux';
import {
  LayoutDashboard,
  DollarSign,
  ShoppingCart,
  ClipboardList,
  PackageCheck,
  Boxes,
  History,
  TrendingUp,
  UserCheck,
  Building2,
  FileText,
  CheckSquare,
  BarChart3,
  Users,
  Network,
} from 'lucide-react';

const menuItems = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard', permission: 'reports:read' },
  { label: 'Finance & GL', icon: DollarSign, href: '/finance', permission: 'accounts:read' },
  { label: 'Requisitions', icon: ClipboardList, href: '/procurement/requisitions', permission: 'purchase_requisitions:read' },
  { label: 'Purchase Orders', icon: ShoppingCart, href: '/procurement', permission: 'purchase_orders:read' },
  { label: 'Goods Receipts', icon: PackageCheck, href: '/procurement/goods-receipts', permission: 'goods_receipts:read' },
  { label: 'Inventory Stock', icon: Boxes, href: '/inventory', permission: 'inventory:read' },
  { label: 'Stock Ledger', icon: History, href: '/inventory/ledger', permission: 'inventory:read' },
  { label: 'Sales Orders', icon: TrendingUp, href: '/sales', permission: 'sales_orders:read' },
  { label: 'Customers', icon: UserCheck, href: '/sales/customers', permission: 'customers:read' },
  { label: 'Vendors', icon: Building2, href: '/vendors', permission: 'vendors:read' },
  { label: 'Invoices & Payments', icon: FileText, href: '/invoices', permission: 'invoices:read' },
  { label: 'Approvals', icon: CheckSquare, href: '/approvals', permission: 'approvals:read' },
  { label: 'Reports', icon: BarChart3, href: '/reports', permission: 'reports:read' },
  { label: 'Organization', icon: Network, href: '/admin/organization', permission: 'organizations:read' },
  { label: 'Users & Audit', icon: Users, href: '/admin', permission: 'users:read' },
];

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarOpen } = useAppSelector((s) => s.ui);
  const { user } = useAppSelector((s) => s.auth);

  if (!sidebarOpen) return null;

  const isAdmin = user?.roles?.includes('ERP_ADMIN');
  const perms = new Set(user?.permissions || []);
  const visibleItems = menuItems.filter((item) => isAdmin || perms.has(item.permission));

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
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || (item.href !== '/dashboard' && item.href !== '/procurement' && item.href !== '/inventory' && item.href !== '/sales' && item.href !== '/admin' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
        <div>EnterpriseX v1.0.0</div>
        <div className="truncate">{user?.email || 'Authenticated'}</div>
      </div>
    </aside>
  );
}
