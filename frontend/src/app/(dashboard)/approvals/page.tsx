'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

export default function ApprovalsPage() {
  const qc = useQueryClient();
  const { data: pendingApprovals, isLoading } = useQuery({
    queryKey: ['pending-approvals'],
    queryFn: async () => (await api.get('/approvals/pending')).data.data,
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVED' | 'REJECTED' }) =>
      api.post(`/approvals/${id}/action`, { action }),
    onSuccess: () => {
      toast({ title: 'Approval Decision Recorded' });
      qc.invalidateQueries({ queryKey: ['pending-approvals'] });
    },
    onError: (err: unknown) => toast({ title: 'Authorization Error', description: (err as Error).message, variant: 'destructive' }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Approval Workflows</h1>
        <p className="text-sm text-slate-500">Pending authorization requests with user monetary limit verification.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">Type</th>
              <th className="p-3">Reference</th>
              <th className="p-3 font-mono">Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Loading approvals...</td></tr>
            ) : !pendingApprovals?.length ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">No pending approvals.</td></tr>
            ) : (
              pendingApprovals.map((req: { id: string; referenceType: string; amount?: string; purchaseOrder?: { poNumber: string } }) => (
                <tr key={req.id}>
                  <td className="p-3 font-medium">{req.referenceType}</td>
                  <td className="p-3 font-mono">{req.purchaseOrder?.poNumber || req.id.slice(0, 8)}</td>
                  <td className="p-3 font-mono font-bold">${Number(req.amount || 0).toLocaleString()}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-amber-100 text-amber-800">PENDING</span></td>
                  <td className="p-3 text-right space-x-2">
                    <button type="button" onClick={() => decideMutation.mutate({ id: req.id, action: 'APPROVED' })} className="px-3 py-1 bg-emerald-600 text-white rounded text-xs font-semibold hover:bg-emerald-700">Approve</button>
                    <button type="button" onClick={() => decideMutation.mutate({ id: req.id, action: 'REJECTED' })} className="px-3 py-1 bg-red-600 text-white rounded text-xs font-semibold hover:bg-red-700">Reject</button>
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
