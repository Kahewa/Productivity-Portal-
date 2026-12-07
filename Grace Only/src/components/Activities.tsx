/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameDay,
  isSameMonth,
  addWeeks,
  addMonths,
  startOfToday,
  startOfDay,
  parseISO
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus, Trash2, Clock, X, FolderKanban, CalendarDays, ArrowRight, Palette, RefreshCw } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Activity, CalendarCategory, Project, ProjectStatus, ThemeColor } from '../types';
import CalendarCategories from './CalendarCategories';
import {
  CALENDAR_ACCOUNTS, calendarConfigured, prepareGoogleCalendar, readConnectedCalendars, saveConnectedCalendars,
  syncCalendar, type CalendarSlot,
} from '../services/calendarSync';
import { uid } from '../utils/billing';
import { THEMES, DEFAULT_THEME } from '../theme';
import { STATUS_META, dueLabel, getUrgency } from '../utils/projects';

interface ActivitiesProps {
  activities: Activity[];
  onUpdate: (activities: Activity[]) => void;
  customCategories: CalendarCategory[];
  onUpdateCategories: (categories: CalendarCategory[]) => void;
  highlightDate?: string | null;
  onClearHighlight?: () => void;
  theme?: ThemeColor;
  projects?: Project[];
  onOpenProjects?: () => void;
}

type ViewMode = 'week' | 'month';

const DEFAULT_CATEGORIES: CalendarCategory[] = [
  { id: 'general', label: 'General', color: '#64748b' },
  { id: 'personal', label: 'Personal', color: '#8b5cf6' },
  { id: 'work', label: 'Work / Career', color: '#0284c7' },
  { id: 'health', label: 'Health & Wellness', color: '#059669' },
  { id: 'study', label: 'Study & Learning', color: '#d97706' },
  { id: 'cancel', label: 'Cancel reminder', color: '#e11d48' },
];

function categoryStyle(category: CalendarCategory): React.CSSProperties {
  return {
    backgroundColor: `color-mix(in srgb, ${category.color} 14%, white)`,
    borderColor: `color-mix(in srgb, ${category.color} 35%, white)`,
  };
}

const HOUR_PX = 64;
const CALENDAR_SLOTS = Object.keys(CALENDAR_ACCOUNTS) as CalendarSlot[];

// --- Time helpers: event times are free text ("2:00 PM", "10:00 AM - 11:30 AM", "All Day") ---
function parseTimeRange(text: string): { start: number; end: number } | null {
  const matches = [...(text || '').matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi)].slice(0, 2);
  if (matches.length === 0) return null;
  const toMinutes = (m: RegExpMatchArray, fallbackMeridiem?: string) => {
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const meridiem = (m[3] || fallbackMeridiem || '').toLowerCase();
    if (h > 23 || min > 59) return null;
    if (meridiem === 'pm' && h < 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    return h * 60 + min;
  };
  const start = toMinutes(matches[0]);
  if (start === null) return null;
  let end = matches[1] ? toMinutes(matches[1], matches[0][3]) : null;
  if (end === null || end <= start) end = start + 60;
  return { start, end: Math.min(end, 24 * 60) };
}

