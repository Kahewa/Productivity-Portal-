/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { addDays, format, startOfWeek } from 'date-fns';
import { CalendarDays, Check, CheckSquare, ChevronDown, Clock, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { UserData, DayOfWeek, DayData, Habit, Task, ClassEvent, ThemeColor } from '../types';
import { toggleTaskCompletion } from '../utils/tasks';
import { THEMES, DEFAULT_THEME } from '../theme';

interface TaskTrackerProps {
  data: UserData;
  onUpdate: (newData: UserData) => void;
  theme?: ThemeColor;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const FILTERS = ['All', 'Open', 'Done'] as const;
const EMPTY_DAY: DayData = { tasks: [], classes: [] };

type Editor =
  | { kind: 'habit'; item?: Habit }
  | { kind: 'task'; day: DayOfWeek; item?: Task }
  | { kind: 'block'; day: DayOfWeek; item?: ClassEvent };

const fieldClass = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900';
const buttonClass = 'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 font-semibold';
const secondaryButton = `${buttonClass} border-slate-200 bg-white text-slate-800 hover:bg-slate-50`;
const habitRow = 'grid grid-cols-[minmax(0,1fr)_repeat(7,minmax(0,1.5rem))] items-center gap-px px-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(7,minmax(0,1.75rem))]';
const panelClass = 'min-w-0 rounded-3xl border border-white bg-white/80 p-4 shadow-sm sm:p-6';

function ItemActions({ name, onEdit, onDelete, compact = false }: {
  name: string;
  onEdit: () => void;
  onDelete: () => void;
  compact?: boolean;
}) {
  const sizeClass = compact ? 'size-6' : 'size-9';
  const iconSize = compact ? 12 : 15;
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" onClick={onEdit} aria-label={`Edit ${name}`} title={`Edit ${name}`} className={`${sizeClass} grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100`}>
        <Pencil size={iconSize} />
      </button>
      <button type="button" onClick={onDelete} aria-label={`Delete ${name}`} title={`Delete ${name}`} className={`${sizeClass} grid place-items-center rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700`}>
        <Trash2 size={iconSize} />
      </button>
    </div>
  );
}

export default function TaskTracker({ data, onUpdate, theme = DEFAULT_THEME }: TaskTrackerProps) {
  const today = new Date();
  const todayName = DAYS[today.getDay()];
  const weekStart = startOfWeek(today, { weekStartsOn: 0 });
  const weekEnd = addDays(weekStart, 6);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek | null>(null);
  const [showWeek, setShowWeek] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [editor, setEditor] = useState<Editor | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const themeDef = THEMES[theme] || THEMES[DEFAULT_THEME];
  const primaryButton = `${buttonClass} ${themeDef.bgLight} ${themeDef.borderLight} ${themeDef.primaryText} hover:brightness-95`;
  const habits = data.habits || [];
  const activeDay = selectedDay ?? todayName;
  const week = DAYS.map((day, index) => {
    const date = addDays(weekStart, index);
    const { tasks = [], classes = [] } = data.weeklySchedule[day] ?? EMPTY_DAY;
    return { day, date, tasks, classes, open: tasks.filter((task) => !task.completed).length };
  });
  const dayPlan = week.find(({ day }) => day === activeDay)!;
  const visibleDays = showWeek ? week : [dayPlan];
  const scopedTasks = visibleDays.flatMap(({ tasks }) => tasks);
  const tasksDone = scopedTasks.filter(({ completed }) => completed).length;
  const taskGroups = visibleDays.map(({ day, date, tasks }) => ({
    day,
    date,
    tasks: tasks
      .filter(({ completed }) => filter === 'All' || completed === (filter === 'Done'))
      .sort((a, b) => Number(a.completed) - Number(b.completed))
  })).filter(({ tasks }) => tasks.length > 0);
  const blockGroups = visibleDays.filter(({ classes }) => classes.length > 0);
  const habitsToday = habits.filter(({ completed }) => completed?.[todayName]).length;
  const checkIns = habits.reduce((sum, { completed }) => sum + DAYS.filter((day) => completed?.[day]).length, 0);
  const habitSlots = habits.length * DAYS.length;

  useEffect(() => {
    if (editor && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [editor]);

  const updateDay = (day: DayOfWeek, update: (schedule: DayData) => DayData) => {
    onUpdate({
      ...data,
      weeklySchedule: {
        ...data.weeklySchedule,
        [day]: update({ ...EMPTY_DAY, ...data.weeklySchedule[day] })
      }
    });
  };

  const toggleHabit = (id: string, day: DayOfWeek) => {
    onUpdate({
      ...data,
      habits: habits.map((habit) => habit.id === id
        ? { ...habit, completed: { ...habit.completed, [day]: !habit.completed?.[day] } }
        : habit)
    });
  };

  const saveItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();
    if (!name) {
      const input = event.currentTarget.elements.namedItem('name') as HTMLInputElement;
      input.setCustomValidity('Enter a name.');
      input.reportValidity();
      return;
    }

    const id = editor.item?.id ?? crypto.randomUUID();
    if (editor.kind === 'habit') {
      const newHabit = { id, name, completed: { Sun: false, Mon: false, Tue: false, Wed: false, Thu: false, Fri: false, Sat: false } };
      onUpdate({
        ...data,
        habits: editor.item ? habits.map((habit) => habit.id === id ? { ...habit, name } : habit) : [...habits, newHabit]
      });
    } else if (editor.kind === 'task') {
      const day = editor.item ? editor.day : fields.get('day') as DayOfWeek;
      updateDay(day, (plan) => ({
        ...plan,
        tasks: editor.item ? plan.tasks.map((task) => task.id === id ? { ...task, name } : task) : [...plan.tasks, { id, name, completed: false }]
      }));
      if (!editor.item) {
        setSelectedDay(day);
        if (filter === 'Done') setFilter('All');
      }
    } else {
      const time = String(fields.get('time') ?? '').trim();
      const block: ClassEvent = time ? { id, name, time } : { id, name };
      const day = editor.item ? editor.day : fields.get('day') as DayOfWeek;
      updateDay(day, (plan) => ({
        ...plan,
        classes: editor.item ? plan.classes.map((item) => item.id === id ? block : item) : [...plan.classes, block]
      }));
      if (!editor.item) setSelectedDay(day);
    }
    dialogRef.current?.close();
  };

  const editorLabel = editor?.kind === 'block' ? 'time block' : editor?.kind;

  return (
    <div className="h-full w-full overflow-y-auto text-[11px]">
      <div className="mx-auto max-w-6xl space-y-3 px-4 pb-28 pt-5 sm:px-6 md:pb-10 md:pt-7 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight">Habits &amp; Schedule</h1>
          <p className="flex items-center gap-2 font-medium text-slate-600">
            <CalendarDays size={16} aria-hidden="true" />
            {format(weekStart, 'MMM d')} – {format(weekEnd, 'MMM d, yyyy')}
          </p>
        </header>

        <section aria-label="Schedule view" className="rounded-2xl border border-white bg-white/80 p-3 shadow-sm sm:px-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-slate-900">Weekly schedule</h2>
            <button
              type="button"
              aria-pressed={showWeek}
              onClick={() => setShowWeek(!showWeek)}
              className={showWeek ? primaryButton : secondaryButton}
            >
              Full week
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label="Choose a day">
            {week.map(({ day, date, open }) => {
              const selected = !showWeek && day === activeDay;
              const isToday = day === todayName;
              return (
                <button
                  type="button"
                  key={day}
                  aria-pressed={selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${format(date, 'EEEE, MMMM d')}, ${open} open ${open === 1 ? 'task' : 'tasks'}`}
                  onClick={() => { setSelectedDay(day); setShowWeek(false); }}
                  className={`min-w-0 rounded-xl border py-1.5 text-center transition-colors ${selected ? `${themeDef.bgLight} ${themeDef.borderLight} ${themeDef.primaryText} ring-1 ring-current` : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                >
                  <span className="block font-semibold">{day}</span>
                  <span className="block font-bold leading-4 tabular-nums">{format(date, 'd')}</span>
                  <span className="hidden sm:block">{isToday ? 'Today' : `${open} open`}</span>
                  <span className={`mx-auto mt-1 block size-1.5 rounded-full sm:hidden ${isToday ? 'bg-current' : 'bg-transparent'}`} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <section aria-labelledby="planner-habits" className="min-w-0 rounded-2xl border border-white bg-white/90 p-2.5 shadow-sm lg:sticky lg:top-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div>
                <h2 id="planner-habits" className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-900">
                  <Sparkles size={15} className={themeDef.primaryText} aria-hidden="true" /> Habit tracker
                </h2>
                <p className="text-slate-600">{habitsToday}/{habits.length} today · {checkIns}/{habitSlots} this week</p>
              </div>
              <button type="button" onClick={() => setEditor({ kind: 'habit' })}
                className={`inline-flex min-h-7 items-center gap-1 rounded-lg border px-2 font-semibold ${themeDef.bgLight} ${themeDef.borderLight} ${themeDef.primaryText}`}>
                <Plus size={13} aria-hidden="true" /> Add habit
              </button>
            </div>

            {habitSlots > 0 ? (
              <div className="mt-2 max-h-48 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-white lg:max-h-[max(12rem,calc(100dvh-19rem))]"
                role="region" aria-label="Weekly habit check-ins list" tabIndex={0}>
                <div className={`${habitRow} sticky top-0 z-10 bg-slate-50 py-1 font-semibold text-slate-600`} aria-hidden="true">
                  <span>Habit</span>
                  {DAYS.map((day) => (
                    <span key={day} title={day} className={`text-center ${day === todayName ? themeDef.primaryText : ''}`}>{day.slice(0, 2)}</span>
                  ))}
                </div>
                {habits.map((habit) => {
                  const count = DAYS.filter((day) => habit.completed?.[day]).length;
                  return (
                    <div key={habit.id} className={`${habitRow} py-1`}>
                      <div className="min-w-0 pr-1">
                        <p className="font-medium leading-tight text-slate-900 [overflow-wrap:anywhere]">{habit.name}</p>
                        <div className="flex flex-wrap items-center gap-x-1">
                          <span className="tabular-nums text-slate-600" aria-label={`${count} of 7 days complete`}>{count}/7</span>
                          <ItemActions compact name={habit.name}
                            onEdit={() => setEditor({ kind: 'habit', item: habit })}
                            onDelete={() => onUpdate({ ...data, habits: habits.filter(({ id }) => id !== habit.id) })} />
                        </div>
                      </div>
                      {DAYS.map((day) => {
                        const done = !!habit.completed?.[day];
                        return (
                          <button type="button" key={day} aria-pressed={done}
                            aria-label={`${habit.name} on ${day}`}
                            onClick={() => toggleHabit(habit.id, day)}
                            className={`grid h-6 w-full min-w-0 place-items-center rounded-md border ${done ? `${themeDef.badgeBg} ${themeDef.borderLight}` : 'border-slate-200 text-slate-600 hover:bg-slate-50'} ${day === todayName ? `ring-1 ring-inset ring-current ${themeDef.primaryText}` : ''}`}>
                            {done ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : <span className="size-1.5 rounded-full border border-current opacity-60" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-slate-600">No habits yet.</p>
            )}
          </section>

          <div className="min-w-0 space-y-3">
            <section aria-labelledby="planner-tasks" className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="planner-tasks" className="text-[14px] flex items-center gap-2 font-semibold text-slate-900">
                    <CheckSquare size={19} className={themeDef.primaryText} aria-hidden="true" /> Tasks
                  </h2>
                  <p className="mt-1 text-slate-600">
                    {showWeek ? 'This week' : format(dayPlan.date, 'EEEE')} · {tasksDone} of {scopedTasks.length} done
                  </p>
                </div>
                <button type="button" onClick={() => setEditor({ kind: 'task', day: activeDay })} className={primaryButton}>
                  <Plus size={16} aria-hidden="true" /> Add task
                </button>
              </div>

              {scopedTasks.length > 0 && (
                <div role="group" aria-label="Filter tasks" className="mt-4 inline-flex rounded-xl bg-slate-100 p-1">
                  {FILTERS.map((option) => (
                    <button type="button" key={option} aria-pressed={option === filter} onClick={() => setFilter(option)}
                      className={`min-h-9 rounded-lg px-3 font-semibold ${option === filter ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                      {option}
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-4 space-y-4">
                {taskGroups.map(({ day, date, tasks }) => (
                  <div key={day}>
                    {showWeek && <h3 className="text-[14px] mb-2 font-semibold text-slate-700">{format(date, 'EEEE, MMM d')}</h3>}
                    <ul className="space-y-2">
                      {tasks.map((task) => (
                        <li key={task.id} className={`flex min-w-0 items-center gap-2 rounded-xl border border-l-[3px] px-2.5 py-1.5 sm:gap-3 sm:px-3 ${
                          task.completed
                            ? 'border-slate-200 border-l-slate-300 bg-slate-50'
                            : `${themeDef.borderLight} ${themeDef.chipBorder} ${themeDef.bgLight}`
                        }`}>
                          <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3">
                            <input type="checkbox" checked={task.completed} style={{ accentColor: themeDef.accent }}
                              className="size-5 shrink-0"
                              onChange={() => updateDay(day, (plan) => ({
                                ...plan,
                                tasks: plan.tasks.map((item) => item.id === task.id ? toggleTaskCompletion(item) : item)
                              }))} />
                            <span className={`min-w-0 [overflow-wrap:anywhere] ${task.completed ? 'text-slate-600 line-through' : 'font-semibold text-slate-900'}`}>{task.name}</span>
                          </label>
                          <ItemActions name={task.name}
                            onEdit={() => setEditor({ kind: 'task', day, item: task })}
                            onDelete={() => updateDay(day, (plan) => ({ ...plan, tasks: plan.tasks.filter(({ id }) => id !== task.id) }))} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {taskGroups.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-5 text-slate-600">
                    {scopedTasks.length === 0 ? 'No tasks scheduled.' : filter === 'Open' ? 'All tasks are done.' : 'No completed tasks yet.'}
                  </p>
                )}
              </div>
            </section>

            <section aria-labelledby="planner-timetable" className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="planner-timetable" className="text-[14px] flex items-center gap-2 font-semibold text-slate-900">
                  <Clock size={19} className="text-[var(--accent-alt)]" aria-hidden="true" /> Timetable
                </h2>
                <button type="button" onClick={() => setEditor({ kind: 'block', day: activeDay })} className={secondaryButton}>
                  <Plus size={16} aria-hidden="true" /> Add block
                </button>
              </div>
              <div className="mt-4 space-y-4">
                {blockGroups.map(({ day, date, classes }) => (
                  <div key={day}>
                    {showWeek && <h3 className="text-[14px] mb-2 font-semibold text-slate-700">{format(date, 'EEEE, MMM d')}</h3>}
                    <ul className="space-y-2">
                      {classes.map((block) => (
                        <li key={block.id} className="flex items-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--accent-alt)_24%,white)] border-l-[3px] border-l-[var(--accent-alt)] bg-[color-mix(in_srgb,var(--accent-alt)_9%,white)] px-2.5 py-1.5 sm:px-3">
                          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            <p className="font-semibold text-slate-900">{block.name}</p>
                            {block.time && (
                              <p className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md bg-[color-mix(in_srgb,var(--accent-alt)_14%,white)] px-1.5 py-0.5 font-medium text-slate-800">
                                <Clock size={11} className="shrink-0" aria-hidden="true" />
                                <span className="min-w-0">{block.time}</span>
                              </p>
                            )}
                          </div>
                          <ItemActions name={block.name}
                            onEdit={() => setEditor({ kind: 'block', day, item: block })}
                            onDelete={() => updateDay(day, (plan) => ({ ...plan, classes: plan.classes.filter(({ id }) => id !== block.id) }))} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {blockGroups.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-5 text-slate-600">No time blocks scheduled.</p>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      <dialog ref={dialogRef} onClose={() => setEditor(null)} aria-labelledby="planner-editor-title"
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-6 text-[11px] text-slate-900 shadow-xl backdrop:bg-slate-900/35">
        {editor && (
          <>
            <h2 id="planner-editor-title" className="text-[14px] font-semibold">{editor.item ? 'Edit' : 'Add'} {editorLabel}</h2>
            {editor.kind !== 'habit' && editor.item && <p className="mt-1 text-slate-600">{format(week.find(({ day }) => day === editor.day)!.date, 'EEEE, MMM d')}</p>}
            <form onSubmit={saveItem} className="mt-4 space-y-4">
              <label className="block space-y-1.5 font-semibold">
                <span>Name</span>
                <input name="name" defaultValue={editor.item?.name} required autoFocus className={fieldClass}
                  onInput={(event) => event.currentTarget.setCustomValidity('')} />
              </label>
              {editor.kind !== 'habit' && !editor.item && (
                <label className="block space-y-1.5 font-semibold">
                  <span>Day</span>
                  <div className="relative">
                    <select name="day" defaultValue={editor.day} className={`${fieldClass} appearance-none pr-9`}>
                      {week.map(({ day, date }) => <option key={day} value={day}>{format(date, 'EEEE, MMM d')}</option>)}
                    </select>
                    <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-600" />
                  </div>
                </label>
              )}
              {editor.kind === 'block' && (
                <label className="block space-y-1.5 font-semibold">
                  <span>Time or duration (optional)</span>
                  <input name="time" defaultValue={editor.item?.time} placeholder="10:00 AM – 11:30 AM" className={fieldClass} />
                </label>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => dialogRef.current?.close()} className={secondaryButton}>Cancel</button>
                <button type="submit" className={primaryButton}>Save</button>
              </div>
            </form>
          </>
        )}
      </dialog>
    </div>
  );
}
