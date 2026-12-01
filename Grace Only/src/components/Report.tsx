/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react';
import { useMemo, useState } from 'react';
import { format, startOfToday } from 'date-fns';
import { ChevronLeft, ChevronRight, CheckSquare, Repeat, FolderKanban, Trophy } from 'lucide-react';
import { ThemeColor, UserData } from '../types';
import { THEMES } from '../theme';
import { ReportPeriod, buildReport, periodLabel, shiftAnchor } from '../utils/report';

interface ReportProps {
  data: UserData;
  theme: ThemeColor;
}

function Stat({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: number; accent: string }) {
  return (
    <div className="glass rounded-3xl p-4">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <span style={{ color: accent }}>{icon}</span>{label}
      </div>
      <p className="text-3xl font-bold text-slate-900 mt-2 tabular-nums">{value}</p>
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  return (
    <section className="glass rounded-3xl p-5">
      <h2 className="font-semibold text-slate-900 mb-3">{title}</h2>
      {empty ? <p className="text-xs text-slate-400">Nothing completed in this period.</p> : <ul className="divide-y divide-slate-200/60">{children}</ul>}
    </section>
  );
}

export default function Report({ data, theme }: ReportProps) {
  const accent = (THEMES[theme] || Object.values(THEMES)[0]).accent;
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const [anchor, setAnchor] = useState<Date>(startOfToday());

  const report = useMemo(() => buildReport(data, period, anchor), [data, period, anchor]);
  const max = Math.max(1, ...report.buckets.map((b) => b.count));
  const dateFmt = period === 'year' ? 'MMM d' : 'EEE, MMM d';

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-5 md:py-7 space-y-6 pb-28 md:pb-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight">Reports</h1>
            <p className="text-xs text-slate-500 mt-1">Completed work only</p>
          </div>
          <div className="glass flex p-1 rounded-xl">
            {(['week', 'month', 'year'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                  period === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {p === 'week' ? 'Weekly' : p === 'month' ? 'Monthly' : 'Yearly'}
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

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat icon={<CheckSquare size={14} />} label="Tasks" value={report.tasks.length} accent={accent} />
          <Stat icon={<Repeat size={14} />} label="Habit check-ins" value={report.habitCheckIns} accent={accent} />
          <Stat icon={<FolderKanban size={14} />} label="Project tasks" value={report.projectTasks.length} accent={accent} />
          <Stat icon={<Trophy size={14} />} label="Projects done" value={report.projectsFinished.length} accent={accent} />
        </div>

        <section className="glass rounded-3xl p-5">
          <h2 className="font-semibold text-slate-900 mb-4">Completions over time</h2>
          <div className="flex items-end gap-1 h-32">
            {report.buckets.map((b, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${b.label}: ${b.count}`}>
                <div className="w-full rounded-t-md" style={{ height: `${(b.count / max) * 100}%`, minHeight: b.count ? 4 : 1, background: b.count ? accent : '#e2e8f0' }} />
                {(period !== 'month' || i % 5 === 0) && <span className="text-[9px] text-slate-400 truncate">{b.label}</span>}
              </div>
            ))}
          </div>
        </section>

        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Habits" empty={report.habits.length === 0}>
            {report.habits.map((h) => (
              <li key={h.name} className="py-2 flex justify-between text-sm">
                <span className="text-slate-700">{h.name}</span>
                <span className="font-semibold tabular-nums" style={{ color: accent }}>{h.count}×</span>
              </li>
            ))}
          </Section>

          <Section title="Projects completed" empty={report.projectsFinished.length === 0}>
            {report.projectsFinished.map((p, i) => (
              <li key={i} className="py-2 flex justify-between text-sm">
                <span className="text-slate-700">{p.name}</span>
                <span className="text-xs text-slate-400">{format(p.date, dateFmt)}</span>
              </li>
            ))}
          </Section>

          <Section title="Tasks" empty={report.tasks.length === 0}>
            {report.tasks.map((t, i) => (
              <li key={i} className="py-2 flex justify-between gap-3 text-sm">
                <span className="text-slate-700 truncate">{t.name}</span>
                <span className="text-xs text-slate-400 shrink-0">{format(t.date, dateFmt)}</span>
              </li>
            ))}
          </Section>

          <Section title="Project tasks" empty={report.projectTasks.length === 0}>
            {report.projectTasks.map((t, i) => (
              <li key={i} className="py-2 flex justify-between gap-3 text-sm">
                <span className="text-slate-700 truncate">{t.name} <span className="text-slate-400">· {t.project}</span></span>
                <span className="text-xs text-slate-400 shrink-0">{format(t.date, dateFmt)}</span>
              </li>
            ))}
          </Section>
        </div>
      </div>
    </div>
  );
}
