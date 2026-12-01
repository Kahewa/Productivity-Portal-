/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDays, addMonths, addWeeks, addYears, endOfMonth, endOfWeek, endOfYear, format,
  isValid, isWithinInterval, parseISO, startOfMonth, startOfToday, startOfWeek, startOfYear
} from 'date-fns';
import { DayOfWeek, UserData, WeekRecord } from '../types';

export const DAYS: DayOfWeek[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type ReportPeriod = 'week' | 'month' | 'year';

/** Completed-only snapshot of the current week's tasks and habits. */
export function snapshotWeek(data: UserData): WeekRecord {
  const base = data.lastResetDate ? parseISO(data.lastResetDate) : startOfToday();
  const weekStart = startOfWeek(isValid(base) ? base : startOfToday());
  return {
    weekStart: format(weekStart, 'yyyy-MM-dd'),
    tasks: DAYS.flatMap((day) =>
      (data.weeklySchedule?.[day]?.tasks || []).filter((t) => t.completed).map(({ name, completedAt }) => ({ name, day, completedAt: completedAt ?? null }))
    ),
    habits: (data.habits || [])
      .map((h) => ({ name: h.name, days: DAYS.filter((d) => h.completed?.[d]) }))
      .filter((h) => h.days.length > 0)
  };
}

export function periodRange(period: ReportPeriod, anchor: Date) {
  if (period === 'week') return { start: startOfWeek(anchor), end: endOfWeek(anchor) };
  if (period === 'month') return { start: startOfMonth(anchor), end: endOfMonth(anchor) };
  return { start: startOfYear(anchor), end: endOfYear(anchor) };
}

export function shiftAnchor(period: ReportPeriod, anchor: Date, dir: 1 | -1) {
  if (period === 'week') return addWeeks(anchor, dir);
  if (period === 'month') return addMonths(anchor, dir);
  return addYears(anchor, dir);
}

export function periodLabel(period: ReportPeriod, anchor: Date) {
  const { start, end } = periodRange(period, anchor);
  if (period === 'week') return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`;
  if (period === 'month') return format(start, 'MMMM yyyy');
  return format(start, 'yyyy');
}

export interface CompletedItem { name: string; date: Date }

export interface Report {
  tasks: CompletedItem[];
  habits: { name: string; count: number }[];
  habitCheckIns: number;
  projectTasks: (CompletedItem & { project: string })[];
  projectsFinished: CompletedItem[];
  /** Completions per bucket: days for week, days for month, months for year. */
  buckets: { label: string; count: number }[];
}

export function buildReport(data: UserData, period: ReportPeriod, anchor: Date): Report {
  const range = periodRange(period, anchor);
  const inRange = (d: Date) => isWithinInterval(d, range);

  // Saved history plus the live current week (replacing any same-week record).
  const live = snapshotWeek(data);
  const weeks = [...(data.history || []).filter((w) => w.weekStart !== live.weekStart), live];

  const tasks: CompletedItem[] = [];
  const habitMap = new Map<string, number>();
  const habitDates: Date[] = [];

  for (const week of weeks) {
    const ws = parseISO(week.weekStart);
    if (!isValid(ws)) continue;
    const dateOf = (day: DayOfWeek) => addDays(ws, DAYS.indexOf(day));
    for (const t of week.tasks) {
      const completion = t.completedAt ? parseISO(t.completedAt) : null;
      const date = completion && isValid(completion) ? completion : dateOf(t.day);
      if (inRange(date)) tasks.push({ name: t.name, date });
    }
    for (const h of week.habits) {
      for (const day of h.days) {
        const date = dateOf(day);
        if (!inRange(date)) continue;
        habitMap.set(h.name, (habitMap.get(h.name) || 0) + 1);
        habitDates.push(date);
      }
    }
  }

  const projectTasks: Report['projectTasks'] = [];
  const projectsFinished: CompletedItem[] = [];
  for (const p of data.projects || []) {
    const doneDates: Date[] = [];
    for (const t of p.tasks) {
      if (t.status !== 'complete' || !t.completedAt) continue;
      const date = parseISO(t.completedAt);
      if (!isValid(date)) continue;
      doneDates.push(date);
      if (inRange(date)) projectTasks.push({ name: t.name, project: p.name, date });
    }
    // A project counts as finished in the period its last task was completed.
    if (p.tasks.length > 0 && doneDates.length === p.tasks.length) {
      const finished = new Date(Math.max(...doneDates.map((d) => d.getTime())));
      if (inRange(finished)) projectsFinished.push({ name: p.name, date: finished });
    }
  }

  const all = [...tasks.map((t) => t.date), ...habitDates, ...projectTasks.map((t) => t.date)];
  let buckets: Report['buckets'];
  if (period === 'year') {
    buckets = Array.from({ length: 12 }, (_, m) => ({
      label: format(new Date(range.start.getFullYear(), m, 1), 'MMM'),
      count: all.filter((d) => d.getMonth() === m).length
    }));
  } else {
    const days: Date[] = [];
    for (let d = range.start; d <= range.end; d = addDays(d, 1)) days.push(d);
    buckets = days.map((d) => ({
      label: period === 'week' ? format(d, 'EEE') : format(d, 'd'),
      count: all.filter((x) => format(x, 'yyyy-MM-dd') === format(d, 'yyyy-MM-dd')).length
    }));
  }

  const byDate = (a: CompletedItem, b: CompletedItem) => b.date.getTime() - a.date.getTime();
  return {
    tasks: tasks.sort(byDate),
    habits: [...habitMap].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    habitCheckIns: habitDates.length,
    projectTasks: projectTasks.sort(byDate),
    projectsFinished: projectsFinished.sort(byDate),
    buckets
  };
}
