import { useState, type FormEvent } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { Check, Pencil, Plus, Undo2, X } from 'lucide-react';
import type { SavingsGoal } from '../types';
import { formatBillDate, formatMoney, uid } from '../utils/billing';

interface SavingsGoalsProps {
  goals: SavingsGoal[];
  accent: string;
  onUpdate: (goals: SavingsGoal[]) => void;
}

function ProgressCircle({ saved, target, accent, label = 'of target saved' }: {
  saved: number;
  target: number;
  accent: string;
  label?: string;
}) {
  const percentage = target > 0 ? Math.round(saved / target * 100) : 0;
  const fill = target > 0 ? Math.min(saved / target * 100, 100) : 0;

  return (
    <div className="relative grid size-20 shrink-0 place-items-center tabular-nums" aria-label={`${percentage}% ${label}`}>
      <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="34" fill="none" stroke="#e2e8f0" strokeWidth="7" />
        {fill > 0 && (
          <circle cx="40" cy="40" r="34" fill="none" stroke={accent} strokeWidth="7"
            strokeLinecap="round" pathLength="100" strokeDasharray={`${fill} 100`} />
        )}
      </svg>
      <span className="text-sm font-semibold text-slate-800">{percentage}%</span>
    </div>
  );
}

export default function SavingsGoals({ goals, accent, onUpdate }: SavingsGoalsProps) {
  const [draft, setDraft] = useState<{ id?: string; name: string; target: string; saved: string; achievedAt?: string } | null>(null);
  const totalTarget = goals.reduce((sum, goal) => sum + goal.target, 0);
  const totalSaved = goals.reduce((sum, goal) => sum + goal.saved, 0);
  const totalSpent = goals.reduce((sum, goal) => sum + (goal.achieved ? goal.spentAtAchievement ?? goal.saved : 0), 0);
  const achievedTarget = goals.reduce((sum, goal) => sum + (goal.achieved ? goal.target : 0), 0);
  const spentDifference = totalSpent - achievedTarget;
  const [achieving, setAchieving] = useState<{ goal: SavingsGoal; date: string } | null>(null);

  function toggleAchievement(goal: SavingsGoal) {
    if (!goal.achieved) {
      setAchieving({ goal, date: format(new Date(), 'yyyy-MM-dd') });
      return;
    }
    onUpdate(goals.map((item) => item.id === goal.id
      ? { ...item, achieved: false, achievedAt: undefined, spentAtAchievement: undefined }
      : item));
  }

  function confirmAchievement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!achieving || !isValid(parseISO(achieving.date))) return;
    const { goal, date } = achieving;
    onUpdate(goals.map((item) => item.id === goal.id
      ? { ...item, achieved: true, achievedAt: date, spentAtAchievement: item.saved }
      : item));
    setAchieving(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    const target = Number(draft.target);
    const saved = Number(draft.saved);
    if (!name || !Number.isFinite(target) || target <= 0 || !Number.isFinite(saved) || saved < 0) return;
    if (draft.achievedAt && !isValid(parseISO(draft.achievedAt))) return;

    const fields = { name, target, saved };
    onUpdate(draft.id
      ? goals.map((goal) => goal.id === draft.id
        ? {
            ...goal,
            ...fields,
            achievedAt: goal.achieved ? draft.achievedAt || undefined : undefined,
            spentAtAchievement: goal.achieved ? goal.spentAtAchievement ?? goal.saved : undefined,
          }
        : goal)
      : [...goals, { id: uid(), ...fields }]);
    setDraft(null);
  }

  const input = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900';

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
          <section className="glass flex items-center justify-between gap-5 rounded-3xl px-5 py-4">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total savings target</h2>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{formatMoney(totalTarget)}</p>
              <p className="mt-1 text-sm text-slate-600">{formatMoney(totalSaved)} saved</p>
            </div>
            <ProgressCircle saved={totalSaved} target={totalTarget} accent={accent} />
          </section>
          <section className="glass flex items-center justify-between gap-5 rounded-3xl px-5 py-4">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Actual spent</h2>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{formatMoney(totalSpent)}</p>
              <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 text-sm tabular-nums text-slate-600">
                <dt>Target achieved</dt><dd className="text-right">{formatMoney(achievedTarget)}</dd>
                <dt>Actual spent</dt><dd className="text-right">{formatMoney(totalSpent)}</dd>
                <dt>Difference</dt>
                <dd className={`text-right font-semibold ${spentDifference > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {spentDifference > 0 ? '+' : spentDifference < 0 ? '−' : ''}{formatMoney(Math.abs(spentDifference))}
                </dd>
              </dl>
            </div>
            <div className="text-right tabular-nums">
              <p className={`text-lg font-bold ${spentDifference > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {spentDifference > 0 ? '+' : spentDifference < 0 ? '−' : ''}{formatMoney(Math.abs(spentDifference))}
              </p>
              <p className="text-xs text-slate-500">
                {spentDifference > 0 ? 'over target' : spentDifference < 0 ? 'under target' : 'on target'}
              </p>
            </div>
          </section>
        </div>
        <button onClick={() => setDraft({ name: '', target: '', saved: '0' })}
          className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm"
          style={{ background: accent }}>
          <Plus size={16} /> Add goal
        </button>
      </div>

      {goals.length === 0 ? (
        <p className="glass rounded-3xl p-5 text-sm text-slate-500">No savings goals yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {[...goals].sort((a, b) => Number(!!a.achieved) - Number(!!b.achieved)).map((goal) => (
            <li key={goal.id} className={`flex items-center gap-3 rounded-3xl p-4 sm:gap-4 ${
              goal.achieved ? 'border-2 border-emerald-400 bg-emerald-50 shadow-sm' : 'glass'
            }`}>
              <ProgressCircle saved={goal.saved} target={goal.target} accent={goal.achieved ? '#059669' : accent} />
              <div className="min-w-0 flex-1">
                {goal.achieved && (
                  <span role="status" className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white">
                    <Check size={14} aria-hidden="true" /> Achieved at {Math.round(goal.saved / goal.target * 100)}%
                  </span>
                )}
                <h3 className="break-words font-semibold text-slate-900">{goal.name}</h3>
                {goal.achieved && goal.achievedAt && (
                  <p className="mt-1 text-xs text-emerald-800">
                    Achieved on <time dateTime={goal.achievedAt}>{formatBillDate(goal.achievedAt, 'd MMM yyyy')}</time>
                  </p>
                )}
                <p className="mt-1 text-sm tabular-nums text-slate-600">
                  {formatMoney(goal.saved)} of {formatMoney(goal.target)} saved
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                <button type="button"
                  onClick={() => toggleAchievement(goal)}
                  className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                  aria-label={goal.achieved ? `Reopen ${goal.name}` : `Mark ${goal.name} as achieved`}>
                  {goal.achieved ? <Undo2 size={14} /> : <Check size={14} />}
                  {goal.achieved ? 'Reopen' : 'Achieve'}
                </button>
                <button onClick={() => {
                    const date = parseISO(goal.achievedAt ?? '');
                    setDraft({
                      id: goal.id,
                      name: goal.name,
                      target: String(goal.target),
                      saved: String(goal.saved),
                      achievedAt: goal.achieved ? (isValid(date) ? format(date, 'yyyy-MM-dd') : '') : undefined,
                    });
                  }}
                  className="rounded-lg p-2 text-slate-500 hover:bg-white" aria-label={`Edit ${goal.name}`} title="Edit goal">
                  <Pencil size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {achieving && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setAchieving(null)}>
          <form role="dialog" aria-modal="true" aria-labelledby="achieve-goal-title" onSubmit={confirmAchievement}
            onClick={(event) => event.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="achieve-goal-title" className="font-semibold text-slate-900">Achieve {achieving.goal.name}</h2>
              <button type="button" onClick={() => setAchieving(null)} aria-label="Close" className="rounded-lg p-1 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <label className="block text-xs text-slate-600">Date achieved
              <input className={input} type="date" value={achieving.date} required autoFocus
                onChange={(event) => setAchieving({ ...achieving, date: event.target.value })} />
            </label>
            <button type="submit" className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
              Mark achieved
            </button>
          </form>
        </div>
      )}

      {draft && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setDraft(null)}>
          <form role="dialog" aria-modal="true" aria-labelledby="savings-goal-title" onSubmit={submit}
            onClick={(event) => event.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="savings-goal-title" className="font-semibold text-slate-900">{draft.id ? 'Edit goal' : 'Add goal'}</h2>
              <button type="button" onClick={() => setDraft(null)} aria-label="Close" className="rounded-lg p-1 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <label className="block text-xs text-slate-600">Goal name
              <input className={input} value={draft.name} required autoFocus
                onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="block text-xs text-slate-600">Target amount
              <input className={input} type="number" min="0.01" step="0.01" value={draft.target} required
                onChange={(event) => setDraft({ ...draft, target: event.target.value })} />
            </label>
            <label className="block text-xs text-slate-600">Amount saved so far
              <input className={input} type="number" min="0" step="0.01" value={draft.saved} required
                onChange={(event) => setDraft({ ...draft, saved: event.target.value })} />
            </label>
            {draft.achievedAt !== undefined && (
              <label className="block text-xs text-slate-600">Achievement date
                <input className={input} type="date" value={draft.achievedAt}
                  onChange={(event) => setDraft({ ...draft, achievedAt: event.target.value })} />
              </label>
            )}
            <button type="submit" className="w-full rounded-xl py-2.5 text-sm font-semibold text-white" style={{ background: accent }}>
              {draft.id ? 'Save changes' : 'Add goal'}
            </button>
          </form>
        </div>
      )}
    </>
  );
}
