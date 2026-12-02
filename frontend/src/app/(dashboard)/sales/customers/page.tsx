'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Plus } from 'lucide-react';

export default function CustomersPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  const { data: customers, isLoading } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => (await api.get('/customers')).data.data,
  });

  const createCust = useMutation({
    mutationFn: () => api.post('/customers', { code, name, email }),
    onSuccess: () => {
      toast({ title: 'Customer Created' });
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Customers</h1>
          <p className="text-sm text-slate-500">Customer master records, credit limits, and billing terms.</p>
        </div>
        <button type="button" onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          <Plus className="w-4 h-4" /> Add Customer
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createCust.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-4 gap-4">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Customer Code" className="px-3 py-2 border rounded-lg text-sm" required />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Company Name" className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Billing Email" className="px-3 py-2 border rounded-lg text-sm" />
          <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">Save Customer</button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b text-slate-500">
            <tr><th className="p-3">Code</th><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Terms</th></tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">Loading customers...</td></tr>
            ) : !customers?.length ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">No customers found.</td></tr>
            ) : (
              customers.map((c: { id: string; code: string; name: string; email?: string; paymentTerms: number }) => (
                <tr key={c.id}>
                  <td className="p-3 font-mono">{c.code}</td>
                  <td className="p-3 font-semibold">{c.name}</td>
                  <td className="p-3">{c.email || '—'}</td>
                  <td className="p-3">{c.paymentTerms} days</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
