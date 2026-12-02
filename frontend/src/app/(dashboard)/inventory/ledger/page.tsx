'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export default function StockLedgerPage() {
  const { data: movements, isLoading } = useQuery({
    queryKey: ['stock-ledger'],
    queryFn: async () => (await api.get('/stock-ledger')).data.data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Immutable Stock Ledger</h1>
        <p className="text-sm text-slate-500">Complete movement audit trail (GRN_IN, SALE_OUT, TRANSFER_IN/OUT, ADJUSTMENT).</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b text-slate-500">
            <tr><th className="p-3">Timestamp</th><th className="p-3">SKU</th><th className="p-3">Warehouse</th><th className="p-3">Type</th><th className="p-3 text-right">Qty</th><th className="p-3 text-right">Running Balance</th></tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Loading ledger...</td></tr>
            ) : !movements?.length ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">No stock movements recorded yet.</td></tr>
            ) : (
              movements.map((m: { id: string; createdAt: string; product?: { sku: string }; warehouse?: { code: string }; movementType: string; quantity: string; runningBalance: string }) => (
                <tr key={m.id}>
                  <td className="p-3 text-xs text-slate-500">{new Date(m.createdAt).toLocaleString()}</td>
                  <td className="p-3 font-mono">{m.product?.sku}</td>
                  <td className="p-3 font-mono">{m.warehouse?.code}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-slate-100">{m.movementType}</span></td>
                  <td className="p-3 text-right font-mono">{Number(m.quantity)}</td>
                  <td className="p-3 text-right font-mono font-bold">{Number(m.runningBalance)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
