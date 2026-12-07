/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type DayOfWeek = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';

export interface Habit {
  id: string;
  name: string;
  completed: Record<DayOfWeek, boolean>;
}

export interface ClassEvent {
  id: string;
  name: string;
  time?: string;
}

export interface Task {
  id: string;
  name: string;
  completed: boolean;
  completedAt?: string | null; // ISO string, set when marked complete
}

export interface DayData {
  classes: ClassEvent[];
  tasks: Task[];
}

export interface Activity {
  id: string;
  name: string;
  time: string;
  date: string; // ISO string
  category?: string; // calendar category ID
}

export interface CalendarCategory {
  id: string;
  label: string;
  color: string;
}

export type ProjectStatus = 'not_started' | 'in_progress' | 'complete';

export interface ProjectTask {
  id: string;
  name: string;
  status: ProjectStatus;
  dueDate: string | null; // yyyy-MM-dd, optional
  completedAt?: string | null; // ISO string, set when marked complete
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  dueDate: string | null; // yyyy-MM-dd, optional
  tasks: ProjectTask[];
  createdAt: string; // ISO string
  updatedAt?: string; // ISO string, last edit; most recent sorts first
}

export interface UserData {
  habits: Habit[];
  weeklySchedule: Record<DayOfWeek, DayData>;
  lastResetDate: string; // ISO string
  projects?: Project[]; // not reset weekly
  links?: LinkCard[]; // Data Bank cards
  history?: WeekRecord[]; // completed-only snapshots, appended at each weekly reset
  notes?: MeetingNote[]; // Meeting Notes, newest first by createdAt
  savingsGoals?: SavingsGoal[];
  calendarCategories?: CalendarCategory[];
  bills?: Bill[]; // Billing: subscriptions, owes, lay-bys
}

/** Completed-only record of one week, captured before the Sunday reset wipes it. */
export interface WeekRecord {
  weekStart: string; // yyyy-MM-dd (Sunday)
  tasks: { name: string; day: DayOfWeek; completedAt?: string | null }[];
  habits: { name: string; days: DayOfWeek[] }[];
}

export interface PeriodData {
  startDate: string | null; // ISO string
  endDate: string | null; // ISO string
  cycleLength: number; // default 28
}

export type ThemeColor = 'blush' | 'lavender' | 'rose' | 'ocean' | 'emerald' | 'amber' | 'indigo';

export interface LinkCard {
  id: string;
  title: string;
  url: string;
  color: string; // hex
  icon: string; // lucide icon name, see DataBank ICONS
}

export interface MeetingNote {
  id: string;
  title: string;
  body: string;
  createdAt: string; // ISO string, set automatically when added
  updatedAt?: string;
}


export type BillKind = 'subscription' | 'owe' | 'layby' | 'other';
export type BillRecurrence = 'once' | 'weekly' | 'monthly' | 'yearly';

export interface BillPayment {
  id: string;
  paidAt: string; // ISO timestamp when marked paid
  dueDate: string; // yyyy-MM-dd of the instalment that was paid
  amount: number;
}

export interface Bill {
  id: string;
  name: string;
  kind: BillKind;
  amount: number; // amount per payment
  total?: number; // full balance for owes / lay-bys (optional)
  dueDate: string; // yyyy-MM-dd of the next payment
  recurrence: BillRecurrence;
  recurrenceDay?: number; // preferred day of the month for monthly and yearly repeats
  note?: string;
  payments: BillPayment[];
  closed?: boolean; // fully paid / cancelled
  cancelled?: boolean;
  cancelOn?: string; // yyyy-MM-dd reminder to cancel (subscriptions)
  cancelActivityId?: string; // calendar event created for that reminder
  createdAt: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target: number;
  saved: number;
  achieved?: boolean;
  achievedAt?: string; // yyyy-MM-dd or legacy ISO timestamp
  spentAtAchievement?: number;
}
