/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { parseISO, startOfDay, startOfWeek } from 'date-fns';
import { DayOfWeek, UserData } from '../types';
import { daysUntil, nearestDeadline, projectProgress } from './projects';

const DAYS: DayOfWeek[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type HealthStatus = 'unscored' | 'complete' | 'in_progress' | 'slipping' | 'unattended';

export interface HealthArea {
  key: 'tasks' | 'habits' | 'projects';
  label: string;
  score: number | null;
  message: string;
}

export interface HealthReport {
  score: number | null;
  itemCount: number;
  status: HealthStatus;
  headline: string;
  areas: HealthArea[];
}

function completionPercent(earned: number, total: number): number | null {
  if (total === 0) return null;
  // Reserve 100% for full completion, even with a large number of items.
  return earned === total ? 100 : Math.min(99, Math.round((earned / total) * 100));
}

export function buildHealthReport(userData: UserData, scope: 'today' | 'week', now: Date): HealthReport {
  const days = scope === 'today' ? [DAYS[now.getDay()]] : DAYS;
  const period = scope === 'today' ? 'today' : 'this week';
  const periodStart = scope === 'today' ? startOfDay(now) : startOfWeek(now, { weekStartsOn: 0 });
  const habits = userData.habits || [];
  const tasks = days.flatMap((day) => userData.weeklySchedule[day]?.tasks || []);
  const tasksDone = tasks.filter((task) => task.completed).length;
  const habitSlots = habits.length * days.length;
  const checkIns = habits.reduce(
    (sum, habit) => sum + days.filter((day) => habit.completed?.[day]).length,
    0
  );

  let projectCount = 0;
  let projectsDone = 0;
  let projectCredit = 0;
  const overdueNames: string[] = [];
  const dueSoonNames: string[] = [];

  for (const project of userData.projects || []) {
    const { isDone, complete, total } = projectProgress(project);
    if (isDone) {
      // Completed projects count in the view where they were finished.
      const finishedInScope = project.tasks.some(({ completedAt }) => {
        if (!completedAt) return false;
        const date = parseISO(completedAt);
        return date >= periodStart && date <= now;
      });
      if (!finishedInScope) continue;
      projectsDone++;
    } else {
      const remaining = daysUntil(nearestDeadline(project), now);
      if (remaining !== null && remaining < 0) overdueNames.push(project.name);
      else if (remaining !== null && remaining <= 3) dueSoonNames.push(project.name);
    }

    projectCount++;
    // A project is one item. Only completed project tasks earn credit.
    projectCredit += total > 0 ? complete / total : 0;
  }

  const projectSummary = projectCount ? `${projectsDone} of ${projectCount} projects complete.` : 'No projects to score.';
  const deadlineNames = overdueNames.length ? overdueNames : dueSoonNames;
  const listedNames = deadlineNames.slice(0, 2).join(', ');
  const more = deadlineNames.length > 2 ? ` +${deadlineNames.length - 2} more` : '';
  const deadlineSummary = deadlineNames.length
    ? ` ${overdueNames.length ? 'Overdue' : 'Due within 3 days'}: ${listedNames}${more}.`
    : '';

  const areas: HealthArea[] = [
    {
      key: 'tasks',
      label: 'Tasks',
      score: completionPercent(tasksDone, tasks.length),
      message: tasks.length ? `${tasksDone} of ${tasks.length} tasks done ${period}.` : `No tasks planned ${period}.`
    },
    {
      key: 'habits',
      label: 'Habits',
      score: completionPercent(checkIns, habitSlots),
      message: habitSlots ? `${checkIns} of ${habitSlots} check-ins done ${period}.` : 'No habits set up yet.'
    },
    {
      key: 'projects',
      label: 'Projects',
      score: completionPercent(projectCredit, projectCount),
      message: projectSummary + deadlineSummary
    }
  ];

  const itemCount = tasks.length + habitSlots + projectCount;
  const score = completionPercent(tasksDone + checkIns + projectCredit, itemCount);
  let status: HealthStatus = 'unscored';
  let headline = `Nothing to score ${period} yet.`;

  if (overdueNames.length) {
    status = 'unattended';
    headline = overdueNames.length === 1 ? 'An overdue project needs attention.' : 'Overdue projects need attention.';
  } else if (dueSoonNames.length) {
    status = 'slipping';
    headline = 'Project deadlines are approaching.';
  } else if (score === 100) {
    status = 'complete';
    headline = `Everything counted ${period} is complete.`;
  } else if (score !== null) {
    status = 'in_progress';
    headline = `You have items left to complete ${period}.`;
  }

  return { score, itemCount, status, headline, areas };
}
