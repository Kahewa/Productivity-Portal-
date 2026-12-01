/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react';
import { useMemo, useState } from 'react';
import { format, parseISO, startOfWeek, endOfWeek, startOfMonth, endOfMonth, max, min } from 'date-fns';
import { Plus, X, Trash2, ChevronRight, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { MeetingNote, UserData } from '../types';

interface MeetingNotesProps {
  data: UserData;
  onUpdate: (data: UserData) => void;
}

interface DayGroup { key: string; date: Date; notes: MeetingNote[] }
interface WeekGroup { key: string; label: string; days: DayGroup[]; count: number }
interface MonthGroup { key: string; label: string; weeks: WeekGroup[]; count: number }

/** Month → week (Sun–Sat, clipped to the month) → day → notes, all newest first. */
function groupNotes(notes: MeetingNote[]): MonthGroup[] {
  const sorted = [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const months: MonthGroup[] = [];
  for (const note of sorted) {
    const d = parseISO(note.createdAt);
    const mKey = format(d, 'yyyy-MM');
    let month = months[months.length - 1];
    if (!month || month.key !== mKey) {
      month = { key: mKey, label: format(d, 'MMMM yyyy'), weeks: [], count: 0 };
      months.push(month);
    }
    const wStart = max([startOfWeek(d), startOfMonth(d)]);
    const wEnd = min([endOfWeek(d), endOfMonth(d)]);
    const wKey = format(wStart, 'yyyy-MM-dd');
    let week = month.weeks[month.weeks.length - 1];
    if (!week || week.key !== wKey) {
      const label = format(wStart, 'd') === format(wEnd, 'd')
        ? format(wStart, 'MMM d')
        : `${format(wStart, 'MMM d')} – ${format(wEnd, 'd')}`;
      week = { key: wKey, label, days: [], count: 0 };
      month.weeks.push(week);
    }
    const dKey = format(d, 'yyyy-MM-dd');
    let day = week.days[week.days.length - 1];
    if (!day || day.key !== dKey) {
      day = { key: dKey, date: d, notes: [] };
      week.days.push(day);
    }
    day.notes.push(note);
    week.count++;
    month.count++;
  }
  return months;
}

function Disclosure({
  open, onToggle, title, count, level, children
}: {
  open: boolean; onToggle: () => void; title: string; count: number; level: 0 | 1 | 2; children: React.ReactNode;
}) {
  const styles = [
    'text-base font-semibold text-slate-900 py-3 px-4',
    'text-sm font-semibold text-slate-700 py-2.5 px-3',
    'text-[13px] font-medium text-slate-600 py-2 px-3',
  ][level];
  return (
    <div className={level === 0 ? 'glass rounded-3xl overflow-hidden' : ''}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className={`w-full flex items-center gap-2 rounded-xl hover:bg-white/50 transition-colors ${styles}`}
      >
        <ChevronRight size={level === 0 ? 18 : 15} className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="flex-1 text-left">{title}</span>
        <span className="text-[11px] font-medium text-slate-400">{count} note{count === 1 ? '' : 's'}</span>
      </button>
      {open && <div className={level === 0 ? 'px-3 pb-3' : 'pl-5'}>{children}</div>}
    </div>
  );
}

export default function MeetingNotes({ data, onUpdate }: MeetingNotesProps) {
  const notes = data.notes || [];
  const groups = useMemo(() => groupNotes(notes), [notes]);

  // Open/closed state per group key; the newest month, week and day start open.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const newest = groups[0];
  const isOpen = (key: string) =>
    toggled[key] ?? (key === newest?.key || key === `w${newest?.weeks[0]?.key}` || key === `d${newest?.weeks[0]?.days[0]?.key}`);
  const toggle = (key: string) => setToggled((t) => ({ ...t, [key]: !isOpen(key) }));

  const [editing, setEditing] = useState<string | null>(null); // note id, 'new', or null
  const [form, setForm] = useState({ title: '', body: '' });
  const editingNote = notes.find((n) => n.id === editing);

  const openNew = () => { setForm({ title: '', body: '' }); setEditing('new'); };
  const openNote = (n: MeetingNote) => { setForm({ title: n.title, body: n.body }); setEditing(n.id); };
  const close = () => setEditing(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) return;
    const now = new Date().toISOString();
    const next = editing === 'new'
      ? [{ id: crypto.randomUUID(), title, body: form.body, createdAt: now }, ...notes]
      : notes.map((n) => (n.id === editing ? { ...n, title, body: form.body, updatedAt: now } : n));
    onUpdate({ ...data, notes: next });
    close();
  };

  const remove = (id: string) => {
    if (!window.confirm('Delete this note?')) return;
    onUpdate({ ...data, notes: notes.filter((n) => n.id !== id) });
    close();
  };

  const panelDate = editingNote ? parseISO(editingNote.createdAt) : new Date();

  return (
    <div className="h-full w-full flex overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 md:px-8 py-5 md:py-7 space-y-6 pb-28 md:pb-10">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight">Meeting Notes</h1>
              <p className="text-xs text-slate-500 mt-1">{notes.length} note{notes.length === 1 ? '' : 's'}</p>
            </div>
            <button onClick={openNew} className="accent-fill flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-semibold">
              <Plus size={16} /> Add Notes
            </button>
          </header>

          {groups.length === 0 ? (
            <div className="glass rounded-3xl p-10 text-center text-slate-500 text-sm">
              No notes yet. Click <span className="font-semibold">Add Notes</span> to write your first one.
            </div>
          ) : (
            <div className="space-y-3">
              {groups.map((m) => (
                <Disclosure key={m.key} level={0} title={m.label} count={m.count} open={isOpen(m.key)} onToggle={() => toggle(m.key)}>
                  {m.weeks.map((w) => (
                    <Disclosure key={w.key} level={1} title={`Week of ${w.label}`} count={w.count} open={isOpen(`w${w.key}`)} onToggle={() => toggle(`w${w.key}`)}>
                      {w.days.map((d) => (
                        <Disclosure key={d.key} level={2} title={format(d.date, 'EEEE, MMM d')} count={d.notes.length} open={isOpen(`d${d.key}`)} onToggle={() => toggle(`d${d.key}`)}>
                          <ul className="pl-5 py-1 space-y-1.5">
                            {d.notes.map((n) => (
                              <li key={n.id}>
                                <button
                                  onClick={() => openNote(n)}
                                  className={`w-full text-left flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-white/60 hover:bg-white transition-colors ${editing === n.id ? 'ring-2 ring-[var(--accent)]' : ''}`}
                                >
                                  <FileText size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-baseline justify-between gap-2">
                                      <span className="font-semibold text-sm text-slate-900 truncate">{n.title}</span>
                                      <span className="text-[11px] text-slate-400 shrink-0">{format(parseISO(n.createdAt), 'h:mm a')}</span>
                                    </span>
                                    {n.body && <span className="block text-xs text-slate-500 line-clamp-2 mt-0.5 whitespace-pre-line">{n.body}</span>}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </Disclosure>
                      ))}
                    </Disclosure>
                  ))}
                </Disclosure>
              ))}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {editing && (
          <motion.form
            key="panel"
            onSubmit={save}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.2 }}
            className="fixed md:static inset-0 md:inset-auto z-[60] w-full md:w-[420px] shrink-0 flex flex-col bg-white md:bg-white/80 md:backdrop-blur-xl md:border-l md:border-white/70 shadow-2xl md:shadow-none"
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <div>
                <h2 className="font-semibold text-slate-900">{editing === 'new' ? 'New notes' : 'Meeting notes'}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{format(panelDate, "EEEE, MMMM d, yyyy '·' h:mm a")}</p>
              </div>
              <button type="button" onClick={close} className="text-slate-400 hover:text-slate-700" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="flex-1 flex flex-col gap-3 px-5 pb-5 min-h-0">
              <input
                autoFocus
                required
                placeholder="Title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold outline-none focus:border-slate-400 bg-white"
              />
              <textarea
                placeholder="Write your meeting notes…"
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className="flex-1 min-h-[200px] w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm leading-relaxed outline-none focus:border-slate-400 resize-none bg-white"
              />
              <div className="flex gap-2">
                {editing !== 'new' && (
                  <button type="button" onClick={() => remove(editing)} className="px-3 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50" aria-label="Delete note">
                    <Trash2 size={16} />
                  </button>
                )}
                <button type="submit" className="accent-fill flex-1 py-2.5 rounded-xl text-white text-sm font-semibold">Save</button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
