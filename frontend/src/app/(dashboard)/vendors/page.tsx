'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Building2, Plus } from 'lucide-react';

export default function VendorsPage() {
  const { data: vendors } = useQuery({
    queryKey: ['vendors'],
    queryFn: async () => {
      const res = await api.get('/vendors');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Vendor Directory</h1>
          <p className="text-sm text-slate-500">Registered supplier masters, payment terms, and performance ratings.</p>
        </div>
        <button className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700">
          <Plus className="w-4 h-4" /> Add Vendor
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {vendors?.map((v: any) => (
          <div key={v.id} className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">{v.name}</h2>
                <span className="font-mono text-xs text-slate-400">{v.code}</span>
              </div>
              <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800">
                {v.status}
              </span>
            </div>
            <div className="mt-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <div>Payment Terms: <span className="font-semibold">{v.paymentTerms} days</span></div>
              <div>Currency: <span className="font-semibold">{v.currency}</span></div>
            </div>
          </div>
        )) || (
          <div className="col-span-3 text-center py-8 text-slate-400">Loading vendors...</div>
        )}
      </div>
    </div>
  );
}
