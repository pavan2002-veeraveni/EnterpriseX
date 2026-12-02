'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { FileText, ShieldAlert } from 'lucide-react';

export default function InvoicesPage() {
  const { data: invoices } = useQuery({
    queryKey: ['invoices'],
    queryFn: async () => {
      const res = await api.get('/invoices');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Invoices & Billing</h1>
        <p className="text-sm text-slate-500">Purchase and sales invoices with idempotency and duplicate posting prevention.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="p-3">Invoice #</th>
              <th className="p-3">Type</th>
              <th className="p-3">Party</th>
              <th className="p-3 font-mono">Total</th>
              <th className="p-3 font-mono">Paid</th>
              <th className="p-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {invoices?.map((inv: any) => (
              <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="p-3 font-mono font-medium">{inv.invoiceNumber}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-slate-100">{inv.invoiceType}</span></td>
                <td className="p-3">{inv.vendor?.name || inv.customer?.name || 'N/A'}</td>
                <td className="p-3 font-mono font-bold">${Number(inv.totalAmount).toFixed(2)}</td>
                <td className="p-3 font-mono text-emerald-600">${Number(inv.paidAmount).toFixed(2)}</td>
                <td className="p-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                    {inv.status}
                  </span>
                </td>
              </tr>
            )) || (
              <tr>
                <td colSpan={6} className="p-6 text-center text-slate-400">Loading invoices...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
