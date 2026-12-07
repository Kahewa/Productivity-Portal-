/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react';
import { useEffect, useState } from 'react';
import { differenceInCalendarDays, format, isValid, parseISO, startOfToday } from 'date-fns';
import { Plus, X, Trash2, Check, Undo2, Pencil, BellRing, Ban } from 'lucide-react';
import { Activity, Bill, BillKind, BillRecurrence, ThemeColor, UserData } from '../types';
import { THEMES } from '../theme';
import SavingsGoals from './SavingsGoals';
import {
  BILL_KIND_LABELS, RECURRENCE_LABELS, formatBillDate, formatMoney, isCancelled, markPaid, reopenCancelled, uid, totalPaid, undoLastPayment,
} from '../utils/billing';

interface BillingProps {
  data: UserData;
  onUpdate: (data: UserData) => void;
  theme: ThemeColor;
  activities: Activity[];
  onUpdateActivities: (activities: Activity[]) => void;
}

type Draft = {
  name: string;
  kind: BillKind;
  amount: string;
  total: string;
  dueDate: string;
  recurrence: BillRecurrence;
  note: string;
};

const emptyDraft = (): Draft => ({
  name: '',
  kind: 'subscription',
  amount: '',
  total: '',
  dueDate: format(startOfToday(), 'yyyy-MM-dd'),
  recurrence: 'monthly',
  note: '',
});

function dueLabel(dueDate: string): { text: string; tone: string } {
  const date = parseISO(dueDate ?? '');
  if (!isValid(date)) return { text: 'Edit to set a due date', tone: 'text-rose-600 bg-rose-50' };
  const days = differenceInCalendarDays(date, startOfToday());
  if (days < 0) return { text: `Overdue ${-days}d`, tone: 'text-rose-600 bg-rose-50' };
  if (days === 0) return { text: 'Due today', tone: 'text-amber-700 bg-amber-50' };
  if (days === 1) return { text: '1 day left', tone: 'text-amber-700 bg-amber-50' };
  if (days <= 7) return { text: `${days} days left`, tone: 'text-amber-700 bg-amber-50' };
  return { text: `${days} days left`, tone: 'text-slate-600 bg-slate-100' };
}

