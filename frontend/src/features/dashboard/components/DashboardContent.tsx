'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  DollarSign,
  ShoppingCart,
  Boxes,
  TrendingUp,
  FileCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from 'recharts';

const mockTrendData = [
  { month: 'Jan', revenue: 45000, purchases: 32000 },
  { month: 'Feb', revenue: 52000, purchases: 38000 },
  { month: 'Mar', revenue: 61000, purchases: 41000 },
  { month: 'Apr', revenue: 58000, purchases: 35000 },
  { month: 'May', revenue: 72000, purchases: 46000 },
  { month: 'Jun', revenue: 84000, purchases: 52000 },
];

export function DashboardContent() {
  const { data: dashboardData, isLoading } = useQuery({
    queryKey: ['dashboard-kpi'],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard');
      return res.data.data;
    },
  });

  const kpi = dashboardData?.kpi || {
    totalRevenue: 372000,
    totalPurchases: 244000,
    inventoryValuation: 185000,
    accountsPayable: 42000,
    accountsReceivable: 68000,
    pendingApprovals: 4,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Executive Dashboard
        </h1>
        <p className="text-sm text-slate-500">
          Real-time enterprise overview across Finance, Procurement, Inventory & Sales.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Revenue</span>
            <span className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><DollarSign className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ${kpi.totalRevenue.toLocaleString()}
          </div>
          <div className="text-xs text-emerald-600 mt-1 font-medium">+14.2% from last month</div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Purchases</span>
            <span className="p-2 bg-blue-50 text-blue-600 rounded-lg"><ShoppingCart className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ${kpi.totalPurchases.toLocaleString()}
          </div>
          <div className="text-xs text-blue-600 mt-1 font-medium">82 POs fulfilled</div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Inventory Value</span>
            <span className="p-2 bg-amber-50 text-amber-600 rounded-lg"><Boxes className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ${kpi.inventoryValuation.toLocaleString()}
          </div>
          <div className="text-xs text-amber-600 mt-1 font-medium">Across 2 Warehouses</div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pending Approvals</span>
            <span className="p-2 bg-purple-50 text-purple-600 rounded-lg"><FileCheck className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            {kpi.pendingApprovals}
          </div>
          <div className="text-xs text-purple-600 mt-1 font-medium">Requires immediate action</div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700">
          <h2 className="font-bold text-base text-slate-900 dark:text-white mb-4">
            Revenue vs. Purchases Trend
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mockTrendData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="revenue" fill="#3b82f6" name="Revenue ($)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="purchases" fill="#94a3b8" name="Purchases ($)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700">
          <h2 className="font-bold text-base text-slate-900 dark:text-white mb-4">
            Cash Flow & Working Capital
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={mockTrendData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} name="Net Cash Flow" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
