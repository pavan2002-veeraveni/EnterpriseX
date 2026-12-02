'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Plus } from 'lucide-react';

export default function PurchaseRequisitionsPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [prNumber, setPrNumber] = useState(`PR-${Date.now()}`);
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('5');
  const [unitPrice, setUnitPrice] = useState('800');

  const { data: prs, isLoading } = useQuery({
    queryKey: ['purchase-requisitions'],
    queryFn: async () => (await api.get('/purchase-requisitions')).data.data,
  });

  const { data: products } = useQuery({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data.data,
  });

  const { data: vendors } = useQuery({
    queryKey: ['vendors'],
    queryFn: async () => (await api.get('/vendors')).data.data,
  });

  const createPr = useMutation({
    mutationFn: () =>
      api.post('/purchase-requisitions', {
        prNumber,
        items: [{ productId, quantity: Number(quantity), unitPrice: Number(unitPrice) }],
      }),
    onSuccess: () => {
      toast({ title: 'Purchase Requisition Created' });
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['purchase-requisitions'] });
    },
  });

  const transitionPr = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'submit' | 'approve' | 'convert-to-po' }) =>
      action === 'convert-to-po'
        ? api.post(`/purchase-requisitions/${id}/convert-to-po`, {
            poNumber: `PO-${Date.now()}`,
            vendorId: vendors?.[0]?.id,
          })
        : api.post(`/purchase-requisitions/${id}/${action}`),
    onSuccess: () => {
      toast({ title: 'Requisition Updated' });
      qc.invalidateQueries({ queryKey: ['purchase-requisitions'] });
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Purchase Requisitions</h1>
          <p className="text-sm text-slate-500">Create, approve, and convert requisitions into Purchase Orders.</p>
        </div>
        <button type="button" onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          <Plus className="w-4 h-4" /> New Requisition
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createPr.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-4 gap-4">
          <input value={prNumber} onChange={(e) => setPrNumber(e.target.value)} placeholder="PR #" className="px-3 py-2 border rounded-lg text-sm" required />
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Product</option>
            {products?.map((p: { id: string; sku: string; name: string }) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
          </select>
          <input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">Save Requisition</button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b text-slate-500">
            <tr><th className="p-3">PR #</th><th className="p-3">Total</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">Loading requisitions...</td></tr>
            ) : !prs?.length ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">No purchase requisitions found.</td></tr>
            ) : (
              prs.map((pr: { id: string; prNumber: string; totalAmount: string; status: string }) => (
                <tr key={pr.id}>
                  <td className="p-3 font-mono font-medium">{pr.prNumber}</td>
                  <td className="p-3 font-mono">${Number(pr.totalAmount).toFixed(2)}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-800">{pr.status}</span></td>
                  <td className="p-3 text-right space-x-2">
                    {pr.status === 'DRAFT' && <button type="button" onClick={() => transitionPr.mutate({ id: pr.id, action: 'submit' })} className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs">Submit</button>}
                    {pr.status === 'PENDING_APPROVAL' && <button type="button" onClick={() => transitionPr.mutate({ id: pr.id, action: 'approve' })} className="px-2.5 py-1 bg-emerald-600 text-white rounded text-xs">Approve</button>}
                    {pr.status === 'APPROVED' && <button type="button" onClick={() => transitionPr.mutate({ id: pr.id, action: 'convert-to-po' })} className="px-2.5 py-1 bg-indigo-600 text-white rounded text-xs">Convert to PO</button>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
