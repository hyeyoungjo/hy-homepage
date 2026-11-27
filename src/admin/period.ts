import type { Period, RangeKind } from './types';

const DAY = 86_400_000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** The selected period and the one of equal length right before it. */
export function periods(range: RangeKind, offset: number, today = new Date()): { period: Period; previous: Period } {
  const end0 = startOfDay(today);
  if (range === 'month') {
    const end = new Date(end0.getTime() + offset * 30 * DAY);
    const start = new Date(end.getTime() - 29 * DAY);
    const prevEnd = new Date(start.getTime() - DAY);
    return { period: { start, end }, previous: { start: new Date(prevEnd.getTime() - 29 * DAY), end: prevEnd } };
  }
  // 12 whole months ending with the current month (shifted by offset years).
  const endMonth = new Date(end0.getFullYear() + offset, end0.getMonth() + 1, 0);
  const end = offset === 0 ? end0 : endMonth;
  const start = new Date(endMonth.getFullYear(), endMonth.getMonth() - 11, 1);
  const prevEnd = new Date(start.getTime() - DAY);
  return { period: { start, end }, previous: { start: new Date(start.getFullYear() - 1, start.getMonth(), 1), end: prevEnd } };
}

/** Start dates of each bucket in a period: days for 'month', months for 'year'. */
export function buckets(range: RangeKind, p: Period): Date[] {
  const out: Date[] = [];
  if (range === 'month') {
    for (let t = p.start.getTime(); t <= p.end.getTime(); t += DAY) out.push(new Date(t));
  } else {
    for (let i = 0; i < 12; i++) out.push(new Date(p.start.getFullYear(), p.start.getMonth() + i, 1));
  }
  return out;
}

const fmtDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const fmtMonth = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' });

export function periodLabel(range: RangeKind, p: Period): string {
  if (range === 'month') return `${fmtDay.format(p.start)} – ${fmtDay.format(p.end)}, ${p.end.getFullYear()}`;
  return `${fmtMonth.format(p.start)} – ${fmtMonth.format(p.end)}`;
}
