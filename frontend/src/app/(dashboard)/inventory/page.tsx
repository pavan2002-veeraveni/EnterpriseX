'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

export default function InventoryPage() {
  const qc = useQueryClient();
  const [showAdjust, setShowAdjust] = useState(false);
  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [adjustmentQty, setAdjustmentQty] = useState('1');
  const [reason, setReason] = useState('');

  const { data: stockBalances, isLoading } = useQuery({
    queryKey: ['stock-balances'],
    queryFn: async () => (await api.get('/inventory/balances')).data.data,
  });

  const { data: products } = useQuery({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data.data,
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => (await api.get('/warehouses')).data.data,
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      api.post('/inventory/adjust', {
        productId,
        warehouseId,
        adjustmentQty: Number(adjustmentQty),
        reason,
      }),
    onSuccess: () => {
      toast({ title: 'Stock Adjusted' });
      setShowAdjust(false);
      qc.invalidateQueries({ queryKey: ['stock-balances'] });
    },
    onError: (err: unknown) => toast({ title: 'Error', description: (err as Error).message, variant: 'destructive' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Inventory Management</h1>
          <p className="text-sm text-slate-500">Real-time stock balances across warehouses with weighted average cost valuation.</p>
        </div>
        <button type="button" onClick={() => setShowAdjust(!showAdjust)} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          Adjust Stock
        </button>
      </div>

      {showAdjust && (
        <form onSubmit={(e) => { e.preventDefault(); adjustMutation.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-4 gap-4">
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Product</option>
            {products?.map((p: { id: string; sku: string; name: string }) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
          </select>
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Warehouse</option>
            {warehouses?.map((w: { id: string; name: string }) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <input type="number" step="1" value={adjustmentQty} onChange={(e) => setAdjustmentQty(e.target.value)} placeholder="Delta (+/-)" className="px-3 py-2 border rounded-lg text-sm" required />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Audit Reason" className="px-3 py-2 border rounded-lg text-sm" required />
          <button type="submit" disabled={adjustMutation.isPending} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">
            {adjustMutation.isPending ? 'Saving...' : 'Post Adjustment'}
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">SKU</th>
              <th className="p-3">Product Name</th>
              <th className="p-3">Warehouse</th>
              <th className="p-3 text-right">On Hand</th>
              <th className="p-3 text-right">Reserved</th>
              <th className="p-3 text-right">Avg Cost</th>
              <th className="p-3 text-right">Total Valuation</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-400">Loading stock balances...</td></tr>
            ) : !stockBalances?.length ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-400">No inventory balances found.</td></tr>
            ) : (
              stockBalances.map((b: { id: string; quantityOnHand: string; quantityReserved: string; averageCost: string; product?: { sku: string; name: string }; warehouse?: { name: string } }) => {
                const onHand = Number(b.quantityOnHand);
                const cost = Number(b.averageCost);
                return (
                  <tr key={b.id}>
                    <td className="p-3 font-mono font-medium">{b.product?.sku}</td>
                    <td className="p-3 font-medium">{b.product?.name}</td>
                    <td className="p-3">{b.warehouse?.name}</td>
                    <td className="p-3 text-right font-mono font-bold">{onHand}</td>
                    <td className="p-3 text-right font-mono">{Number(b.quantityReserved)}</td>
                    <td className="p-3 text-right font-mono">${cost.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-600">${(onHand * cost).toFixed(2)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
