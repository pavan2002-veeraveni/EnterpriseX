'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

export default function InvoicesPage() {
  const qc = useQueryClient();
  const { data: invoices, isLoading } = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => (await api.get('/invoices')).data.data,
  });

  const postInvoice = useMutation({
    mutationFn: (id: string) => api.post(`/invoices/${id}/post`),
    onSuccess: () => {
      toast({ title: 'Invoice Posted to GL' });
      qc.invalidateQueries({ queryKey: ['invoices'] });
    },
  });

  const payFull = useMutation({
    mutationFn: (inv: { id: string; invoiceNumber: string; invoiceType: string; totalAmount: string; paidAmount: string; vendorId?: string; customerId?: string }) => {
      const remaining = Number(inv.totalAmount) - Number(inv.paidAmount);
      return api.post('/payments', {
        paymentNumber: `PMT-${inv.invoiceNumber}-${Date.now()}`,
        paymentType: inv.invoiceType === 'PURCHASE' ? 'OUTGOING' : 'INCOMING',
        vendorId: inv.vendorId || undefined,
        customerId: inv.customerId || undefined,
        amount: remaining,
        allocations: [{ invoiceId: inv.id, amount: remaining }],
      });
    },
    onSuccess: () => {
      toast({ title: 'Payment Recorded & Reconciled' });
      qc.invalidateQueries({ queryKey: ['invoices'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Invoices & Payments</h1>
        <p className="text-sm text-slate-500">Purchase and sales invoices with three-way matching, idempotency, and GL posting.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">Invoice #</th>
              <th className="p-3">Type</th>
              <th className="p-3">Party</th>
              <th className="p-3 font-mono">Total</th>
              <th className="p-3 font-mono">Paid</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-400">Loading invoices...</td></tr>
            ) : !invoices?.length ? (
              <tr><td colSpan={7} className="p-6 text-center text-slate-400">No invoices found.</td></tr>
            ) : (
              invoices.map((inv: { id: string; invoiceNumber: string; invoiceType: string; vendor?: { name: string }; customer?: { name: string }; vendorId?: string; customerId?: string; totalAmount: string; paidAmount: string; status: string }) => (
                <tr key={inv.id}>
                  <td className="p-3 font-mono font-medium">{inv.invoiceNumber}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-slate-100">{inv.invoiceType}</span></td>
                  <td className="p-3">{inv.vendor?.name || inv.customer?.name || 'N/A'}</td>
                  <td className="p-3 font-mono font-bold">${Number(inv.totalAmount).toFixed(2)}</td>
                  <td className="p-3 font-mono text-emerald-600">${Number(inv.paidAmount).toFixed(2)}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{inv.status}</span></td>
                  <td className="p-3 text-right space-x-2">
                    {inv.status === 'DRAFT' && (
                      <button type="button" onClick={() => postInvoice.mutate(inv.id)} className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs">Post</button>
                    )}
                    {(inv.status === 'POSTED' || inv.status === 'PARTIALLY_PAID') && (
                      <button type="button" onClick={() => payFull.mutate(inv)} className="px-2.5 py-1 bg-emerald-600 text-white rounded text-xs">Record Full Payment</button>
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
