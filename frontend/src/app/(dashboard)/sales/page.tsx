'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Plus } from 'lucide-react';

export default function SalesPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [soNumber, setSoNumber] = useState(`SO-${Date.now()}`);
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('1200');

  const { data: salesOrders, isLoading } = useQuery({
    queryKey: ['sales-orders'],
    queryFn: async () => (await api.get('/sales-orders')).data.data,
  });

  const { data: customers } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => (await api.get('/customers')).data.data,
  });

  const { data: products } = useQuery({
    queryKey: ['products'],
    queryFn: async () => (await api.get('/products')).data.data,
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => (await api.get('/warehouses')).data.data,
  });

  const createSo = useMutation({
    mutationFn: () =>
      api.post('/sales-orders', {
        soNumber,
        customerId,
        items: [{ productId, quantity: Number(quantity), unitPrice: Number(unitPrice), taxRate: 0.1 }],
      }),
    onSuccess: () => {
      toast({ title: 'Sales Order Created' });
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['sales-orders'] });
    },
  });

  const actionSo = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'submit' | 'approve' | 'fulfill' }) =>
      action === 'fulfill'
        ? api.post(`/sales-orders/${id}/fulfill`, { warehouseId: warehouses?.[0]?.id, generateInvoice: true })
        : api.post(`/sales-orders/${id}/${action}`),
    onSuccess: () => {
      toast({ title: 'Sales Order Updated' });
      qc.invalidateQueries({ queryKey: ['sales-orders'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err: unknown) => toast({ title: 'Error', description: (err as Error).message, variant: 'destructive' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Sales & Customer Orders</h1>
          <p className="text-sm text-slate-500">Order-to-cash lifecycle, stock reservations, and automated invoicing.</p>
        </div>
        <button type="button" onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          <Plus className="w-4 h-4" /> New Sales Order
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createSo.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-3 gap-4">
          <input value={soNumber} onChange={(e) => setSoNumber(e.target.value)} placeholder="SO Number" className="px-3 py-2 border rounded-lg text-sm" required />
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Customer</option>
            {customers?.map((c: { id: string; name: string }) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Product</option>
            {products?.map((p: { id: string; sku: string; name: string }) => <option key={p.id} value={p.id}>{p.sku} - {p.name}</option>)}
          </select>
          <input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="number" step="0.01" min="0" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          <button type="submit" disabled={createSo.isPending} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">
            {createSo.isPending ? 'Saving...' : 'Create Order'}
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">Order #</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Loading sales orders...</td></tr>
            ) : !salesOrders?.length ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">No sales orders found.</td></tr>
            ) : (
              salesOrders.map((so: { id: string; soNumber: string; customer?: { name: string }; totalAmount: string; status: string }) => (
                <tr key={so.id}>
                  <td className="p-3 font-mono font-medium text-blue-600">{so.soNumber}</td>
                  <td className="p-3">{so.customer?.name}</td>
                  <td className="p-3 font-mono font-bold">${Number(so.totalAmount).toLocaleString()}</td>
                  <td className="p-3"><span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">{so.status}</span></td>
                  <td className="p-3 text-right space-x-2">
                    {so.status === 'DRAFT' && (
                      <button type="button" onClick={() => actionSo.mutate({ id: so.id, action: 'submit' })} className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs">Submit</button>
                    )}
                    {so.status === 'PENDING_APPROVAL' && (
                      <button type="button" onClick={() => actionSo.mutate({ id: so.id, action: 'approve' })} className="px-2.5 py-1 bg-emerald-600 text-white rounded text-xs">Approve</button>
                    )}
                    {so.status === 'APPROVED' && (
                      <button type="button" onClick={() => actionSo.mutate({ id: so.id, action: 'fulfill' })} className="px-2.5 py-1 bg-indigo-600 text-white rounded text-xs">Fulfill & Invoice</button>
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
