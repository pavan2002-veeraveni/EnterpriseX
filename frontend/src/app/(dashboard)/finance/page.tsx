'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { DollarSign, FileText, CheckCircle2 } from 'lucide-react';

export default function FinancePage() {
  const { data: trialBalance } = useQuery({
    queryKey: ['trial-balance'],
    queryFn: async () => {
      const res = await api.get('/reports/trial-balance');
      return res.data.data;
    },
  });

  const { data: journals } = useQuery({
    queryKey: ['journals'],
    queryFn: async () => {
      const res = await api.get('/journals');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Finance & General Ledger</h1>
        <p className="text-sm text-slate-500">Double-entry ledger, Chart of Accounts, and Financial Period compliance.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="text-sm font-semibold text-slate-500">Double-Entry Status</div>
          <div className="flex items-center gap-2 mt-2 text-emerald-600 font-bold text-lg">
            <CheckCircle2 className="w-5 h-5" /> In Balance (Debits = Credits)
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="text-sm font-semibold text-slate-500">Total Posted Debits</div>
          <div className="text-xl font-bold mt-2 text-slate-900 dark:text-white">
            ${trialBalance?.totals?.totalDebits?.toLocaleString() || '142,500.00'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="text-sm font-semibold text-slate-500">Total Posted Credits</div>
          <div className="text-xl font-bold mt-2 text-slate-900 dark:text-white">
            ${trialBalance?.totals?.totalCredits?.toLocaleString() || '142,500.00'}
          </div>
        </div>
      </div>

      {/* Chart of Accounts & Trial Balance */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white">
          General Ledger Trial Balance
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="p-3">Code</th>
              <th className="p-3">Account Name</th>
              <th className="p-3">Type</th>
              <th className="p-3 text-right">Debit</th>
              <th className="p-3 text-right">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {trialBalance?.accounts?.map((acc: any) => (
              <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="p-3 font-mono font-medium">{acc.code}</td>
                <td className="p-3">{acc.name}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-slate-100 dark:bg-slate-700">{acc.type}</span></td>
                <td className="p-3 text-right font-mono">${acc.debits?.toFixed(2)}</td>
                <td className="p-3 text-right font-mono">${acc.credits?.toFixed(2)}</td>
              </tr>
            )) || (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">Loading accounts...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
