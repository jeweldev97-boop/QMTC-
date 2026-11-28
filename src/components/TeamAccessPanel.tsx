import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  isValidAllowlistEmail,
  normalizeEmail,
  removeAccessRequest,
  removeAllowlistUser,
  subscribeAllAccessRequests,
  subscribeAllAllowlistUsers,
  updateAccessRequestStatus,
  upsertAllowlistUser,
  type AccessRequestRecord,
  type AllowlistUserRecord,
  type UserRole,
} from '../lib/firebase';
import type { Language } from '../types/mtc';

interface TeamAccessPanelProps {
  lang: Language;
  currentUserEmail: string;
}

export function TeamAccessPanel({ lang, currentUserEmail }: TeamAccessPanelProps) {
  const [users, setUsers] = useState<AllowlistUserRecord[]>([]);
  const [requests, setRequests] = useState<AccessRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Add user form
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<UserRole>('operator');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    setErrorMsg('');
    const unsubUsers = subscribeAllAllowlistUsers(
      (list) => {
        setUsers(list);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load allowlist.');
        setLoading(false);
      }
    );
    const unsubRequests = subscribeAllAccessRequests(
      (list) => {
        setRequests(list);
      },
      (err) => {
        console.error('Access requests subscription warning:', err);
      }
    );
    return () => {
      unsubUsers();
      unsubRequests();
    };
  }, []);

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const normalized = normalizeEmail(emailInput);
    if (!isValidAllowlistEmail(normalized)) {
      setErrorMsg(
        lang === 'en' ? 'Please enter a valid email address.' : 'সঠিক ইমেইল ঠিকানা লিখুন।'
      );
      return;
    }

    setSaving(true);
    try {
      await upsertAllowlistUser({
        email: normalized,
        displayName: nameInput.trim() || normalized.split('@')[0],
        role: roleInput,
        active: true,
        notes: noteInput.trim(),
        addedBy: currentUserEmail,
      });
      setEmailInput('');
      setNameInput('');
      setNoteInput('');
      setStatusMsg(
        lang === 'en'
          ? `Access granted to ${normalized}.`
          : `${normalized} কে প্রবেশের অনুমতি দেওয়া হয়েছে।`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to grant access.');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveRequest = async (reqItem: AccessRequestRecord, role: UserRole) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await upsertAllowlistUser({
        email: reqItem.email,
        displayName: reqItem.displayName,
        role,
        active: true,
        notes: reqItem.note ?? '',
        addedBy: currentUserEmail,
      });
      await updateAccessRequestStatus(reqItem.email, 'approved');
      setStatusMsg(
        lang === 'en'
          ? `${reqItem.email} approved as ${role === 'admin' ? 'Admin' : 'QC Operator'}.`
          : `${reqItem.email} কে ${role === 'admin' ? 'এডমিন' : 'QC অপারেটর'} হিসেবে অনুমোদন দেওয়া হয়েছে।`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not approve request.');
    }
  };

  const handleRejectRequest = async (email: string) => {
    setErrorMsg('');
    try {
      await updateAccessRequestStatus(email, 'rejected');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update request.');
    }
  };

  const handleToggleActive = async (user: AllowlistUserRecord) => {
    if (user.email === BOOTSTRAP_ADMIN_EMAIL) return;
    setErrorMsg('');
    try {
      await upsertAllowlistUser({
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        active: !user.active,
        notes: user.notes,
        addedBy: currentUserEmail,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleChangeRole = async (user: AllowlistUserRecord, nextRole: UserRole) => {
    if (user.email === BOOTSTRAP_ADMIN_EMAIL) return;
    setErrorMsg('');
    try {
      await upsertAllowlistUser({
        email: user.email,
        displayName: user.displayName,
        role: nextRole,
        active: user.active,
        notes: user.notes,
        addedBy: currentUserEmail,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleRemoveUser = async (email: string) => {
    if (email === BOOTSTRAP_ADMIN_EMAIL) return;
    setErrorMsg('');
    try {
      await removeAllowlistUser(email);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove user.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        {lang === 'en'
          ? 'Only emails listed as Active below can sign in and enter this app. Google Sign-In works immediately; if operators also use Email + Password, enable Email/Password once in Firebase Console > Authentication > Sign-in method.'
          : 'নিচের তালিকায় থাকা সক্রিয় (Active) অ্যাকাউন্ট ছাড়া বাইরের কেউ এই অ্যাপে প্রবেশ করতে পারবে না। Google লগইন এখনই কাজ করবে; আর কেউ Email ও Password ব্যবহার করতে চাইলে Firebase Console > Authentication > Sign-in method থেকে Email/Password চালু করে নিন।'}
      </div>

      {/* Pending Access Requests */}
      {pendingRequests.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              {lang === 'en'
                ? `Pending Access Requests (${pendingRequests.length})`
                : `অনুমোদনের অপেক্ষায় থাকা রিকোয়েস্ট (${pendingRequests.length})`}
            </h3>
          </div>

          <div className="divide-y divide-amber-200/70 dark:divide-amber-800/50">
            {pendingRequests.map((reqItem) => (
              <div
                key={reqItem.email}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {reqItem.displayName}
                  </div>
                  <div className="text-xs font-mono-num text-slate-600 dark:text-slate-400 truncate">
                    {reqItem.email}
                  </div>
                  {reqItem.note && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {reqItem.note}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleApproveRequest(reqItem, 'operator')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{lang === 'en' ? 'Approve Operator' : 'অপারেটর অ্যাপ্রুভ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApproveRequest(reqItem, 'admin')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{lang === 'en' ? 'Make Admin' : 'এডমিন'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRejectRequest(reqItem.email)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                    title={lang === 'en' ? 'Decline' : 'বাতিল'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeAccessRequest(reqItem.email)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title={lang === 'en' ? 'Delete request' : 'মুছুন'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grant Access Form */}
      <form
        onSubmit={handleAddUser}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-1"
      >
        <label className="md:col-span-4 block space-y-1">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {lang === 'en' ? 'User Gmail / Email *' : 'ইউজারের Gmail / ইমেইল *'}
          </span>
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="operator@gmail.com"
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </label>

        <label className="md:col-span-3 block space-y-1">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {lang === 'en' ? 'Name / Designation' : 'নাম বা পদবি'}
          </span>
          <input
            type="text"
            maxLength={100}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder={lang === 'en' ? 'e.g. Shift A Chemist' : 'যেমন: শিফট A কেমিস্ট'}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </label>

        <label className="md:col-span-2 block space-y-1">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {lang === 'en' ? 'Role' : 'রোল'}
          </span>
          <select
            value={roleInput}
            onChange={(e) => setRoleInput(e.target.value as UserRole)}
            className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="operator">{lang === 'en' ? 'QC Operator' : 'QC অপারেটর'}</option>
            <option value="admin">{lang === 'en' ? 'Admin' : 'এডমিন'}</option>
          </select>
        </label>

        <label className="md:col-span-3 block space-y-1">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {lang === 'en' ? 'Note (optional)' : 'নোট (ঐচ্ছিক)'}
          </span>
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={200}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Plant-1"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{lang === 'en' ? 'Allow' : 'যোগ করুন'}</span>
            </button>
          </div>
        </label>
      </form>

      {errorMsg && (
        <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
      )}
      {statusMsg && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400">{statusMsg}</p>
      )}

      {/* Approved Users Table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{lang === 'en' ? 'Loading authorized accounts...' : 'তালিকা লোড হচ্ছে...'}</span>
          </div>
        ) : users.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {lang === 'en' ? 'No accounts added yet.' : 'এখনো কোনো অ্যাকাউন্ট যোগ করা হয়নি।'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">{lang === 'en' ? 'User' : 'ইউজার'}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{lang === 'en' ? 'Role' : 'রোল'}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{lang === 'en' ? 'Status' : 'অবস্থা'}</th>
                  <th className="px-3.5 py-2.5 font-semibold text-right">
                    {lang === 'en' ? 'Actions' : 'অ্যাকশন'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const isOwner = u.email === BOOTSTRAP_ADMIN_EMAIL;
                  return (
                    <tr key={u.email} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {u.displayName}
                          {isOwner && (
                            <span className="ml-2 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                              ({lang === 'en' ? 'Primary Owner' : 'মূল এডমিন'})
                            </span>
                          )}
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {u.email}
                          {u.notes ? ` · ${u.notes}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <select
                          disabled={isOwner}
                          value={u.role}
                          onChange={(e) => void handleChangeRole(u, e.target.value as UserRole)}
                          className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                        >
                          <option value="operator">{lang === 'en' ? 'QC Operator' : 'QC অপারেটর'}</option>
                          <option value="admin">{lang === 'en' ? 'Admin' : 'এডমিন'}</option>
                        </select>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            u.active
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {u.active ? (
                            <UserCheck className="w-3.5 h-3.5" />
                          ) : (
                            <UserX className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {u.active
                              ? lang === 'en'
                                ? 'Active'
                                : 'সক্রিয়'
                              : lang === 'en'
                              ? 'Disabled'
                              : 'বন্ধ'}
                          </span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        {!isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {u.active
                                ? lang === 'en'
                                  ? 'Disable'
                                  : 'বন্ধ করুন'
                                : lang === 'en'
                                ? 'Enable'
                                : 'চালু করুন'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveUser(u.email)}
                              className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 align-middle"
                              title={lang === 'en' ? 'Remove account' : 'তালিকা থেকে সরান'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
