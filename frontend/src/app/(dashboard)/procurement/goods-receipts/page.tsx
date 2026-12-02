'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

export default function GoodsReceiptsPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [grnNumber, setGrnNumber] = useState(`GRN-${Date.now()}`);
  const [poId, setPoId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');

  const { data: grns, isLoading } = useQuery({
    queryKey: ['goods-receipts'],
    queryFn: async () => (await api.get('/goods-receipts')).data.data,
  });

  const { data: pos } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: async () => (await api.get('/purchase-orders')).data.data,
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => (await api.get('/warehouses')).data.data,
  });

  const createGrn = useMutation({
    mutationFn: () => {
      const selectedPo = pos?.find((p: { id: string }) => p.id === poId);
      if (!selectedPo?.items?.length) throw new Error('Select a valid PO with items');
      return api.post('/goods-receipts', {
        grnNumber,
        purchaseOrderId: poId,
        items: selectedPo.items.map((it: { id: string; productId: string; quantity: string; receivedQty: string; unitPrice: string }) => {
          const remaining = Math.max(0, Number(it.quantity) - Number(it.receivedQty));
          return {
            purchaseOrderItemId: it.id,
            productId: it.productId,
            warehouseId,
            orderedQty: Number(it.quantity),
            receivedQty: remaining,
            acceptedQty: remaining,
            unitCost: Number(it.unitPrice),
          };
        }),
      });
    },
    onSuccess: () => {
      toast({ title: 'Goods Receipt Posted' });
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['goods-receipts'] });
      qc.invalidateQueries({ queryKey: ['stock-balances'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Goods Receipts (GRN)</h1>
          <p className="text-sm text-slate-500">Verify deliveries against POs, update weighted-average stock, and post GRNI journals.</p>
        </div>
        <button type="button" onClick={() => setShowForm(!showForm)} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          Receive Goods
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createGrn.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-4 gap-4">
          <input value={grnNumber} onChange={(e) => setGrnNumber(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          <select value={poId} onChange={(e) => setPoId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Approved/Sent PO</option>
            {pos?.filter((p: { status: string }) => ['APPROVED', 'SENT_TO_VENDOR', 'PARTIALLY_RECEIVED'].includes(p.status)).map((p: { id: string; poNumber: string }) => (
              <option key={p.id} value={p.id}>{p.poNumber}</option>
            ))}
          </select>
          <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Receiving Warehouse</option>
            {warehouses?.map((w: { id: string; name: string }) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">Post GRN</button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b text-slate-500">
            <tr><th className="p-3">GRN #</th><th className="p-3">PO #</th><th className="p-3">Status</th><th className="p-3">Date</th></tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">Loading GRNs...</td></tr>
            ) : !grns?.length ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">No goods receipts found.</td></tr>
            ) : (
              grns.map((g: { id: string; grnNumber: string; purchaseOrder?: { poNumber: string }; status: string; receivedDate: string }) => (
                <tr key={g.id}>
                  <td className="p-3 font-mono">{g.grnNumber}</td>
                  <td className="p-3 font-mono">{g.purchaseOrder?.poNumber}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-emerald-100 text-emerald-800">{g.status}</span></td>
                  <td className="p-3 text-slate-500">{new Date(g.receivedDate).toLocaleDateString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
