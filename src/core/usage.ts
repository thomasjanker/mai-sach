import type { MachineState, MachineStatus, Usage } from './types';

/** So viele Tage (inklusive des laufenden) gehen in die Auslastung ein. */
export const USAGE_DAYS = 30;

export const emptyUsage = (): Usage => ({ days: [], today: [0, 0, 0, 0] });

// Reihenfolge der Zeitanteile: Arbeit, Fahrt, Tanken, Stillstand am Hof
const SLOT: Record<MachineStatus, 0 | 1 | 2 | 3> = { arbeit: 0, anfahrt: 1, rueckfahrt: 1, zurTankstelle: 1, tankt: 2, bereit: 3 };

/** Buchung von `days` Spieltagen auf den aktuellen Zustand der Maschine. */
export function addUsage(m: Pick<MachineState, 'status' | 'usage'>, days: number): void {
  m.usage.today[SLOT[m.status]] += days;
}

/** Tageswechsel: der laufende Tag wird abgeschlossen, ältere als USAGE_DAYS fallen weg. */
export function rollUsage(m: Pick<MachineState, 'usage'>): void {
  m.usage.days.push(m.usage.today);
  while (m.usage.days.length > USAGE_DAYS - 1) m.usage.days.shift();
  m.usage.today = [0, 0, 0, 0];
}

export interface Utilization {
  /** Anteile 0…1 an der betrachteten Zeit */
  arbeit: number;
  fahrt: number;
  tanken: number;
  steht: number;
  /** Auslastung: Anteil der Zeit, in der die Maschine im Einsatz ist (Arbeit, Fahrt, Tanken). */
  auslastung: number;
}

export function utilization(m: Pick<MachineState, 'usage'>): Utilization {
  const sum = [0, 0, 0, 0];
  for (const slot of [...m.usage.days, m.usage.today]) for (let i = 0; i < 4; i++) sum[i]! += slot[i]!;
  const total = sum[0]! + sum[1]! + sum[2]! + sum[3]!;
  if (total <= 1e-9) return { arbeit: 0, fahrt: 0, tanken: 0, steht: 1, auslastung: 0 };
  const [a, f, t, s] = sum.map((v) => v / total) as [number, number, number, number];
  return { arbeit: a, fahrt: f, tanken: t, steht: s, auslastung: a + f + t };
}
