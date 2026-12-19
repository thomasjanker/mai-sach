import { CROPS, DAYS_PER_MONTH, MONTHS_PER_YEAR, type CropId } from '../config/balance';
import { formatMonths, monthName } from './clock';
import type { Result } from './types';

/** Anzahl Monate, die eine Frucht das Feld belegt: Aussaatmonat bis einschließlich Erntemonat. */
export const spanMonths = (crop: CropId): number =>
  Math.min(MONTHS_PER_YEAR, Math.floor(CROPS[crop].growDays / DAYS_PER_MONTH) + 1);

export interface Occupied {
  crop: CropId;
  /** Monat der Aussaat, die diesen Monat belegt. */
  sowMonth: number;
  harvest: boolean; // letzter belegter Monat = Erntemonat
}

const monthsOf = (sowMonth: number, crop: CropId): number[] =>
  Array.from({ length: spanMonths(crop) }, (_, k) => (sowMonth + k) % MONTHS_PER_YEAR);

/** Belegung des Jahres: von jeder geplanten Aussaat bis zur Ernte. null = Monat noch frei. */
export function occupancy(plan: (CropId | null)[]): (Occupied | null)[] {
  const occ: (Occupied | null)[] = Array(MONTHS_PER_YEAR).fill(null);
  for (let m = 0; m < MONTHS_PER_YEAR; m++) {
    const crop = plan[m];
    if (!crop) continue;
    const months = monthsOf(m, crop);
    months.forEach((idx, k) => {
      if (!occ[idx]) occ[idx] = { crop, sowMonth: m, harvest: k === months.length - 1 };
    });
  }
  return occ;
}

/** Darf in `month` diese Frucht gesät werden, ohne dass sich der Zeitraum bis zur Ernte mit einer anderen Frucht überschneidet? */
export function checkPlan(plan: (CropId | null)[], month: number, crop: CropId): Result {
  if (!CROPS[crop].sowMonths.includes(month))
    return { ok: false, reason: `${CROPS[crop].name} kann nur im ${formatMonths(CROPS[crop].sowMonths)} gesät werden` };
  const mine = new Set(monthsOf(month, crop));
  for (let m = 0; m < MONTHS_PER_YEAR; m++) {
    const other = plan[m];
    if (m === month || !other || other === crop) continue;
    if (monthsOf(m, other).some((idx) => mine.has(idx)))
      return { ok: false, reason: `${CROPS[crop].name} wäre bis zur Ernte im ${monthName((month + spanMonths(crop) - 1) % MONTHS_PER_YEAR)} auf dem Feld, aber ${CROPS[other].name} (Aussaat ${monthName(m)}) belegt es dann noch` };
  }
  return { ok: true };
}
