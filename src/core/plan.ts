import { CROPS, DAYS_PER_MONTH, MONTHS_PER_YEAR, type CropId } from '../config/balance';
import { formatMonths, monthName, monthOf, yearOf } from './clock';
import type { FieldState, Result } from './types';

/**
 * Anbauplan eines Ackers als Zeitleiste über 1 oder 3 Jahre (Fruchtfolge): Eintrag i = Monat i % 12 im Planjahr i / 12.
 * Die Zeitleiste wiederholt sich; Anbau, der über das Jahresende hinaus wächst, belegt Monate des nächsten Planjahres.
 */
export type Plan = (CropId | null)[];

/** Mögliche Längen der Fruchtfolge in Jahren: ein Jahr oder (optional) drei Jahre. */
export const PLAN_YEARS = [1, 3] as const;

export const emptyPlan = (years = 1): Plan => Array<CropId | null>(MONTHS_PER_YEAR * years).fill(null);
export const planYears = (plan: Plan): number => Math.max(1, Math.round(plan.length / MONTHS_PER_YEAR));

/** Position auf der Zeitleiste für einen Tag: Planjahr (ab `planStart`, wiederholt) und Monat. */
export function planIndex(fs: Pick<FieldState, 'plan' | 'planStart'>, day: number): number {
  const n = planYears(fs.plan);
  const year = (((yearOf(day) - fs.planStart) % n) + n) % n;
  return year * MONTHS_PER_YEAR + monthOf(day);
}

/** Was laut Plan heute gesät wird (null = nichts geplant). */
export const plannedCrop = (fs: Pick<FieldState, 'plan' | 'planStart'>, day: number): CropId | null => fs.plan[planIndex(fs, day)] ?? null;

/** Anzahl Monate, die eine Frucht das Feld belegt: Aussaatmonat bis einschließlich Erntemonat. */
export const spanMonths = (crop: CropId): number =>
  Math.min(MONTHS_PER_YEAR, Math.floor(CROPS[crop].growDays / DAYS_PER_MONTH) + 1);

export interface Occupied {
  crop: CropId;
  /** Position der Aussaat auf der Zeitleiste, die diesen Monat belegt. */
  sowMonth: number;
  harvest: boolean; // letzter belegter Monat = Erntemonat
}

const monthsOf = (sow: number, crop: CropId, length: number): number[] =>
  Array.from({ length: spanMonths(crop) }, (_, k) => (sow + k) % length);

/** Belegung der Zeitleiste: von jeder geplanten Aussaat bis zur Ernte. null = Monat noch frei. */
export function occupancy(plan: Plan): (Occupied | null)[] {
  const occ: (Occupied | null)[] = Array(plan.length).fill(null);
  for (let i = 0; i < plan.length; i++) {
    const crop = plan[i];
    if (!crop) continue;
    const months = monthsOf(i, crop, plan.length);
    months.forEach((idx, k) => {
      if (!occ[idx]) occ[idx] = { crop, sowMonth: i, harvest: k === months.length - 1 };
    });
  }
  return occ;
}

const where = (plan: Plan, i: number): string =>
  planYears(plan) > 1 ? `${monthName(i % MONTHS_PER_YEAR)} (Jahr ${Math.floor(i / MONTHS_PER_YEAR) + 1})` : monthName(i % MONTHS_PER_YEAR);

/** Darf an Position `pos` diese Frucht gesät werden, ohne dass sich der Zeitraum bis zur Ernte mit einer anderen Frucht überschneidet? */
export function checkPlan(plan: Plan, pos: number, crop: CropId): Result {
  if (!CROPS[crop].sowMonths.includes(pos % MONTHS_PER_YEAR))
    return { ok: false, reason: `${CROPS[crop].name} kann nur im ${formatMonths(CROPS[crop].sowMonths)} gesät werden` };
  const mine = new Set(monthsOf(pos, crop, plan.length));
  for (let i = 0; i < plan.length; i++) {
    const other = plan[i];
    if (i === pos || !other || other === crop) continue;
    if (monthsOf(i, other, plan.length).some((idx) => mine.has(idx)))
      return { ok: false, reason: `${CROPS[crop].name} wäre bis zur Ernte im ${where(plan, (pos + spanMonths(crop) - 1) % plan.length)} auf dem Feld, aber ${CROPS[other].name} (Aussaat ${where(plan, i)}) belegt es dann noch` };
  }
  return { ok: true };
}

/** Fruchtfolge auf 1 oder 3 Jahre umstellen. Beim Verlängern wird das laufende Planjahr kopiert, beim Kürzen bleibt das laufende Planjahr. */
export function resizePlan(fs: Pick<FieldState, 'plan' | 'planStart'>, years: number, day: number): { plan: Plan; planStart: number } {
  const n = planYears(fs.plan);
  const cur = Math.floor(planIndex(fs, day) / MONTHS_PER_YEAR);
  const current = fs.plan.slice(cur * MONTHS_PER_YEAR, (cur + 1) * MONTHS_PER_YEAR);
  if (years === n) return { plan: fs.plan, planStart: fs.planStart };
  // das laufende Jahr wird Planjahr 1 der neuen Fruchtfolge
  const plan: Plan = [];
  for (let y = 0; y < years; y++) plan.push(...current);
  return { plan, planStart: yearOf(day) };
}
