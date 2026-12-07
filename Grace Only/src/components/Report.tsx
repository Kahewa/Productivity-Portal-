/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import { format, isValid, parseISO, startOfToday } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type SavingsGoal, ThemeColor, UserData } from '../types';
import { THEMES } from '../theme';
import { type CompletionBucket, type ReportPeriod, buildReport, periodLabel, periodRange, shiftAnchor } from '../utils/report';
import { ComparisonChart } from './Dashboard';
import { BILL_KIND_LABELS, formatMoney, paymentsBetween } from '../utils/billing';

interface ReportProps {
  data: UserData;
  theme: ThemeColor;
}

type ReportViewPeriod = Exclude<ReportPeriod, 'week'>;

const COMPLETION_SERIES = [
  { key: 'tasks', label: 'Tasks', unit: 'tasks' },
  { key: 'habits', label: 'Habit check-ins', unit: 'habits' },
  { key: 'projectTasks', label: 'Project tasks', unit: 'project tasks' },
  { key: 'projectsFinished', label: 'Projects completed', unit: 'projects' },
] as const;

function CompletionChart({ buckets, period, anchor, theme }: {
  buckets: CompletionBucket[]; period: ReportViewPeriod; anchor: Date; theme: ThemeColor;
}) {
  const t = THEMES[theme] || Object.values(THEMES)[0];
  const colors = [t.accent, t.accentAlt, t.accentThird, '#94a3b8'];
  const series = COMPLETION_SERIES.map((item, i) => ({
    key: item.key,
    label: item.unit,
    legend: item.label,
    color: colors[i],
    values: buckets.map((b) => b[item.key]),
    total: buckets.reduce((sum, b) => sum + b[item.key], 0),
  }));
  const peak = Math.max(0, ...series.flatMap((s) => s.values));

  // Highlight today (or this month in the yearly view) when it falls inside the period shown.
  const today = startOfToday();
  const todayIndex = period === 'year'
    ? (today.getFullYear() === anchor.getFullYear() ? today.getMonth() : -1)
    : (today.getFullYear() === anchor.getFullYear() && today.getMonth() === anchor.getMonth() ? today.getDate() - 1 : -1);

  return (
    <section className="glass rounded-3xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h3 className="font-semibold text-slate-900">Completions over time</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Completed per {period === 'year' ? 'month' : 'day'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-500">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 rounded-full" style={{ background: s.color }} />
              {s.legend} <span className="font-semibold text-slate-700 tabular-nums">{s.total}</span>
            </span>
          ))}
        </div>
      </div>
      {peak === 0 && <p className="text-xs text-slate-400">Nothing completed in this period.</p>}
      <ComparisonChart
        series={series}
        todayIndex={todayIndex}
        labels={buckets.map((b) => b.label)}
        labelEvery={period === 'month' ? 5 : 1}
      />
    </section>
  );
}

