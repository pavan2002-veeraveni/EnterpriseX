'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Plus } from 'lucide-react';

export default function VendorsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('30');

  const { data: vendors, isLoading } = useQuery({
    queryKey: ['vendors', search],
    queryFn: async () => (await api.get('/vendors', { params: { search } })).data.data,
  });

  const createVendor = useMutation({
    mutationFn: () => api.post('/vendors', { code, name, paymentTerms: Number(paymentTerms) }),
    onSuccess: () => {
      toast({ title: 'Vendor Added' });
      setShowForm(false);
      setCode('');
      setName('');
      qc.invalidateQueries({ queryKey: ['vendors'] });
    },
  });

  const deactivateVendor = useMutation({
    mutationFn: (id: string) => api.patch(`/vendors/${id}/deactivate`),
    onSuccess: () => {
      toast({ title: 'Vendor Deactivated' });
      qc.invalidateQueries({ queryKey: ['vendors'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Vendor Directory</h1>
          <p className="text-sm text-slate-500">Registered supplier masters and payment terms.</p>
        </div>
        <div className="flex items-center gap-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendors..."
            className="px-3 py-2 border rounded-lg text-sm"
          />
          <button type="button" onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createVendor.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-4 gap-4">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Vendor Code (e.g. VND-02)" className="px-3 py-2 border rounded-lg text-sm" required />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Vendor Name" className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="number" min="0" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="Payment Terms (days)" className="px-3 py-2 border rounded-lg text-sm" required />
          <button type="submit" disabled={createVendor.isPending} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">
            {createVendor.isPending ? 'Saving...' : 'Save Vendor'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <div className="col-span-3 text-center py-8 text-slate-400">Loading vendors...</div>
        ) : !vendors?.length ? (
          <div className="col-span-3 text-center py-8 text-slate-400">No vendors found.</div>
        ) : (
          vendors.map((v: { id: string; name: string; code: string; status: string; paymentTerms: number; currency: string }) => (
            <div key={v.id} className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-bold text-base">{v.name}</h2>
                  <span className="font-mono text-xs text-slate-400">{v.code}</span>
                </div>
                <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800">{v.status}</span>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
                <div>Terms: <span className="font-semibold">{v.paymentTerms}d ({v.currency})</span></div>
                {v.status === 'ACTIVE' && (
                  <button type="button" onClick={() => deactivateVendor.mutate(v.id)} className="text-red-600 hover:underline">Deactivate</button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
