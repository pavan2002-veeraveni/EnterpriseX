'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Download } from 'lucide-react';

export default function ReportsPage() {
  const { data: profitLoss } = useQuery({
    queryKey: ['profit-loss'],
    queryFn: async () => (await api.get('/reports/profit-loss')).data.data,
  });

  const handleExport = async (reportType: string, format: 'csv' | 'json') => {
    const res = await api.get(`/reports/export/${reportType}`, {
      params: { format },
      responseType: format === 'csv' ? 'blob' : 'json',
    });
    const blob = format === 'csv'
      ? new Blob([res.data], { type: 'text/csv' })
      : new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `enterprisex-${reportType}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Reports & Financial Statements</h1>
        <p className="text-sm text-slate-500">Live Profit & Loss summary and exportable ERP statements.</p>
      </div>

      {profitLoss && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-xl border">
            <div className="text-xs text-slate-500 uppercase">Revenue</div>
            <div className="text-2xl font-bold text-emerald-600">${Number(profitLoss.totalRevenue).toFixed(2)}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border">
            <div className="text-xs text-slate-500 uppercase">Expenses</div>
            <div className="text-2xl font-bold text-red-600">${Number(profitLoss.totalExpenses).toFixed(2)}</div>
          </div>
          <div className="bg-white p-5 rounded-xl border">
            <div className="text-xs text-slate-500 uppercase">Net Profit</div>
            <div className="text-2xl font-bold">${Number(profitLoss.netProfit).toFixed(2)}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { key: 'trial-balance', title: 'General Ledger Trial Balance', desc: 'Debit/Credit balance across all Chart of Accounts.' },
          { key: 'profit-loss', title: 'Profit & Loss Statement', desc: 'Income, COGS, Operating Expenses and Net Profit.' },
        ].map((r) => (
          <div key={r.key} className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200">
            <h2 className="font-bold text-base">{r.title}</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">{r.desc}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => handleExport(r.key, 'csv')} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-xs font-semibold rounded-lg">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button type="button" onClick={() => handleExport(r.key, 'json')} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-xs font-semibold rounded-lg">
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