function AchievedGoalsList({ entries, dateFmt }: {
  entries: { goal: SavingsGoal; date: Date | null }[];
  dateFmt: string;
}) {
  return (
    <ul className="divide-y divide-slate-200/60">
      {entries.map(({ goal, date }) => {
        const spent = goal.spentAtAchievement ?? goal.saved;
        return (
          <li key={goal.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2 text-sm">
            <span className="min-w-0 break-words text-slate-700">{goal.name}</span>
            <span className="flex flex-wrap items-baseline gap-x-2">
              {date && <span className="text-xs text-slate-500">{format(date, dateFmt)}</span>}
              <span className="font-semibold tabular-nums text-slate-800">{formatMoney(spent)}</span>
              <span className="text-xs text-slate-500">{Math.round(spent / goal.target * 100)}% of target</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function Report({ data, theme }: ReportProps) {
  const accent = (THEMES[theme] || Object.values(THEMES)[0]).accent;
  const [period, setPeriod] = useState<ReportViewPeriod>('month');
  const [anchor, setAnchor] = useState<Date>(startOfToday());

  const report = useMemo(() => buildReport(data, period, anchor), [data, period, anchor]);
  const dateFmt = period === 'year' ? 'MMM d' : 'EEE, MMM d';
  const paid = useMemo(() => {
    const { start, end } = periodRange(period, anchor);
    return paymentsBetween(data.bills, start, end);
  }, [data.bills, period, anchor]);
  const { achievedGoals, undatedGoals } = useMemo(() => {
    const { start, end } = periodRange(period, anchor);
    const entries = (data.savingsGoals ?? []).filter((goal) => goal.achieved).map((goal) => {
      const date = parseISO(goal.achievedAt ?? '');
      return { goal, date: isValid(date) ? date : null };
    });
    return {
      achievedGoals: entries
        .filter((entry): entry is { goal: SavingsGoal; date: Date } =>
          entry.date !== null && entry.date >= start && entry.date <= end)
        .sort((a, b) => b.date.getTime() - a.date.getTime()),
      undatedGoals: entries.filter(({ date }) => date === null),
    };
  }, [data.savingsGoals, period, anchor]);

  const paidTotal = paid.reduce((s, p) => s + p.amount, 0);
  const paidByMonth = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of paid) m.set(format(p.paidAt, 'MMMM'), (m.get(format(p.paidAt, 'MMMM')) ?? 0) + p.amount);
    return [...m.entries()];
  }, [paid]);

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-5 md:py-7 space-y-6 pb-28 md:pb-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight">Reports</h1>
            <p className="text-xs text-slate-500 mt-1">Completed work only</p>
          </div>
          <div className="glass flex p-1 rounded-xl">
            {(['month', 'year'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                  period === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {p === 'month' ? 'Monthly' : 'Yearly'}
              </button>
            ))}
          </div>
        </header>

        <div className="flex items-center justify-between glass rounded-2xl px-2 py-1.5">
          <button onClick={() => setAnchor(shiftAnchor(period, anchor, -1))} className="p-2 rounded-xl hover:bg-white/70" aria-label="Previous period">
            <ChevronLeft size={18} />
          </button>
          <button onClick={() => setAnchor(startOfToday())} className="text-sm font-semibold text-slate-800" title="Jump to current period">
            {periodLabel(period, anchor)}
          </button>
          <button onClick={() => setAnchor(shiftAnchor(period, anchor, 1))} className="p-2 rounded-xl hover:bg-white/70" aria-label="Next period">
            <ChevronRight size={18} />
          </button>
        </div>

        <CompletionChart buckets={report.buckets} period={period} anchor={anchor} theme={theme} />

        <div className="grid items-start gap-4 md:grid-cols-2">
          <section className="glass rounded-3xl p-5">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="font-semibold text-slate-900">Bills paid</h2>
              <span className="text-sm font-semibold tabular-nums" style={{ color: accent }}>
                {formatMoney(paidTotal)} · {paid.length} payment{paid.length === 1 ? '' : 's'}
              </span>
            </div>
            {period === 'year' && paidByMonth.length > 0 && (
              <ul className="divide-y divide-slate-200/60 mb-4">
                {paidByMonth.map(([month, total]) => (
                  <li key={month} className="py-2 flex justify-between text-sm">
                    <span className="text-slate-700">{month}</span>
                    <span className="font-semibold tabular-nums text-slate-800">{formatMoney(total)}</span>
                  </li>
                ))}
              </ul>
            )}
            {paid.length === 0 ? (
              <p className="text-xs text-slate-400">No bills paid in this period.</p>
            ) : (
              <ul className="divide-y divide-slate-200/60">
                {paid.map((p, i) => (
                  <li key={i} className="py-2 flex justify-between gap-3 text-sm">
                    <span className="text-slate-700 truncate">{p.name} <span className="text-slate-400">· {BILL_KIND_LABELS[p.kind]}</span></span>
                    <span className="shrink-0 flex gap-3 items-baseline">
                      <span className="text-xs text-slate-400">{format(p.paidAt, dateFmt)}</span>
                      <span className="font-semibold tabular-nums text-slate-800">{formatMoney(p.amount)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="glass min-w-0 rounded-3xl p-5">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="font-semibold text-slate-900">Goals achieved</h2>
              <span className="text-sm font-semibold tabular-nums" style={{ color: accent }}>{achievedGoals.length}</span>
            </div>
            {achievedGoals.length ? (
              <AchievedGoalsList entries={achievedGoals} dateFmt={dateFmt} />
            ) : (
              <p className="text-xs text-slate-500">No goals achieved in this period.</p>
            )}
            {undatedGoals.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-semibold text-slate-500">Goals with no recorded achievement date</h3>
                <AchievedGoalsList entries={undatedGoals} dateFmt={dateFmt} />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
