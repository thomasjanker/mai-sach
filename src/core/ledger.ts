import type { GameState } from './types';
import { yearOf } from './clock';

/** Einnahmen nach Quelle; die Waren erst beim Abnehmer (oder von den Gästen der eigenen Gaststätte), Raps und Holz beim Ernten. */
export const INCOME_KEYS = ['weizen', 'gerste', 'mais', 'gras', 'bier', 'brot', 'raps', 'holz', 'gaeste', 'stromverkauf', 'verkauf', 'einspeisung'] as const;
export const EXPENSE_KEYS = ['pacht', 'saatgut', 'kraftstoff', 'maschinen', 'betriebe', 'wareneinkauf', 'stromeinkauf', 'netzstrom', 'kraftwerke'] as const;
export type IncomeKey = (typeof INCOME_KEYS)[number];
export type ExpenseKey = (typeof EXPENSE_KEYS)[number];
export type LedgerKey = IncomeKey | ExpenseKey;

export const LEDGER_LABEL: Record<LedgerKey, string> = {
  weizen: 'Weizen (an Bäckereien)',
  gerste: 'Gerste (an die Brauerei)',
  mais: 'Mais (an Biogasanlagen)',
  bier: 'Bier (an Gaststätten)',
  raps: 'Raps',
  gras: 'Gras (an Biogasanlagen)',
  brot: 'Brot (an Gaststätten)',
  gaeste: 'Gäste deiner Gaststätten',
  stromverkauf: 'Strom an Mitspieler',
  holz: 'Holz (Abholzen)',
  verkauf: 'Maschinenverkauf',
  einspeisung: 'Strom (Einspeisung ins Netz)',
  pacht: 'Pacht',
  saatgut: 'Saatgut',
  kraftstoff: 'Kraftstoff',
  maschinen: 'Maschinenkauf',
  betriebe: 'Kauf von Betrieben',
  wareneinkauf: 'Ware von Mitspielern',
  stromeinkauf: 'Strom von Mitspielern',
  netzstrom: 'Strom (aus dem Netz zugekauft)',
  kraftwerke: 'Kraftwerke und Stromspeicher',
};

/** Buchung im Jahr des aktuellen Spieltags: Einnahmen positiv, Ausgaben negativ. */
export function recordLedger(state: Pick<GameState, 'day' | 'ledger'>, key: LedgerKey, amount: number): void {
  const year = (state.ledger[yearOf(state.day)] ??= {});
  year[key] = (year[key] ?? 0) + amount;
}

/** Summe je Schlüssel über ein Spieljahr oder, ohne Jahr, über alle Jahre. */
export function ledgerTotals(state: Pick<GameState, 'ledger'>, year?: number): Record<LedgerKey, number> {
  const out = Object.fromEntries([...INCOME_KEYS, ...EXPENSE_KEYS].map((k) => [k, 0])) as Record<LedgerKey, number>;
  for (const [y, entries] of Object.entries(state.ledger)) {
    if (year !== undefined && Number(y) !== year) continue;
    for (const [k, v] of Object.entries(entries)) out[k as LedgerKey] += v ?? 0;
  }
  return out;
}