export default function Billing({ data, onUpdate, theme, activities, onUpdateActivities }: BillingProps) {
  const accent = (THEMES[theme] || Object.values(THEMES)[0]).accent;
  const bills = data.bills ?? [];
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [section, setSection] = useState<'bills' | 'goals'>('bills');
  const [filter, setFilter] = useState<BillKind | 'all'>('all');
  const [showClosed, setShowClosed] = useState(false);
  const [justPaid, setJustPaid] = useState<Record<string, string>>({});
  const [cancelId, setCancelId] = useState<string | null>(null);
  const cancelFor = bills.find((bill) => bill.id === cancelId);
  const [cancelDate, setCancelDate] = useState('');

  const save = (next: Bill[]) => onUpdate({ ...data, bills: next });
  const withoutReminder = (b: Bill) => activities.filter((a) => a.id !== b.cancelActivityId);

  // Repair bills that are missing an id or share one, so actions only touch the row clicked.
  useEffect(() => {
    const seen = new Set<string>();
    let changed = false;
    const fixed = bills.map((b) => {
      if (!b.id || seen.has(b.id)) { changed = true; const nb = { ...b, id: uid() }; seen.add(nb.id); return nb; }
      seen.add(b.id);
      return b;
    });
    if (changed) save(fixed);
  }, [bills]);

  // Earliest next payment first; paid-off bills and bills without a valid date go last.
  const dueTime = (b: Bill) => {
    const date = parseISO(b.dueDate ?? '');
    return b.closed || !isValid(date) ? Infinity : date.getTime();
  };
  const visible = bills
    .filter((b) => !isCancelled(b) && (filter === 'all' || b.kind === filter))
    .sort((a, b) => dueTime(a) - dueTime(b));
  const closed = bills.filter((b) => isCancelled(b) && (filter === 'all' || b.kind === filter));

  const activeTotal = bills.filter((b) => !b.closed).reduce((sum, b) => sum + b.amount, 0);

  const openNew = () => { setDraft(emptyDraft()); setEditingId('new'); };
  const openEdit = (b: Bill) => {
    setDraft({
      name: b.name, kind: b.kind, amount: String(b.amount), total: b.total != null ? String(b.total) : '',
      dueDate: b.dueDate, recurrence: b.recurrence, note: b.note ?? '',
    });
    setEditingId(b.id);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(draft.amount);
    if (!draft.name.trim() || !Number.isFinite(amount) || amount < 0 || !isValid(parseISO(draft.dueDate))) return;
    const total = draft.kind !== 'subscription' && draft.total.trim() ? Number(draft.total) : undefined;
    if (total !== undefined && (!Number.isFinite(total) || total < 0)) return;
    const fields = {
      name: draft.name.trim(), kind: draft.kind, amount, total,
      dueDate: draft.dueDate, recurrence: draft.recurrence, note: draft.note.trim() || undefined,
    };
    if (editingId === 'new') {
      save([...bills, { id: uid(), payments: [], createdAt: new Date().toISOString(), ...fields }]);
    } else {
      const bill = bills.find((b) => b.id === editingId);
      if (!bill) return;
      const updated = { ...bill, ...fields };
      if (bill.dueDate !== fields.dueDate || bill.recurrence !== fields.recurrence) {
        updated.recurrenceDay = undefined;
      }
      if (updated.kind !== 'subscription') {
        if (bill.cancelActivityId) onUpdateActivities(withoutReminder(bill));
        updated.cancelOn = undefined;
        updated.cancelActivityId = undefined;
      } else if (bill.cancelActivityId && bill.name !== updated.name) {
        onUpdateActivities(activities.map((activity) => activity.id === bill.cancelActivityId
          ? { ...activity, name: `Cancel ${updated.name}` }
          : activity));
      }
      save(bills.map((b) => b.id === bill.id ? updated : b));
    }
    setEditingId(null);
  };

  const update = (id: string, fn: (b: Bill) => Bill) => save(bills.map((b) => (b.id === id ? fn(b) : b)));
  const recordPayment = (bill: Bill) => {
    const paid = markPaid(bill);
    if (paid === bill) return;
    update(bill.id, () => paid);
    const payment = paid.payments[paid.payments.length - 1];
    setJustPaid((previous) => ({ ...previous, [bill.id]: payment.id }));
  };

  const remove = (id: string) => {
    const bill = bills.find((b) => b.id === id);
    if (!bill || !confirm('Delete this bill and its payment history?')) return;
    if (bill.cancelActivityId) onUpdateActivities(withoutReminder(bill));
    save(bills.filter((b) => b.id !== id));
  };

  const openCancel = (b: Bill) => {
    setCancelDate(b.cancelOn ?? b.dueDate);
    setCancelId(b.id);
  };

  /** Set (or move) the cancel reminder and put an event on the calendar for that day. */
  const saveCancelReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelFor || cancelFor.closed || !isValid(parseISO(cancelDate))) return;
    const activityId = cancelFor.cancelActivityId ?? uid();
    const event: Activity = {
      id: activityId,
      name: `Cancel ${cancelFor.name}`,
      time: 'All Day',
      date: cancelDate,
      category: 'cancel',
    };
    onUpdateActivities([...withoutReminder(cancelFor), event]);
    update(cancelFor.id, (b) => ({ ...b, cancelOn: cancelDate, cancelActivityId: activityId }));
    setCancelId(null);
  };

  const clearCancelReminder = (b: Bill) => {
    onUpdateActivities(withoutReminder(b));
    update(b.id, (x) => ({ ...x, cancelOn: undefined, cancelActivityId: undefined }));
    setCancelId(null);
  };

  /** Subscription has actually been cancelled: close it and drop the reminder. */
  const markCancelled = (b: Bill) => {
    if (b.cancelActivityId) onUpdateActivities(withoutReminder(b));
    update(b.id, (x) => ({ ...x, closed: true, cancelled: true, cancelActivityId: undefined }));
  };

  const input = 'w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm outline-none focus:border-slate-400';

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-5 md:py-7 space-y-6 pb-28 md:pb-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight">Billing</h1>
            <p className="text-xs text-slate-500 mt-1">Subscriptions, owes and lay-bys</p>
          </div>
        </header>

        <nav aria-label="Billing sections" className="glass flex w-fit gap-1 rounded-xl p-1">
          {(['bills', 'goals'] as const).map((item) => (
            <button key={item} onClick={() => setSection(item)} aria-current={section === item ? 'page' : undefined}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${section === item ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
              {item === 'bills' ? 'Bills' : 'Goals'}
            </button>
          ))}
        </nav>

        {section === 'goals' ? (
          <SavingsGoals goals={data.savingsGoals ?? []} accent={accent}
            onUpdate={(savingsGoals) => onUpdate({ ...data, savingsGoals })} />
        ) : (
          <>
        <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="glass rounded-3xl p-4 w-fit min-w-[200px]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(activeTotal)}</p>
        </div>

          <button onClick={openNew}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm"
            style={{ background: accent }}>
            <Plus size={16} /> Add bill
          </button>
        </div>

        <section className="glass rounded-3xl p-3 md:p-5">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[660px] [&_th]:border-r [&_td]:border-r [&_th]:border-slate-200/80 [&_td]:border-slate-200/80 [&_th:last-child]:border-r-0 [&_td:last-child]:border-r-0">
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                    <th className="py-2 px-2">Name</th>
                    <th className="py-2 px-2">
                      <label className="flex items-center gap-2">
                        Type
                        <select aria-label="Filter bills by type" value={filter}
                          onChange={(e) => setFilter(e.target.value as BillKind | 'all')}
                          className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-medium normal-case tracking-normal">
                          <option value="all">All</option>
                          {Object.entries(BILL_KIND_LABELS).map(([kind, label]) => (
                            <option key={kind} value={kind}>{label}</option>
                          ))}
                        </select>
                      </label>
                    </th>
                    <th className="py-2 px-2">Repeats</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                    <th className="py-2 px-2">Next payment</th>
                    <th className="py-2 px-2">Cancel on</th>
                    <th className="py-2 px-2">Payment</th>
                    <th className="py-2 px-2 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60">
                  {visible.length === 0 && (
                    <tr><td colSpan={8} className="p-3 text-slate-500">No bills to show.</td></tr>
                  )}
                  {visible.map((b) => {
                    const due = dueLabel(b.dueDate);
                    const lastPayment = b.payments?.[b.payments.length - 1];
                    const paid = b.closed || (lastPayment && (
                      justPaid[b.id] === lastPayment.id || parseISO(b.dueDate ?? '') > startOfToday()
                    ));
                    return (
                      <tr key={b.id} className="align-middle">
                        <td className="py-2.5 px-2">
                          <div className="font-semibold text-slate-900">{b.name}</div>
                          {b.note && <div className="text-xs text-slate-500">{b.note}</div>}
                        </td>
                        <td className="py-2.5 px-2 text-slate-600">{BILL_KIND_LABELS[b.kind]}</td>
                        <td className="py-2.5 px-2 text-slate-600">{RECURRENCE_LABELS[b.recurrence]}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums font-medium text-slate-800">{formatMoney(b.amount)}</td>
                        <td className="py-2.5 px-2">
                          {b.closed ? <span className="text-slate-400">—</span> : (
                            <>
                              <div className="text-slate-700">{formatBillDate(b.dueDate, 'd MMM yyyy')}</div>
                              <span className={`inline-block mt-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${due.tone}`}>{due.text}</span>
                            </>
                          )}
                        </td>
                        <td className="py-2.5 px-2">
                          {b.closed ? <span className="text-slate-400">—</span> : b.cancelOn ? (
                            <div className="flex items-center gap-1">
                              <button onClick={() => openCancel(b)} className="text-xs font-semibold px-2 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100" title="Change reminder date">
                                {formatBillDate(b.cancelOn, 'd MMM yyyy')}
                              </button>
                              <button onClick={() => markCancelled(b)} className="p-1 rounded-lg text-rose-600 hover:bg-rose-50" title="I've cancelled it — close this subscription">
                                <Ban size={15} />
                              </button>
                            </div>
                          ) : b.kind === 'subscription' ? (
                            <button onClick={() => openCancel(b)} className="flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50">
                              <BellRing size={13} /> Cancel
                            </button>
                          ) : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                if (!paid || confirm(`Record the next payment for ${b.name}?`)) recordPayment(b);
                              }}
                              disabled={b.closed || !isValid(parseISO(b.dueDate ?? ''))}
                              className={`flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white ${paid ? 'bg-emerald-600' : 'disabled:opacity-50'}`}
                              style={paid ? undefined : { background: accent }}
                              title={b.closed ? 'Paid in full' : paid ? 'Record the next payment' : 'Mark this payment as paid'}
                            >
                              <Check size={14} /> {paid ? 'Paid' : 'Mark paid'}
                            </button>
                            {!!lastPayment && (
                              <button onClick={() => update(b.id, undoLastPayment)} className="p-1.5 rounded-lg hover:bg-white/70 text-slate-500" title="Undo last payment">
                                <Undo2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => openEdit(b)} className="p-1.5 rounded-lg hover:bg-white/70 text-slate-500" title="Edit">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => remove(b.id)} className="p-1.5 rounded-lg hover:bg-white/70 text-slate-400 hover:text-rose-600" title="Delete">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
        </section>

        {closed.length > 0 && (
          <section className="glass rounded-3xl p-3 md:p-5">
            <button onClick={() => setShowClosed((s) => !s)} className="text-sm font-semibold text-slate-700">
              {showClosed ? 'Hide' : 'Show'} cancelled ({closed.length})
            </button>
            {showClosed && (
              <ul className="divide-y divide-slate-200/60 mt-2">
                {closed.map((b) => (
                  <li key={b.id} className="py-2.5 flex items-center gap-3 text-sm">
                    <span className="flex-1 text-slate-600">{b.name} <span className="text-slate-400">· {BILL_KIND_LABELS[b.kind]}</span></span>
                    <span className="text-xs text-slate-500 tabular-nums">{formatMoney(totalPaid(b))} paid</span>
                    <button onClick={() => update(b.id, reopenCancelled)} className="p-1.5 rounded-lg hover:bg-white/70 text-slate-500" title="Reopen subscription">
                      <Undo2 size={15} />
                    </button>
                    <button onClick={() => remove(b.id)} className="p-1.5 rounded-lg hover:bg-white/70 text-slate-400 hover:text-rose-600" title="Delete">
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
          </>
        )}
      </div>

      {cancelFor && (
        <div className="fixed inset-0 z-[60] bg-slate-900/30 flex items-center justify-center p-4" onClick={() => setCancelId(null)}>
          <form onSubmit={saveCancelReminder} onClick={(e) => e.stopPropagation()} className="bg-white rounded-3xl shadow-xl w-full max-w-sm p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Cancel {cancelFor.name}</h2>
              <button type="button" onClick={() => setCancelId(null)} className="p-1 rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>
            <p className="text-xs text-slate-500">Pick the day you want to cancel. A reminder will appear on your Calendar.</p>
            <input className={input} type="date" value={cancelDate} onChange={(e) => setCancelDate(e.target.value)} required autoFocus />
            <button type="submit" className="w-full py-2.5 rounded-xl text-white text-sm font-semibold bg-rose-600 hover:bg-rose-700">
              {cancelFor.cancelOn ? 'Move reminder' : 'Set cancel reminder'}
            </button>
            {cancelFor.cancelOn && (
              <button type="button" onClick={() => clearCancelReminder(cancelFor)} className="w-full py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100">
                Remove reminder
              </button>
            )}
          </form>
        </div>
      )}

      {editingId && (
        <div className="fixed inset-0 z-[60] bg-slate-900/30 flex items-center justify-center p-4" onClick={() => setEditingId(null)}>
          <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="bg-white rounded-3xl shadow-xl w-full max-w-md p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{editingId === 'new' ? 'Add bill' : 'Edit bill'}</h2>
              <button type="button" onClick={() => setEditingId(null)} className="p-1 rounded-lg hover:bg-slate-100"><X size={18} /></button>
            </div>
            <input className={input} placeholder="Name (e.g. Netflix, Lay-by at Edgars)" value={draft.name} autoFocus
              onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-500 space-y-1">Type
                <select className={input} value={draft.kind} onChange={(e) => {
                  const kind = e.target.value as BillKind;
                  setDraft({ ...draft, kind, recurrence: kind === 'subscription' ? 'monthly' : draft.recurrence });
                }}>
                  {Object.entries(BILL_KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-500 space-y-1">Repeats
                <select className={input} value={draft.recurrence} onChange={(e) => setDraft({ ...draft, recurrence: e.target.value as BillRecurrence })}>
                  {Object.entries(RECURRENCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-500 space-y-1">Amount per payment
                <input className={input} type="number" step="0.01" min="0" value={draft.amount}
                  onChange={(e) => setDraft({ ...draft, amount: e.target.value })} required />
              </label>
              <label className="text-xs text-slate-500 space-y-1">Next payment date
                <input className={input} type="date" value={draft.dueDate}
                  onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} required />
              </label>
            </div>
            {draft.kind !== 'subscription' && (
              <label className="text-xs text-slate-500 space-y-1 block">Total owed (optional — closes automatically when paid off)
                <input className={input} type="number" step="0.01" min="0" value={draft.total}
                  onChange={(e) => setDraft({ ...draft, total: e.target.value })} />
              </label>
            )}
            <input className={input} placeholder="Note (optional)" value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            <button type="submit" className="w-full py-2.5 rounded-xl text-white text-sm font-semibold" style={{ background: accent }}>
              {editingId === 'new' ? 'Add' : 'Save'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
