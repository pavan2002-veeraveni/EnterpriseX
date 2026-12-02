'use client';

import { BarChart3, FileSpreadsheet, Download } from 'lucide-react';

export default function ReportsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Reports & Financial Statements</h1>
        <p className="text-sm text-slate-500">Deterministic export and consolidated ERP reporting across all modules.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { title: 'General Ledger Trial Balance', desc: 'Debit/Credit balance across all Chart of Accounts.' },
          { title: 'Profit & Loss Statement', desc: 'Income, COGS, Operating Expenses and Net Profit margin.' },
          { title: 'Balance Sheet', desc: 'Assets, Liabilities and Stockholders Equity verification.' },
          { title: 'Inventory Valuation Report', desc: 'Weighted average cost valuation of all SKUs.' },
          { title: 'Vendor Spend & Performance', desc: 'Total procurement spend and delivery reliability.' },
          { title: 'Sales & Revenue Analysis', desc: 'Product profitability and revenue by branch.' },
        ].map((r, i) => (
          <div key={i} className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700">
            <h2 className="font-bold text-base text-slate-900 dark:text-white">{r.title}</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">{r.desc}</p>
            <button className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-xs font-semibold rounded-lg">
              <Download className="w-3.5 h-3.5" /> Export CSV / JSON
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
