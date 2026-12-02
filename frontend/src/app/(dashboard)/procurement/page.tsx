'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Plus } from 'lucide-react';

export default function ProcurementPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [poNumber, setPoNumber] = useState(`PO-${Date.now()}`);
  const [vendorId, setVendorId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unitPrice, setUnitPrice] = useState('100');

  const { data: purchaseOrders, isLoading } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: async () => (await api.get('/purchase-orders')).data.data,
  });

  const { data: vendors } = useQuery({
    queryKey: ['vendors'],
    queryFn: async () => (await api.get('/vendors')).data.data,
  });

  const { data: products } = useQuery({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data.data,
  });

  const createPo = useMutation({
    mutationFn: () =>
      api.post('/purchase-orders', {
        poNumber,
        vendorId,
        items: [{ productId, quantity: Number(quantity), unitPrice: Number(unitPrice), taxRate: 0.1 }],
      }),
    onSuccess: () => {
      toast({ title: 'Purchase Order Created' });
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: unknown) => toast({ title: 'Error', description: (err as Error).message, variant: 'destructive' }),
  });

  const transitionPo = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'submit' | 'approve' | 'send' }) =>
      api.post(`/purchase-orders/${id}/${action}`),
    onSuccess: () => {
      toast({ title: 'Purchase Order Updated' });
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Procurement & Purchase Orders</h1>
          <p className="text-sm text-slate-500">Manage vendor purchase orders, approvals, and goods receipts.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" /> Create PO
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createPo.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-3 gap-4">
          <input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} placeholder="PO Number" className="px-3 py-2 border rounded-lg text-sm" required />
          <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Vendor</option>
            {vendors?.map((v: { id: string; name: string }) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Product</option>
            {products?.map((p: { id: string; sku: string; name: string }) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
          </select>
          <input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Qty" className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="number" step="0.01" min="0" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="Unit Price" className="px-3 py-2 border rounded-lg text-sm" required />
          <button type="submit" disabled={createPo.isPending} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">
            {createPo.isPending ? 'Creating...' : 'Save Draft PO'}
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">PO Number</th>
              <th className="p-3">Vendor</th>
              <th className="p-3">Total Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Loading purchase orders...</td></tr>
            ) : !purchaseOrders?.length ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">No purchase orders found.</td></tr>
            ) : (
              purchaseOrders.map((po: { id: string; poNumber: string; vendor?: { name: string }; totalAmount: string; status: string }) => (
                <tr key={po.id}>
                  <td className="p-3 font-mono font-medium text-blue-600">{po.poNumber}</td>
                  <td className="p-3">{po.vendor?.name || 'N/A'}</td>
                  <td className="p-3 font-mono font-bold">${Number(po.totalAmount).toLocaleString()}</td>
                  <td className="p-3"><span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{po.status}</span></td>
                  <td className="p-3 text-right space-x-2">
                    {po.status === 'DRAFT' && (
                      <button type="button" onClick={() => transitionPo.mutate({ id: po.id, action: 'submit' })} className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs">Submit</button>
                    )}
                    {po.status === 'PENDING_APPROVAL' && (
                      <button type="button" onClick={() => transitionPo.mutate({ id: po.id, action: 'approve' })} className="px-2.5 py-1 bg-emerald-600 text-white rounded text-xs">Approve</button>
                    )}
                    {po.status === 'APPROVED' && (
                      <button type="button" onClick={() => transitionPo.mutate({ id: po.id, action: 'send' })} className="px-2.5 py-1 bg-indigo-600 text-white rounded text-xs">Send</button>
                    )}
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
