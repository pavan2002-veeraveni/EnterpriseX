'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Plus } from 'lucide-react';

export default function AdminPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [roleId, setRoleId] = useState('');

  const { data: users, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/users')).data.data,
  });

  const { data: roles } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => (await api.get('/users/roles')).data.data,
  });

  const { data: auditLogs } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: async () => (await api.get('/audit-logs')).data.data,
  });

  const createUser = useMutation({
    mutationFn: () =>
      api.post('/users', {
        email,
        password,
        firstName,
        lastName,
        ...(roleId ? { roleIds: [roleId] } : {}),
      }),
    onSuccess: () => {
      toast({ title: 'User Created' });
      setShowForm(false);
      qc.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/users/${id}/${isActive ? 'deactivate' : 'activate'}`),
    onSuccess: () => {
      toast({ title: 'User Status Updated' });
      qc.invalidateQueries({ queryKey: ['users'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">System Administration & RBAC</h1>
          <p className="text-sm text-slate-500">User accounts, roles, permissions, and audit trail.</p>
        </div>
        <button type="button" onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          <Plus className="w-4 h-4" /> Add User
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => { e.preventDefault(); createUser.mutate(); }} className="bg-white p-5 rounded-xl border grid grid-cols-1 md:grid-cols-3 gap-4">
          <input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="First Name" className="px-3 py-2 border rounded-lg text-sm" required />
          <input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Last Name" className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" className="px-3 py-2 border rounded-lg text-sm" required />
          <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm">
            <option value="">Select Role</option>
            {roles?.map((r: { id: string; name: string }) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <button type="submit" disabled={createUser.isPending} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold">
            {createUser.isPending ? 'Creating...' : 'Create User'}
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 border-b">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Assigned Role</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Loading users...</td></tr>
            ) : !users?.length ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">No users found.</td></tr>
            ) : (
              users.map((u: { id: string; firstName: string; lastName: string; email: string; isActive: boolean; userRoles?: Array<{ role: { name: string } }> }) => (
                <tr key={u.id}>
                  <td className="p-3 font-semibold">{u.firstName} {u.lastName}</td>
                  <td className="p-3 font-mono">{u.email}</td>
                  <td className="p-3">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800">
                      {u.userRoles?.[0]?.role?.name || 'Unassigned'}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => toggleActive.mutate({ id: u.id, isActive: u.isActive })} className="text-xs text-blue-600 hover:underline">
                      {u.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b font-bold">Audit Logs</div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b text-slate-500">
            <tr><th className="p-3">Timestamp</th><th className="p-3">Action</th><th className="p-3">Resource</th><th className="p-3">User</th></tr>
          </thead>
          <tbody className="divide-y">
            {!auditLogs?.length ? (
              <tr><td colSpan={4} className="p-4 text-center text-slate-400">No audit records.</td></tr>
            ) : (
              auditLogs.map((a: { id: string; createdAt: string; action: string; resource: string; user?: { email: string } }) => (
                <tr key={a.id}>
                  <td className="p-3 text-slate-500">{new Date(a.createdAt).toLocaleString()}</td>
                  <td className="p-3 font-semibold">{a.action}</td>
                  <td className="p-3 font-mono">{a.resource}</td>
                  <td className="p-3">{a.user?.email || 'System'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
