import type { GameState } from './types';
import { yearOf } from './clock';

/** Einnahmen nach Quelle; die Waren erst beim Abnehmer (oder von der Kundschaft der eigenen Betriebe). */
export const INCOME_KEYS = [
  'weizen', 'gerste', 'mais', 'kartoffel', 'heu', 'bier', 'brot', 'saft', 'milch', 'fleisch', 'raps', 'holz', 'holzprodukte',
  'gaeste', 'reitstunden', 'hofladen', 'abhof', 'getraenkemarkt', 'supermarkt', 'metzger', 'tankstelle', 'biogas', 'einspeisung',
] as const;
export const EXPENSE_KEYS = ['pacht', 'saatgut', 'kraftstoff', 'maschinen', 'betriebe', 'wareneinkauf', 'kraftwerke'] as const;
export type IncomeKey = (typeof INCOME_KEYS)[number];
export type ExpenseKey = (typeof EXPENSE_KEYS)[number];
export type LedgerKey = IncomeKey | ExpenseKey;

export const LEDGER_LABEL: Record<LedgerKey, string> = {
  weizen: 'Weizen (an Bäckereien)',
  gerste: 'Gerste (an die Brauerei)',
  mais: 'Mais (an Biogasanlagen)',
  kartoffel: 'Kartoffeln (an Gemüsehöfe und Supermärkte)',
  bier: 'Bier (an Gaststätten und Supermärkte)',
  raps: 'Raps (an Viehzuchtbetriebe)',
  heu: 'Heu (an Pferdehöfe)',
  brot: 'Brot (an Gaststätten und Supermärkte)',
  saft: 'Fruchtsaft (an Getränkemärkte, Gaststätten und Supermärkte)',
  milch: 'Milch (an Supermärkte)',
  fleisch: 'Fleisch (an Metzger)',
  gaeste: 'Gäste deiner Gaststätten',
  reitstunden: 'Reitstunden (eigene Pferdehöfe)',
  hofladen: 'Hofladen (eigene Gemüsehöfe)',
  abhof: 'Fruchtsaft ab Hof (eigene Obsthöfe)',
  getraenkemarkt: 'Kunden deines Getränkemarkts',
  supermarkt: 'Kunden deiner Supermärkte',
  metzger: 'Kunden deiner Metzgereien',
  tankstelle: 'Deine Tankstellen (fremde Fahrzeuge)',
  biogas: 'Biogas (Einspeisung ins Gasnetz)',
  holz: 'Holz (an Holzbetriebe)',
  holzprodukte: 'Brennholz und Möbel (eigene Holzbetriebe)',
  einspeisung: 'Strom (Verkauf an den Netzbetreiber)',
  pacht: 'Pacht',
  saatgut: 'Saatgut',
  kraftstoff: 'Kraftstoff',
  maschinen: 'Maschinenkauf',
  betriebe: 'Kauf von Betrieben',
  wareneinkauf: 'Ware von Mitspielern',
  kraftwerke: 'Kraftwerke',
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