function formatMinutes(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function inputToMinutes(value: string) {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

// --- Calendar item model ---
interface TimedEvent {
  activity: Activity;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

interface ProjectItem {
  id: string;
  project: Project;
  name: string;
  isDeadline: boolean;
  dueDate: string;
  status?: ProjectStatus;
  done: boolean;
}

/** Side-by-side lanes for overlapping events within one day. */
function layoutDay(events: { activity: Activity; start: number; end: number }[]): TimedEvent[] {
  const sorted = [...events].sort((a, b) => a.start - b.start || b.end - a.end);
  const result: TimedEvent[] = [];
  let cluster: TimedEvent[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    cluster.forEach((e) => (e.lanes = laneEnds.length));
    cluster = [];
    laneEnds = [];
  };
  sorted.forEach((ev) => {
    if (ev.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= ev.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(ev.end);
    } else {
      laneEnds[lane] = ev.end;
    }
    const placed = { ...ev, lane, lanes: 1 };
    cluster.push(placed);
    result.push(placed);
    clusterEnd = Math.max(clusterEnd, ev.end);
  });
  flush();
  return result;
}

export default function Activities({
  activities,
  onUpdate,
  customCategories,
  onUpdateCategories,
  highlightDate,
  onClearHighlight,
  theme = DEFAULT_THEME,
  projects = [],
  onOpenProjects
}: ActivitiesProps) {
  const today = startOfToday();
  const themeDef = THEMES[theme] || THEMES[DEFAULT_THEME];
  const categories = Array.from(new Map(
    [...DEFAULT_CATEGORIES, ...customCategories].map((category) => [category.id, category]),
  ).values());
  const categoryOf = (id?: string) => categories.find((category) => category.id === id) ?? DEFAULT_CATEGORIES[0];
  const eventCategories = categories.filter(({ id }) => id !== 'cancel');
  const [showCategories, setShowCategories] = useState(false);
  const [connectedCalendars, setConnectedCalendars] = useState(readConnectedCalendars);
  const [syncing, setSyncing] = useState<CalendarSlot | null>(null);
  const [syncNotice, setSyncNotice] = useState('');
  const importedEvents = useMemo(
    () => Object.values(connectedCalendars).flatMap((calendar) => calendar.events),
    [connectedCalendars],
  );
  const [view, setView] = useState<ViewMode>('month');
  const [anchor, setAnchor] = useState<Date>(today);
  const [now, setNow] = useState(() => new Date());
  const [detail, setDetail] = useState<Activity | null>(null);
  const importedDetail = importedEvents.find((event) => event.id === detail?.id);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', date: format(today, 'yyyy-MM-dd'), start: '', end: '', category: 'general' as Activity['category'] });
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (calendarConfigured('google-1')) prepareGoogleCalendar().catch(() => {});
  }, []);

  async function handleCalendarSync(slot: CalendarSlot) {
    setSyncing(slot);
    setSyncNotice('');
    try {
      const calendars = readConnectedCalendars();
      const calendar = await syncCalendar(slot, calendars);
      const updated = { ...readConnectedCalendars(), [slot]: calendar };
      saveConnectedCalendars(updated);
      setConnectedCalendars(updated);
      setSyncNotice(`Synced ${calendar.events.length} events from ${calendar.account}.`);
    } catch (error) {
      setSyncNotice(error instanceof Error ? error.message : 'Calendar sync failed. Try again.');
    } finally {
      setSyncing(null);
    }
  }

  // Jump to a date when redirected from elsewhere in the app
  useEffect(() => {
    if (!highlightDate) return;
    try {
      setAnchor(startOfDay(parseISO(highlightDate)));
      setView('week');
    } catch {
      // ignore invalid date
    }
  }, [highlightDate]);

  const days = useMemo(() => {
    if (view === 'week') return eachDayOfInterval({ start: startOfWeek(anchor), end: endOfWeek(anchor) });
    return eachDayOfInterval({ start: startOfWeek(startOfMonth(anchor)), end: endOfWeek(endOfMonth(anchor)) });
  }, [view, anchor]);

  const eventsOn = (d: Date) =>
    [...activities, ...importedEvents].filter((a) => {
      try {
        return isSameDay(parseISO(a.date), d);
      } catch {
        return false;
      }
    });

  const projectItemsOn = (d: Date): ProjectItem[] => {
    const items: ProjectItem[] = [];
    projects.forEach((p) => {
      const allDone = p.tasks.length > 0 && p.tasks.every((t) => t.status === 'complete');
      if (p.dueDate && isSameDay(parseISO(p.dueDate), d)) {
        items.push({ id: `p-${p.id}`, project: p, name: p.name, isDeadline: true, dueDate: p.dueDate, done: allDone });
      }
      p.tasks.forEach((t) => {
        if (t.dueDate && isSameDay(parseISO(t.dueDate), d)) {
          items.push({ id: `t-${t.id}`, project: p, name: t.name, isDeadline: false, dueDate: t.dueDate, status: t.status, done: t.status === 'complete' });
        }
      });
    });
    return items;
  };

  const splitDay = (d: Date) => {
    const timed: { activity: Activity; start: number; end: number }[] = [];
    const allDay: Activity[] = [];
    eventsOn(d).forEach((a) => {
      const range = parseTimeRange(a.time);
      if (range) timed.push({ activity: a, ...range });
      else allDay.push(a);
    });
    return { timed: layoutDay(timed), allDay, projectItems: projectItemsOn(d) };
  };

  const dayData = useMemo(() => days.map((d) => ({ date: d, ...splitDay(d) })), [days, activities, projects, importedEvents]);

  const showsToday = days.some((d) => isSameDay(d, today));

  // Visible hours stretch to fit the earliest / latest event (and the current time when today is shown)
  const { startHour, endHour } = useMemo(() => {
    let s = 7;
    let e = showsToday ? Math.max(21, now.getHours() + 1) : 21;
    dayData.forEach((d) =>
      d.timed.forEach((t) => {
        s = Math.min(s, Math.floor(t.start / 60));
        e = Math.max(e, Math.ceil(t.end / 60));
      })
    );
    return { startHour: Math.max(0, s), endHour: Math.min(24, e) };
  }, [dayData, showsToday, now]);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowVisible = showsToday && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;

  // Open the time grid at the first event (or an hour before now when today is shown) so nothing is hidden above
  useEffect(() => {
    if (view === 'month' || !scrollRef.current) return;
    const starts = dayData.flatMap((d) => d.timed.map((t) => t.start));
    const candidates = [...starts, ...(showsToday ? [nowMinutes] : [])];
    const focus = candidates.length ? Math.min(...candidates) : 8 * 60;
    scrollRef.current.scrollTop = Math.max(0, (focus / 60 - startHour - 1) * HOUR_PX);
  }, [view, anchor, startHour]);

  const step = (dir: 1 | -1) => {
    if (view === 'week') setAnchor(addWeeks(anchor, dir));
    else setAnchor(addMonths(anchor, dir));
    onClearHighlight?.();
  };

  const rangeLabel =
    view === 'week'
        ? `${format(days[0], 'MMM d')} – ${format(days[6], isSameMonth(days[0], days[6]) ? 'd' : 'MMM d')}`
        : format(anchor, 'MMMM yyyy');

  const openAdd = (date: Date, startMinutes?: number) => {
    const pad = (m: number) => `${Math.floor(m / 60).toString().padStart(2, '0')}:${(m % 60).toString().padStart(2, '0')}`;
    setForm({
      name: '',
      date: format(date, 'yyyy-MM-dd'),
      start: startMinutes !== undefined ? pad(startMinutes) : '',
      end: startMinutes !== undefined ? pad(Math.min(startMinutes + 60, 23 * 60 + 59)) : '',
      category: 'general'
    });
    setIsModalOpen(true);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    let time = 'All Day';
    if (form.start) {
      const s = inputToMinutes(form.start);
      time = formatMinutes(s);
      if (form.end && inputToMinutes(form.end) > s) time += ` - ${formatMinutes(inputToMinutes(form.end))}`;
    }
    const activity: Activity = {
      id: uid(),
      name: form.name.trim(),
      time,
      date: startOfDay(parseISO(form.date)).toISOString(),
      category: form.category
    };
    onUpdate([...activities, activity]);
    setIsModalOpen(false);
  };

  const handleDelete = (id: string) => {
    onUpdate(activities.filter((a) => a.id !== id));
    setDetail(null);
  };

  // --- Small renderers ---
  const ProjectChip = ({ item, compact = false }: { item: ProjectItem; compact?: boolean }) => {
    // Same thresholds as the project cards: due within 3 days or overdue = red, finished = green
    const urgency = getUrgency(item.dueDate, today, item.done);
    const tone = item.done
      ? 'bg-emerald-100/90 border-emerald-200 text-emerald-900'
      : urgency === 'overdue' || urgency === 'today' || urgency === 'soon'
        ? 'bg-rose-100/95 border-rose-300 text-rose-900'
        : 'bg-slate-100 border-slate-200 text-slate-800';
    return (
      <button
        onClick={() => onOpenProjects?.()}
        title={`${item.isDeadline ? 'Project deadline' : `Task in ${item.project.name}`}${item.status ? ` · ${STATUS_META[item.status].label}` : ''} · ${item.done ? 'Done' : dueLabel(item.dueDate, today)}`}
        className={`w-full text-left rounded-md border px-1.5 py-1 flex items-center gap-1.5 hover:brightness-[0.98] ${tone}`}
      >
        {item.isDeadline ? (
          <FolderKanban size={11} className="shrink-0" />
        ) : (
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_META[item.status || 'not_started'].dot}`} />
        )}
        <span className={`text-[10px] font-semibold truncate ${item.done ? 'line-through opacity-70' : ''}`}>
          {item.isDeadline ? `Due: ${item.name}` : item.name}
        </span>
        {!compact && !item.isDeadline && <span className="text-[9px] opacity-60 truncate hidden xl:inline">· {item.project.name}</span>}
      </button>
    );
  };

  const AllDayChip = ({ a }: { a: Activity }) => {
    const c = categoryOf(a.category);
    return (
      <button onClick={() => setDetail(a)} className="flex w-full items-center gap-1.5 rounded-md border px-1.5 py-1 text-left text-slate-900" style={categoryStyle(c)}>
        <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
        <span className="text-[10px] font-semibold truncate">{a.name}</span>
      </button>
    );
  };

  const legend = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
      {categories.map((c) => (
        <span key={c.id} className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
          {c.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5"><FolderKanban size={11} /> Project dates</span>
      <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-400" /> Due soon / overdue</span>
    </div>
  );

  // --- Time grid (day & week) ---
  const timeGrid = (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          {/* Day headers */}
          <div className="grid bg-slate-50/80" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}>
            <div className="flex flex-col items-center justify-end pb-1 text-[10px] font-semibold text-slate-400">
              <span>W{format(days[0], 'w')}</span>
            </div>
            {days.map((d) => {
              const isToday = isSameDay(d, today);
              return (
                <button
                  key={d.toISOString()}
                  onClick={() => openAdd(d)}
                  title="Add an event on this day"
                  aria-label={`Add event on ${format(d, 'EEEE, MMMM d')}`}
                  className="group flex flex-col items-center gap-1 border-l border-slate-200 py-3 hover:bg-slate-100 focus-visible:bg-slate-100"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">{format(d, 'EEE')}</span>
                  <span className={`grid size-9 place-items-center rounded-full text-lg font-semibold ${isToday ? 'accent-fill text-white' : 'text-slate-800'}`}>
                    {format(d, 'd')}
                  </span>
                </button>
              );
            })}
          </div>

          {/* All-day lane: projects & untimed events */}
          {dayData.some((d) => d.allDay.length + d.projectItems.length > 0) && (
            <div className="grid border-t border-slate-200" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))` }}>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400 text-center pt-1.5 leading-tight">All<br />day</div>
              {dayData.map((d) => (
                <div key={d.date.toISOString()} className="min-w-0 space-y-1 border-l border-slate-200 p-1">
                  {d.projectItems.map((p) => <ProjectChip key={p.id} item={p} compact={view === 'week'} />)}
                  {d.allDay.map((a) => <AllDayChip key={a.id} a={a} />)}
                </div>
              ))}
            </div>
          )}

          {/* Hours */}
          <div ref={scrollRef} className="relative max-h-[64vh] overflow-y-auto border-t border-slate-200">
            <div className="relative grid" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0, 1fr))`, height: hours.length * HOUR_PX }}>
              {/* Gutter */}
              <div className="relative">
                {hours.map((h) => (
                  <span key={h} className="absolute right-1 -translate-y-1/2 text-[10px] font-semibold text-slate-400" style={{ top: (h - startHour) * HOUR_PX }}>
                    {h === 0 ? '' : `${h.toString().padStart(2, '0')}:00`}
                  </span>
                ))}
              </div>

              {dayData.map((d) => {
                const isToday = isSameDay(d.date, today);
                return (
                  <div
                    key={d.date.toISOString()}
                    className={`relative border-l border-slate-200 ${isToday ? 'bg-slate-50/80' : 'bg-white'}`}
                    onDoubleClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const mins = startHour * 60 + Math.floor(((e.clientY - rect.top) / HOUR_PX) * 2) * 30;
                      openAdd(d.date, Math.min(mins, 23 * 60));
                    }}
                    title="Double-click to add an event"
                  >
                    {hours.map((h) => (
                      <div key={h} className="absolute inset-x-0 border-t border-slate-200/80" style={{ top: (h - startHour) * HOUR_PX }} />
                    ))}

                    {d.timed.map((t) => {
                      const c = categoryOf(t.activity.category);
                      const top = ((t.start - startHour * 60) / 60) * HOUR_PX;
                      const height = Math.max(30, ((t.end - t.start) / 60) * HOUR_PX - 4);
                      const width = 100 / t.lanes;
                      return (
                        <button
                          key={t.activity.id}
                          onClick={() => setDetail(t.activity)}
                          title={`${t.activity.name} · ${formatMinutes(t.start)} – ${formatMinutes(t.end)}`}
                          className="absolute overflow-hidden rounded-md border p-1.5 text-left text-slate-900 shadow-sm transition-shadow hover:z-10 hover:shadow-md"
                          style={{ ...categoryStyle(c), top: top + 2, height, left: `calc(${t.lane * width}% + 2px)`, width: `calc(${width}% - 4px)` }}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                            <p className="text-[11px] font-bold leading-tight truncate">{t.activity.name}</p>
                          </div>
                          {height > 44 && (
                            <p className="text-[10px] opacity-70 mt-1 truncate">{formatMinutes(t.start)} – {formatMinutes(t.end)}</p>
                          )}
                          {height > 70 && <p className="text-[9px] font-semibold opacity-60 mt-1 truncate">{c.label}</p>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}

              {/* Current time line across the visible days */}
              {nowVisible && (
                <div className="absolute inset-x-0 pointer-events-none z-20" style={{ top: ((nowMinutes - startHour * 60) / 60) * HOUR_PX }}>
                  <span className="absolute left-0 -translate-y-1/2 px-1.5 py-0.5 rounded-md text-[9px] font-bold text-white" style={{ background: themeDef.accent }}>
                    {format(now, 'HH:mm')}
                  </span>
                  <div className="ml-[52px] border-t-2" style={{ borderColor: themeDef.accent }} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // --- Month grid ---
  const monthGrid = (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="grid grid-cols-7 bg-slate-50">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-600 md:text-xs">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {dayData.map((d) => {
          const isToday = isSameDay(d.date, today);
          const inMonth = isSameMonth(d.date, anchor);
          const timedSorted = [...d.timed].sort((a, b) => a.start - b.start);
          const total = d.projectItems.length + d.allDay.length + timedSorted.length;
          const shown = 3;
          let used = 0;
          return (
            <div
              key={d.date.toISOString()}
              onClick={() => { setAnchor(d.date); setView('week'); }}
              className={`group flex min-h-24 min-w-0 cursor-pointer flex-col gap-1 border-t border-r border-slate-200 px-0.5 py-1 transition-colors nth-[7n]:border-r-0 md:min-h-[120px] md:p-2 ${
                inMonth ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/85 text-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-1 px-0.5">
                <button
                  type="button"
                  onClick={(event) => { event.stopPropagation(); setAnchor(d.date); setView('week'); }}
                  aria-label={`View week of ${format(d.date, 'EEEE, MMMM d')}`}
                  aria-current={isToday ? 'date' : undefined}
                  className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold md:size-8 ${isToday ? 'accent-fill text-white' : 'hover:bg-slate-100'}`}
                >
                  {format(d.date, 'd')}
                </button>
                <button type="button" onClick={(event) => { event.stopPropagation(); openAdd(d.date); }}
                  aria-label={`Add event on ${format(d.date, 'EEEE, MMMM d')}`}
                  className="hidden size-7 place-items-center rounded-full text-slate-500 opacity-0 hover:bg-slate-200 focus-visible:opacity-100 group-hover:opacity-100 md:grid">
                  <Plus size={14} />
                </button>
              </div>
              <div className="space-y-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                {d.projectItems.map((p) => (used++ < shown ? <ProjectChip key={p.id} item={p} compact /> : null))}
                {d.allDay.map((a) => (used++ < shown ? <AllDayChip key={a.id} a={a} /> : null))}
                {timedSorted.map((t) => {
                  if (used++ >= shown) return null;
                  const c = categoryOf(t.activity.category);
                  return (
                    <button key={t.activity.id} onClick={() => setDetail(t.activity)} className="flex w-full items-center gap-1.5 rounded-md border px-1.5 py-1 text-left text-slate-900" style={categoryStyle(c)}>
                      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                      <span className="text-[10px] font-semibold truncate"><span className="opacity-60 hidden md:inline">{formatMinutes(t.start).replace(':00', '')} </span>{t.activity.name}</span>
                    </button>
                  );
                })}
              </div>
              {total > shown && (
                <button type="button" onClick={(event) => { event.stopPropagation(); setAnchor(d.date); setView('week'); }}
                  className="self-start rounded px-0.5 text-left text-[10px] font-semibold text-slate-600 hover:bg-slate-100 md:px-1">
                  +{total - shown}<span className="hidden md:inline"> more</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const detailCategory = detail ? categoryOf(detail.category) : null;

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-5 md:py-7 space-y-5 pb-28 md:pb-10">
        <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-white text-slate-700 shadow-sm" style={{ color: themeDef.accent }}>
              <CalendarDays size={20} aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Calendar</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowCategories(true)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <Palette size={16} /> Categories
            </button>
          <button onClick={() => openAdd(view === 'week' ? (showsToday ? today : anchor) : (isSameMonth(today, anchor) ? today : startOfMonth(anchor)))}
            className="accent-fill flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">
            <Plus size={16} /> Add event
          </button>
          </div>
        </header>

        <section aria-labelledby="sync-accounts-title" className="space-y-2">
          <h2 id="sync-accounts-title" className="text-sm font-semibold text-slate-900">Sync accounts</h2>
          <div className="flex flex-wrap items-start gap-2">
            {CALENDAR_SLOTS.map((slot) => {
              const { provider, email } = CALENDAR_ACCOUNTS[slot];
              return (
              <div key={slot} className="min-w-0">
                <button type="button" onClick={() => handleCalendarSync(slot)}
                  disabled={syncing !== null || !calendarConfigured(slot)}
                  title={!calendarConfigured(slot) ? 'Calendar provider setup required' : undefined}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <RefreshCw size={13} className={syncing === slot ? 'animate-spin' : undefined} />
                  <span className="text-left">
                    <span className="block">{email}</span>
                    <span className="block font-normal text-slate-500">{provider}</span>
                  </span>
                </button>
              </div>
              );
            })}
          </div>
          {syncNotice && <p role="status" className="w-full text-sm text-slate-600">{syncNotice}</p>}
          {CALENDAR_SLOTS.some((slot) => !calendarConfigured(slot)) && (
            <p className="w-full text-xs text-slate-500">Calendar sync requires provider setup.</p>
          )}
        </section>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm md:px-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <button onClick={() => { setAnchor(today); onClearHighlight?.(); }}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                Today
              </button>
              <div className="flex">
                <button onClick={() => step(-1)} className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100" aria-label={`Previous ${view}`}>
                  <ChevronLeft size={18} />
                </button>
                <button onClick={() => step(1)} className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100" aria-label={`Next ${view}`}>
                  <ChevronRight size={18} />
                </button>
              </div>
              <h2 aria-live="polite" className="text-sm font-semibold text-slate-900 md:text-lg">{rangeLabel}</h2>
            </div>
            <div className="flex rounded-lg bg-slate-100 p-0.5" aria-label="Calendar view">
              {(['month', 'week'] as const).map((option) => (
                <button key={option} onClick={() => setView(option)} aria-pressed={view === option}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold capitalize md:px-3.5 ${
                    view === option ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}>
                  {option}
                </button>
              ))}
            </div>
          </div>

          {legend}

          {view === 'month' ? monthGrid : timeGrid}
        </div>

        {view === 'week' && (
          <p className="text-[11px] text-slate-400">Tip: double-click an empty slot to add an event at that time, or click a day header to add one that day. Click a project item to open Projects.</p>
        )}
      </div>

      {showCategories && (
        <CalendarCategories categories={categories} accent={themeDef.accent}
          onSave={(category) => {
            onUpdateCategories(customCategories.some(({ id }) => id === category.id)
              ? customCategories.map((item) => item.id === category.id ? category : item)
              : [...customCategories, category]);
          }}
          onClose={() => setShowCategories(false)} />
      )}

      {/* Event details */}
      <AnimatePresence>
        {detail && detailCategory && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-sm" onClick={() => setDetail(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-strong w-full max-w-sm rounded-3xl p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold text-slate-900" style={categoryStyle(detailCategory)}>
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: detailCategory.color }} />
                    {detailCategory.label}
                  </span>
                  <h3 className="text-lg font-semibold text-slate-900 mt-2">{detail.name}</h3>
                </div>
                <button onClick={() => setDetail(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70">
                  <X size={18} />
                </button>
              </div>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <p className="flex items-center gap-2"><CalendarDays size={15} className="text-slate-400" /> {format(parseISO(detail.date), 'EEEE, MMMM d, yyyy')}</p>
                <p className="flex items-center gap-2"><Clock size={15} className="text-slate-400" /> {detail.time}</p>
              </div>
              {!importedDetail && detail.category !== 'cancel' && (
                <label className="mt-4 flex items-center gap-3 text-sm text-slate-600">
                  Category
                  <select value={detailCategory.id} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    onChange={(event) => {
                      const category = event.target.value;
                      setDetail({ ...detail, category });
                      onUpdate(activities.map((activity) => activity.id === detail.id ? { ...activity, category } : activity));
                    }}>
                    {eventCategories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
              )}
              <div className="flex justify-between gap-2 mt-6">
                {importedDetail ? (
                  <span className="self-center text-xs text-slate-500">Synced event</span>
                ) : (
                  <button onClick={() => handleDelete(detail.id)}
                    className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50">
                    <Trash2 size={14} /> Delete
                  </button>
                )}
                <button
                  onClick={() => { setAnchor(startOfDay(parseISO(detail.date))); setView('week'); setDetail(null); }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white/80 hover:bg-white flex items-center gap-1.5"
                >
                  View week <ArrowRight size={13} />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Event */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-sm" onClick={() => setIsModalOpen(false)}>
            <motion.form
              onSubmit={handleAdd}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="glass-strong w-full max-w-sm rounded-3xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900">Add event</h3>
                <button type="button" onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70">
                  <X size={18} />
                </button>
              </div>

              <input
                autoFocus
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Doctor appointment, Exam, Birthday"
                className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200/70 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Date</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200/70 text-sm text-slate-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Start</label>
                  <input
                    type="time"
                    value={form.start}
                    onChange={(e) => setForm({ ...form, start: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200/70 text-sm text-slate-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">End</label>
                  <input
                    type="time"
                    value={form.end}
                    disabled={!form.start}
                    onChange={(e) => setForm({ ...form, end: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200/70 text-sm text-slate-700 focus:outline-none disabled:opacity-50"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400 -mt-2">Leave the start empty for an all-day event.</p>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Category</label>
                <div className="flex flex-wrap gap-1.5">
                  {eventCategories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setForm({ ...form, category: c.id })}
                      aria-pressed={form.category === c.id}
                      style={categoryStyle(c)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 transition-all ${
                        form.category === c.id ? 'ring-2 ring-slate-900/70' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <button type="submit" className="accent-fill w-full py-3 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-1.5">
                <Plus size={16} /> Add event
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
