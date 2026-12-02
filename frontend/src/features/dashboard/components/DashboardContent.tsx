'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { DollarSign, ShoppingCart, Boxes, FileCheck, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';

export function DashboardContent() {
  const { data: dashboardData, isLoading, isError, error } = useQuery({
    queryKey: ['dashboard-kpi'],
    queryFn: async () => {
      const res = await api.get('/reports/dashboard');
      return res.data.data;
    },
  });

  const { data: lowStockAlerts } = useQuery({
    queryKey: ['low-stock-alerts'],
    queryFn: async () => {
      const res = await api.get('/inventory/alerts/low-stock');
      return res.data.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6" data-testid="dashboard-loading">
        <div className="h-8 w-64 bg-slate-200 animate-pulse rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-slate-200 animate-pulse rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl text-sm">
        Failed to load dashboard metrics: {(error as Error).message}
      </div>
    );
  }

  const kpi = dashboardData.kpi;
  const trends = dashboardData.trends || [];
  const activities = dashboardData.recentActivities || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Executive Dashboard
        </h1>
        <p className="text-sm text-slate-500">
          Live enterprise metrics from PostgreSQL across Finance, Procurement, Inventory & Sales.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Sales Order Revenue</span>
            <span className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><DollarSign className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ${Number(kpi.totalRevenue).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">{kpi.totalSalesOrders} sales orders</div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Purchases</span>
            <span className="p-2 bg-blue-50 text-blue-600 rounded-lg"><ShoppingCart className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ${Number(kpi.totalPurchases).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">{kpi.totalPurchaseOrders} purchase orders</div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Inventory Valuation</span>
            <span className="p-2 bg-amber-50 text-amber-600 rounded-lg"><Boxes className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            ${Number(kpi.inventoryValuation).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            AP: ${Number(kpi.accountsPayable).toLocaleString()} | AR: ${Number(kpi.accountsReceivable).toLocaleString()}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pending Approvals</span>
            <span className="p-2 bg-purple-50 text-purple-600 rounded-lg"><FileCheck className="w-4 h-4" /></span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-2">
            {kpi.pendingApprovals}
          </div>
          <div className="text-xs text-slate-500 mt-1">{lowStockAlerts?.length || 0} low-stock alerts</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700">
          <h2 className="font-bold text-base text-slate-900 dark:text-white mb-4">Revenue vs. Purchases Trend</h2>
          {trends.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-slate-400">No monthly transaction data yet.</div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="revenue" fill="#3b82f6" name="Sales ($)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="purchases" fill="#94a3b8" name="Purchases ($)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700">
          <h2 className="font-bold text-base text-slate-900 dark:text-white mb-4">Sales Order Trend</h2>
          {trends.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-slate-400">No trend data available.</div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Line type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} name="Sales ($)" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700">
          <h2 className="font-bold text-base mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> Low Stock Alerts
          </h2>
          {(!lowStockAlerts || lowStockAlerts.length === 0) ? (
            <p className="text-sm text-slate-400">All products are above reorder levels.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {lowStockAlerts.map((a: { product: { id: string; sku: string; name: string }; totalOnHand: number; reorderLevel: number }) => (
                <li key={a.product.id} className="flex justify-between border-b pb-1">
                  <span>{a.product.sku} – {a.product.name}</span>
                  <span className="font-mono text-amber-600">{a.totalOnHand} / min {a.reorderLevel}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl border border-slate-200 dark:border-slate-700">
          <h2 className="font-bold text-base mb-3">Recent Audit Activity</h2>
          {activities.length === 0 ? (
            <p className="text-sm text-slate-400">No recent audit events recorded.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {activities.map((act: { id: string; action: string; resource: string; createdAt: string }) => (
                <li key={act.id} className="flex justify-between border-b pb-1">
                  <span className="font-medium">{act.action} on {act.resource}</span>
                  <span className="text-slate-400">{new Date(act.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
