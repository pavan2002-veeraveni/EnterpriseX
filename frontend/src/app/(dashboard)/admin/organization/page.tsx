'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export default function OrganizationPage() {
  const { data: orgs } = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => (await api.get('/organizations')).data.data,
  });

  const { data: branches } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api.get('/branches')).data.data,
  });

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => (await api.get('/warehouses')).data.data,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Organization Hierarchy</h1>
        <p className="text-sm text-slate-500">Organizations, branches, departments, and warehouses.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border">
          <div className="text-xs uppercase text-slate-500">Organization</div>
          <div className="text-lg font-bold mt-1">{orgs?.[0]?.name || 'Loading...'}</div>
          <div className="text-xs font-mono text-slate-400">{orgs?.[0]?.code}</div>
        </div>
        <div className="bg-white p-5 rounded-xl border">
          <div className="text-xs uppercase text-slate-500">Branches</div>
          <div className="text-lg font-bold mt-1">{branches?.length ?? 0}</div>
        </div>
        <div className="bg-white p-5 rounded-xl border">
          <div className="text-xs uppercase text-slate-500">Warehouses</div>
          <div className="text-lg font-bold mt-1">{warehouses?.length ?? 0}</div>
        </div>
      </div>
    </div>
  );
}
