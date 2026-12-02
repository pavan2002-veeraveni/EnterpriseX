'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Boxes, ArrowUpDown, AlertCircle } from 'lucide-react';

export default function InventoryPage() {
  const { data: stockBalances } = useQuery({
    queryKey: ['stock-balances'],
    queryFn: async () => {
      const res = await api.get('/inventory/balances');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Inventory Management</h1>
        <p className="text-sm text-slate-500">Real-time stock balances across warehouses with weighted average cost valuation.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="p-3">SKU</th>
              <th className="p-3">Product Name</th>
              <th className="p-3">Warehouse</th>
              <th className="p-3 text-right">On Hand</th>
              <th className="p-3 text-right">Avg Cost</th>
              <th className="p-3 text-right">Total Valuation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {stockBalances?.map((b: any) => {
              const onHand = Number(b.quantityOnHand);
              const cost = Number(b.averageCost);
              return (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="p-3 font-mono font-medium">{b.product?.sku}</td>
                  <td className="p-3 font-medium">{b.product?.name}</td>
                  <td className="p-3">{b.warehouse?.name}</td>
                  <td className="p-3 text-right font-mono font-bold">{onHand}</td>
                  <td className="p-3 text-right font-mono">${cost.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono font-bold text-emerald-600">
                    ${(onHand * cost).toFixed(2)}
                  </td>
                </tr>
              );
            }) || (
              <tr>
                <td colSpan={6} className="p-6 text-center text-slate-400">Loading stock balances...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
