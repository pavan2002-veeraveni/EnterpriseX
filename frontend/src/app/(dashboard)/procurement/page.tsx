'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { ShoppingCart, Plus, Check } from 'lucide-react';

export default function ProcurementPage() {
  const { data: purchaseOrders } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: async () => {
      const res = await api.get('/purchase-orders');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Procurement & Purchase Orders</h1>
          <p className="text-sm text-slate-500">Manage vendor purchase orders, three-way matching, and goods receipts.</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700">
          <Plus className="w-4 h-4" /> Create PO
        </button>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="p-3">PO Number</th>
              <th className="p-3">Vendor</th>
              <th className="p-3">Total Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {purchaseOrders?.map((po: any) => (
              <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="p-3 font-mono font-medium text-blue-600">{po.poNumber}</td>
                <td className="p-3">{po.vendor?.name || 'TechPro Supplies'}</td>
                <td className="p-3 font-mono font-bold">${Number(po.totalAmount).toLocaleString()}</td>
                <td className="p-3">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                    {po.status}
                  </span>
                </td>
                <td className="p-3 text-slate-400">{new Date(po.createdAt).toLocaleDateString()}</td>
              </tr>
            )) || (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">Loading purchase orders...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
