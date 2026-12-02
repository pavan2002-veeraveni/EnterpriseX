'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { CheckSquare, Check, X } from 'lucide-react';

export default function ApprovalsPage() {
  const { data: pendingApprovals } = useQuery({
    queryKey: ['pending-approvals'],
    queryFn: async () => {
      const res = await api.get('/approvals/pending');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Approval Workflows</h1>
        <p className="text-sm text-slate-500">Pending authorization requests with user limit verification.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="p-3">Type</th>
              <th className="p-3">Reference</th>
              <th className="p-3 font-mono">Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {pendingApprovals?.map((req: any) => (
              <tr key={req.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="p-3 font-medium">{req.referenceType}</td>
                <td className="p-3 font-mono">{req.purchaseOrder?.poNumber || req.id.slice(0, 8)}</td>
                <td className="p-3 font-mono font-bold">${Number(req.amount || 0).toLocaleString()}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-amber-100 text-amber-800">PENDING</span></td>
                <td className="p-3 text-right space-x-2">
                  <button className="px-3 py-1 bg-emerald-600 text-white rounded text-xs font-semibold hover:bg-emerald-700">Approve</button>
                  <button className="px-3 py-1 bg-red-600 text-white rounded text-xs font-semibold hover:bg-red-700">Reject</button>
                </td>
              </tr>
            )) || (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">No pending approvals.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
