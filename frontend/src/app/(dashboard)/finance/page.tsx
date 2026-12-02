'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { CheckCircle2, AlertCircle, Plus, RotateCcw, Send } from 'lucide-react';

export default function FinancePage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [entryNumber, setEntryNumber] = useState(`JE-${Date.now()}`);
  const [description, setDescription] = useState('');
  const [debitAccountId, setDebitAccountId] = useState('');
  const [creditAccountId, setCreditAccountId] = useState('');
  const [amount, setAmount] = useState('100.00');

  const { data: trialBalance, isLoading: tbLoading } = useQuery({
    queryKey: ['trial-balance'],
    queryFn: async () => (await api.get('/reports/trial-balance')).data.data,
  });

  const { data: journals } = useQuery({
    queryKey: ['journals'],
    queryFn: async () => (await api.get('/journals')).data.data,
  });

  const { data: periods } = useQuery({
    queryKey: ['financial-periods'],
    queryFn: async () => (await api.get('/financial-periods')).data.data,
  });

  const createJournal = useMutation({
    mutationFn: async () => {
      const openPeriod = periods?.find((p: { status: string }) => p.status === 'OPEN');
      if (!openPeriod) throw new Error('No OPEN financial period available');
      const amt = Number(amount);
      return api.post('/journals', {
        periodId: openPeriod.id,
        entryNumber,
        description,
        lines: [
          { accountId: debitAccountId, debitAmount: amt, creditAmount: 0 },
          { accountId: creditAccountId, debitAmount: 0, creditAmount: amt },
        ],
      });
    },
    onSuccess: () => {
      toast({ title: 'Journal Entry Created' });
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ['journals'] });
      qc.invalidateQueries({ queryKey: ['trial-balance'] });
    },
    onError: (err: unknown) => {
      toast({ title: 'Error', description: (err as Error).message, variant: 'destructive' });
    },
  });

  const postJournal = useMutation({
    mutationFn: (id: string) => api.post(`/journals/${id}/post`),
    onSuccess: () => {
      toast({ title: 'Journal Posted' });
      qc.invalidateQueries({ queryKey: ['journals'] });
      qc.invalidateQueries({ queryKey: ['trial-balance'] });
    },
  });

  const reverseJournal = useMutation({
    mutationFn: (id: string) => api.post(`/journals/${id}/reverse`),
    onSuccess: () => {
      toast({ title: 'Reversal Journal Posted' });
      qc.invalidateQueries({ queryKey: ['journals'] });
      qc.invalidateQueries({ queryKey: ['trial-balance'] });
    },
  });

  const isBalanced = trialBalance?.totals?.isBalanced ?? true;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Finance & General Ledger</h1>
          <p className="text-sm text-slate-500">Double-entry ledger, Chart of Accounts, and Financial Period compliance.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" /> New Journal Entry
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => { e.preventDefault(); createJournal.mutate(); }}
          className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <input value={entryNumber} onChange={(e) => setEntryNumber(e.target.value)} placeholder="Entry #" className="px-3 py-2 border rounded-lg text-sm" required />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="px-3 py-2 border rounded-lg text-sm" required />
          <select value={debitAccountId} onChange={(e) => setDebitAccountId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Debit Account</option>
            {trialBalance?.accounts?.map((a: { id: string; code: string; name: string }) => (
              <option key={a.id} value={a.id}>{a.code} - {a.name}</option>
            ))}
          </select>
          <select value={creditAccountId} onChange={(e) => setCreditAccountId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required>
            <option value="">Select Credit Account</option>
            {trialBalance?.accounts?.map((a: { id: string; code: string; name: string }) => (
              <option key={a.id} value={a.id}>{a.code} - {a.name}</option>
            ))}
          </select>
          <input type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className="px-3 py-2 border rounded-lg text-sm" required />
          <button type="submit" disabled={createJournal.isPending} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">
            {createJournal.isPending ? 'Saving...' : 'Save Balanced Journal'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200">
          <div className="text-sm font-semibold text-slate-500">Double-Entry Status</div>
          <div className={`flex items-center gap-2 mt-2 font-bold text-lg ${isBalanced ? 'text-emerald-600' : 'text-red-600'}`}>
            {isBalanced ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
            {isBalanced ? 'In Balance (Debits = Credits)' : 'Out of Balance'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200">
          <div className="text-sm font-semibold text-slate-500">Total Posted Debits</div>
          <div className="text-xl font-bold mt-2">${tbLoading ? '...' : Number(trialBalance?.totals?.totalDebits ?? 0).toFixed(2)}</div>
        </div>
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200">
          <div className="text-sm font-semibold text-slate-500">Total Posted Credits</div>
          <div className="text-xl font-bold mt-2">${tbLoading ? '...' : Number(trialBalance?.totals?.totalCredits ?? 0).toFixed(2)}</div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b font-bold">General Ledger Trial Balance</div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">Code</th>
              <th className="p-3">Account Name</th>
              <th className="p-3">Type</th>
              <th className="p-3 text-right">Debit</th>
              <th className="p-3 text-right">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {tbLoading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Loading trial balance...</td></tr>
            ) : !trialBalance?.accounts?.length ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">No ledger accounts found.</td></tr>
            ) : (
              trialBalance.accounts.map((acc: { id: string; code: string; name: string; type: string; debits: number; credits: number }) => (
                <tr key={acc.id}>
                  <td className="p-3 font-mono font-medium">{acc.code}</td>
                  <td className="p-3">{acc.name}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded text-xs bg-slate-100">{acc.type}</span></td>
                  <td className="p-3 text-right font-mono">${acc.debits.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono">${acc.credits.toFixed(2)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b font-bold">Journal Entries</div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">Entry #</th>
              <th className="p-3">Description</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {!journals?.length ? (
              <tr><td colSpan={4} className="p-6 text-center text-slate-400">No journal entries found.</td></tr>
            ) : (
              journals.map((je: { id: string; entryNumber: string; description: string; isPosted: boolean; isReversal: boolean }) => (
                <tr key={je.id}>
                  <td className="p-3 font-mono">{je.entryNumber}</td>
                  <td className="p-3">{je.description}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${je.isPosted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {je.isPosted ? (je.isReversal ? 'REVERSAL' : 'POSTED') : 'DRAFT'}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-2">
                    {!je.isPosted && (
                      <button type="button" onClick={() => postJournal.mutate(je.id)} className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 text-white rounded text-xs">
                        <Send className="w-3 h-3" /> Post
                      </button>
                    )}
                    {je.isPosted && !je.isReversal && (
                      <button type="button" onClick={() => reverseJournal.mutate(je.id)} className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-600 text-white rounded text-xs">
                        <RotateCcw className="w-3 h-3" /> Reverse
                      </button>
                    )}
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
