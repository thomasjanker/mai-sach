import { describe, expect, it } from 'vitest';
import { formatDate, formatMonths, monthOf } from './clock';

describe('clock', () => {
  it('formatiert Datum', () => {
    expect(formatDate(60)).toBe('1. März, Jahr 1');
    expect(formatDate(359)).toBe('30. Dezember, Jahr 1');
    expect(formatDate(360)).toBe('1. Januar, Jahr 2');
  });
  it('Monat und Monatsliste', () => {
    expect(monthOf(360)).toBe(0);
    expect(formatMonths([8, 9])).toBe('Sep–Okt');
  });
});
