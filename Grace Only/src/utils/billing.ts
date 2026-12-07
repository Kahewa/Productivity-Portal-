import { addMonths, addWeeks, addYears, format, getDaysInMonth, isValid, parseISO, setDate } from 'date-fns';
import { Bill, BillKind, BillPayment, BillRecurrence } from '../types';

export const BILL_KIND_LABELS: Record<BillKind, string> = {
  subscription: 'Subscription',
  owe: 'Owe',
  layby: 'Lay-by',
  other: 'Other',
};

export const RECURRENCE_LABELS: Record<BillRecurrence, string> = {
  once: 'One-off',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

/** Unique id; falls back when crypto.randomUUID is unavailable (e.g. plain http on a phone). */
export function uid(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBillDate(value: string, pattern: string): string {
  const date = parseISO(value ?? '');
  return isValid(date) ? format(date, pattern) : 'Invalid date';
}

export function formatMoney(n: number): string {
  return '$' + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function totalPaid(bill: Bill): number {
  return (bill.payments ?? []).reduce((s, p) => s + p.amount, 0);
}

/** Remaining balance for bills with a total (owes / lay-bys); null when not tracked. */
export function remaining(bill: Bill): number | null {
  if (bill.total == null) return null;
  return Math.max(0, Math.round(bill.total * 100) - Math.round(totalPaid(bill) * 100)) / 100;
}

/** Record the current installment and advance its due date when it repeats. */
export function markPaid(bill: Bill): Bill {
  const due = parseISO(bill.dueDate ?? '');
  const balance = remaining(bill);
  const amount = balance === null ? bill.amount : Math.min(bill.amount, balance);
  if (bill.closed || !isValid(due) || !Number.isFinite(amount) || amount < 0) return bill;

  const payment: BillPayment = {
    id: uid(),
    paidAt: new Date().toISOString(),
    dueDate: bill.dueDate,
    amount,
  };
  const updated: Bill = { ...bill, payments: [...(bill.payments ?? []), payment] };
  const left = remaining(updated);
  if (left === 0 || (left === null && bill.recurrence === 'once')) {
    updated.closed = true;
  } else if (bill.recurrence === 'weekly') {
    updated.dueDate = format(addWeeks(due, 1), 'yyyy-MM-dd');
  } else if (bill.recurrence === 'monthly' || bill.recurrence === 'yearly') {
    const anchor = bill.recurrenceDay ?? due.getDate();
    const next = bill.recurrence === 'monthly' ? addMonths(due, 1) : addYears(due, 1);
    updated.recurrenceDay = anchor;
    updated.dueDate = format(setDate(next, Math.min(anchor, getDaysInMonth(next))), 'yyyy-MM-dd');
  }
  return updated;
}

export function isCancelled(bill: Bill): boolean {
  return !!bill.closed && (bill.cancelled ?? (!!bill.cancelOn && !bill.cancelActivityId));
}

export function reopenCancelled(bill: Bill): Bill {
  return isCancelled(bill) ? { ...bill, closed: false, cancelled: undefined, cancelOn: undefined } : bill;
}

/** Undo the most recent payment, restoring its due date. */
export function undoLastPayment(bill: Bill): Bill {
  const payments = bill.payments ?? [];
  const last = payments[payments.length - 1];
  if (!last || isCancelled(bill)) return bill;
  return { ...bill, payments: payments.slice(0, -1), dueDate: last.dueDate, closed: false };
}

export interface PaidItem {
  billId: string;
  name: string;
  kind: BillKind;
  amount: number;
  paidAt: Date;
  dueDate: string;
}

/** All payments made within [start, end]. */
export function paymentsBetween(bills: Bill[] | undefined, start: Date, end: Date): PaidItem[] {
  const out: PaidItem[] = [];
  for (const b of bills ?? []) {
    for (const p of b.payments ?? []) {
      const d = parseISO(p.paidAt);
      if (d >= start && d <= end) {
        out.push({ billId: b.id, name: b.name, kind: b.kind, amount: p.amount, paidAt: d, dueDate: p.dueDate });
      }
    }
  }
  return out.sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());
}
