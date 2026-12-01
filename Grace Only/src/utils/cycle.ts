import { addDays, differenceInCalendarDays, isValid, parseISO } from 'date-fns';

const CYCLE_LENGTH = 28;

export function getCyclePhase(date: Date, startDate: string | null, endDate: string | null) {
  if (!startDate) return null;
  const start = parseISO(startDate);
  const elapsed = differenceInCalendarDays(date, start);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;

  const end = endDate ? parseISO(endDate) : null;
  const duration = end && isValid(end) ? Math.max(1, differenceInCalendarDays(end, start) + 1) : 5;
  const day = elapsed % CYCLE_LENGTH;
  const phase = elapsed < duration || day < duration ? 'period'
    : day < 12 ? 'follicular'
    : day < 16 ? 'ovulation'
    : 'luteal';
  return { phase, cycleDay: day + 1 };
}

export function getNextCycleStart(date: Date, startDate: string | null): Date | null {
  if (!startDate) return null;
  const start = parseISO(startDate);
  const elapsed = differenceInCalendarDays(date, start);
  if (!Number.isFinite(elapsed)) return null;
  return addDays(start, Math.max(0, Math.floor(elapsed / CYCLE_LENGTH) + 1) * CYCLE_LENGTH);
}
