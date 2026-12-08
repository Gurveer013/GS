import React, { useEffect, useState } from 'react';
import { Copy, Check, UserPlus, KeyRound } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { AuditRecord, BusinessDataset, CurrencyCode, Role, UserAccount } from '../shared/types';

interface SettingsViewProps {
  user: UserAccount;
  dataset: BusinessDataset;
  onBusinessUpdated: (biz: BusinessDataset['business']) => void;
}

interface IssuedCreds {
  loginIdentifier: string;
  temporaryPassword: string;
  notice?: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  dataset,
  onBusinessUpdated,
}) => {
  const [bizName, setBizName] = useState(dataset.business.name);
  const [bizCategory, setBizCategory] = useState(dataset.business.category);
  const [currency, setCurrency] = useState<CurrencyCode>(dataset.business.currency);
  const [bizMsg, setBizMsg] = useState<string | null>(null);

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'manager' | 'employee'>('manager');
  const [issuedCreds, setIssuedCreds] = useState<IssuedCreds | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isDemo = dataset.business.isDemo && user.id.startsWith('demo-');

  const fetchAdminLists = async () => {
    if (isDemo) return;
    try {
      const [uRes, aRes] = await Promise.all([
        apiRequest<{ users: UserAccount[] }>('/api/users'),
        apiRequest<{ audits: AuditRecord[] }>('/api/audit'),
      ]);
      setUsers(uRes.users);
      setAudits(aRes.audits);
    } catch {
      // ignore if demo or unauth
    }
  };

  useEffect(() => {
    fetchAdminLists();
  }, [dataset.business.id]);

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBizMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ business: BusinessDataset['business'] }>('/api/workspace/settings', {
        method: 'PATCH',
        body: JSON.stringify({ businessName: bizName, category: bizCategory, currency }),
      });
      onBusinessUpdated(res.business);
      setBizMsg('Business settings saved.');
    } catch (err) {
      setBizMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserErr(null);
    setIssuedCreds(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: UserAccount; issuedCredentials: IssuedCreds }>('/api/users', {
        method: 'POST',
        body: JSON.stringify({ fullName: newFullName, email: newEmail, role: newRole }),
      });
      setUsers((prev) => [...prev, res.user]);
      setIssuedCreds(res.issuedCredentials);
      setNewFullName('');
      setNewEmail('');
      fetchAdminLists();
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Failed to create staff account.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateUser = async (
    target: UserAccount,
    patch: { active?: boolean; role?: Role; resetTemporaryPassword?: boolean }
  ) => {
    setUserErr(null);
    setIssuedCreds(null);
    try {
      const res = await apiRequest<{ user: UserAccount; issuedCredentials?: IssuedCreds }>(
        `/api/users/${target.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      if (res.issuedCredentials) {
        setIssuedCreds({
          ...res.issuedCredentials,
          notice: 'Temporary reset password generated. Share once with the user; they will be prompted to set a new password on login.',
        });
      }
      fetchAdminLists();
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : 'Failed to update account.');
    }
  };

  const copyText = (key: string, val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings & Team Access</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Update shop details, manage team logins, and review activity history.
        </p>
      </div>

      {/* Business Profile */}
      <form
        onSubmit={handleSaveBusiness}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <h2 className="text-base font-semibold">Business Profile & Currency</h2>
        {bizMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-2.5 text-xs text-blue-800 dark:text-blue-200"
          >
            {bizMsg}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="set-biz-name" className="block text-xs font-medium mb-1">Business Name</label>
            <input id="set-biz-name" type="text" value={bizName} onChange={(e) => setBizName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="set-biz-cat" className="block text-xs font-medium mb-1">Category</label>
            <input id="set-biz-cat" type="text" value={bizCategory} onChange={(e) => setBizCategory(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label htmlFor="set-biz-curr" className="block text-xs font-medium mb-1">Display Currency</label>
            <select id="set-biz-curr" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono">
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50">
            Save Business Settings
          </button>
        </div>
      </form>

      {/* User Management & Auto-Generated Credentials */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Team Accounts & Roles</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add Manager or Employee accounts with auto-generated login credentials.
          </p>
        </div>

        {isDemo ? (
          <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200">
            Role switching between Owner, Manager, and Employee is available directly from the workspace home screen using Switch Role.
          </div>
        ) : (
          <>
            {userErr && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300"
              >
                {userErr}
              </div>
            )}

            {issuedCreds && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2.5 text-xs"
              >
                <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                  Generated Application Login Credentials (Shown Once)
                </div>
                <p className="text-emerald-800 dark:text-emerald-300">
                  {issuedCreds.notice || 'Share these application login credentials securely with the staff member.'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">Login Identifier</div>
                      <div className="font-mono font-semibold truncate">{issuedCreds.loginIdentifier}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('id', issuedCreds.loginIdentifier)}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label="Copy login identifier"
                    >
                      {copiedKey === 'id' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">Temporary Password</div>
                      <div className="font-mono font-semibold truncate">{issuedCreds.temporaryPassword}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('pw', issuedCreds.temporaryPassword)}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label="Copy temporary password"
                    >
                      {copiedKey === 'pw' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label htmlFor="usr-name" className="block text-xs font-medium mb-1">Full Name</label>
                <input id="usr-name" type="text" required value={newFullName} onChange={(e) => setNewFullName(e.target.value)} placeholder="Staff member name" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="usr-email" className="block text-xs font-medium mb-1">Business Email (Optional)</label>
                <input id="usr-email" type="text" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Auto-generated if left blank" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="usr-role" className="block text-xs font-medium mb-1">Assigned Role</label>
                <select id="usr-role" value={newRole} onChange={(e) => setNewRole(e.target.value as 'manager' | 'employee')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="manager">Manager (Sales, Inv Edit, Cust, Mkt)</option>
                  <option value="employee">Employee (Inventory Read-Only)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Create & Generate Credentials</span>
              </button>
            </form>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Workspace team accounts and roles</caption>
                <thead className="bg-slate-50 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Name</th>
                    <th className="px-3 py-2.5 font-medium">Login Identifier</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-3 py-2.5 font-medium">{u.fullName}</td>
                      <td className="px-3 py-2.5 font-mono">{u.email}</td>
                      <td className="px-3 py-2.5 capitalize">{u.role}</td>
                      <td className="px-3 py-2.5">
                        <span className={u.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {u.active ? 'Active' : 'Deactivated'}
                        </span>
                        {u.mustChangePassword && <span className="text-slate-500"> · Must change pw</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-2 whitespace-nowrap">
                        {u.role !== 'owner' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u, { role: u.role === 'manager' ? 'employee' : 'manager' })}
                              className="text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              Switch to {u.role === 'manager' ? 'Employee' : 'Manager'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u, { resetTemporaryPassword: true })}
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:underline"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reset Temp Pw</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u, { active: !u.active })}
                              className="text-rose-600 dark:text-rose-400 hover:underline"
                            >
                              {u.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Security Audit Log */}
      {!isDemo && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">Owner & Manager Audit Log</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Security and workspace activity audit log</caption>
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2 font-medium">Timestamp</th>
                  <th className="px-3 py-2 font-medium">Actor</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {audits.slice(0, 15).map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">{new Date(a.timestamp).toLocaleString()}</td>
                    <td className="px-3 py-2">{a.actorName} ({a.actorRole})</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{a.action}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{a.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
