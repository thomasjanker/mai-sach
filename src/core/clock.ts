import { DAYS_PER_MONTH } from '../config/balance';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export const monthOf = (day: number): number => Math.floor(day / DAYS_PER_MONTH) % 12;
export const yearOf = (day: number): number => Math.floor(day / (DAYS_PER_MONTH * 12)) + 1;
export const dayOfMonth = (day: number): number => (day % DAYS_PER_MONTH) + 1;
export const monthName = (m: number): string => MONTHS[m] ?? '';

export function formatDate(day: number): string {
  return `${dayOfMonth(day)}. ${MONTHS[monthOf(day)]}, Jahr ${yearOf(day)}`;
}

/** [8, 9] → "Sep–Okt" */
export function formatMonths(list: number[]): string {
  const first = MONTHS_SHORT[list[0]!] ?? '';
  if (list.length === 1) return first;
  return `${first}–${MONTHS_SHORT[list[list.length - 1]!] ?? ''}`;
}
