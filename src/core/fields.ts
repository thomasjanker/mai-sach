import {
  CROPS, GRAS, LEASE_DAYS, MACHINES, MONTHS_PER_YEAR, OVERRIPE_AFTER_DAYS, OVERRIPE_DECAY_DAYS, OVERRIPE_MIN_FACTOR, RENT_PER_HA_YEAR, WALD,
  type ActionId, type CropId, type MachineTypeId,
} from '../config/balance';
import { formatMonths, monthOf } from './clock';
import type { FieldDef } from './mapTypes';
import type { FieldStage, FieldState, GameState } from './types';

export function ripeDay(fs: FieldState): number {
  return fs.sownAt + (fs.crop ? CROPS[fs.crop].growDays : 0);
}

export function ackerStage(fs: FieldState, day: number): FieldStage {
  if (fs.crop === null) return 'brach';
  const grow = CROPS[fs.crop].growDays;
  const p = (day - fs.sownAt) / grow;
  if (p < 0.3) return 'gesaet';
  if (p < 1) return 'wachsend';
  return day - ripeDay(fs) <= OVERRIPE_AFTER_DAYS ? 'reif' : 'ueberreif';
}

export function yieldFactor(fs: FieldState, day: number): number {
  if (fs.crop === null) return 1;
  const d = day - ripeDay(fs) - OVERRIPE_AFTER_DAYS;
  if (d <= 0) return 1;
  return Math.max(OVERRIPE_MIN_FACTOR, 1 - (1 - OVERRIPE_MIN_FACTOR) * (d / OVERRIPE_DECAY_DAYS));
}

export function wieseStage(fs: FieldState, day: number): FieldStage {
  const since = day - fs.lastCut;
  if (since < 30) return 'gemaeht';
  if (since >= GRAS.regrowDays && GRAS.mowMonths.includes(monthOf(day))) return 'reif';
  return 'wachsend';
}

export function waldStage(fs: FieldState, day: number): FieldStage {
  if (fs.clearedAt === null) return 'reif';
  const since = day - fs.clearedAt;
  if (since >= WALD.regrowDays) return 'reif';
  return since < WALD.youngAfterDays ? 'kahl' : 'jung';
}

export function fieldStage(def: FieldDef, fs: FieldState | undefined, day: number): FieldStage {
  const owned = !!fs && fs.owned;
  if (def.kind === 'acker') return owned ? ackerStage(fs!, day) : 'fremd';
  if (!fs) return 'reif';
  return def.kind === 'wiese' ? wieseStage(fs, day) : waldStage(fs, day);
}

export const emptyPlan = (): (CropId | null)[] => Array<CropId | null>(MONTHS_PER_YEAR).fill(null);

export function newFieldState(day: number): FieldState {
  return {
    owned: true, leasedAt: day, leasedUntil: day + LEASE_DAYS, warned: false, reminded: false,
    crop: null, sownAt: 0, lastCut: -9999, clearedAt: null, lockedBy: null, assigned: {}, plan: emptyPlan(), autoWarnDay: -9999,
  };
}

/** Aufgaben, die auf einem Feld dieser Art möglich sind. */
export function actionsForKind(kind: FieldDef['kind']): ActionId[] {
  return kind === 'acker' ? ['saeen', 'ernten'] : kind === 'wiese' ? ['maehen'] : ['abholzen'];
}

export const rentPerYear = (def: FieldDef): number => Math.round(def.areaHa * RENT_PER_HA_YEAR[def.kind]);

export function revenueFor(def: FieldDef, fs: FieldState, action: ActionId, day: number): number {
  switch (action) {
    case 'ernten': {
      if (!fs.crop) return 0;
      const c = CROPS[fs.crop];
      return Math.round(def.areaHa * c.yieldT * c.pricePerT * yieldFactor(fs, day));
    }
    case 'maehen':
      return Math.round(def.areaHa * GRAS.yieldT * GRAS.pricePerT);
    case 'abholzen':
      return Math.round(def.areaHa * WALD.yieldFm * WALD.pricePerFm);
    default:
      return 0;
  }
}

const de2 = (v: number) => v.toFixed(2).replace('.', ',');

export type CheckResult = { ok: true } | { ok: false; reason: string };

export function checkAction(
  def: FieldDef, fs: FieldState | undefined, machineType: MachineTypeId, action: ActionId, crop: CropId | null,
  state: Pick<GameState, 'day' | 'seeds'>,
): CheckResult {
  if (!fs || !fs.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
  const kindOk = action === 'maehen' ? def.kind === 'wiese' : action === 'abholzen' ? def.kind === 'wald' : def.kind === 'acker';
  if (action !== MACHINES[machineType].action || !kindOk) return { ok: false, reason: 'Maschine kann das nicht' };
  if (fs.lockedBy !== null) return { ok: false, reason: 'Feld wird bereits bearbeitet' };
  const day = state.day;
  switch (action) {
    case 'saeen': {
      if (!crop) return { ok: false, reason: 'Keine Frucht gewählt' };
      if (fs.crop !== null) return { ok: false, reason: 'Feld ist nicht brach' };
      const c = CROPS[crop];
      if (!c.sowMonths.includes(monthOf(day))) return { ok: false, reason: `Nicht in der Aussaatzeit (${formatMonths(c.sowMonths)})` };
      if (state.seeds[crop] < def.areaHa)
        return { ok: false, reason: `Zu wenig Saatgut (${de2(state.seeds[crop])} von ${de2(def.areaHa)} ha)` };
      return { ok: true };
    }
    case 'ernten': {
      const st = fieldStage(def, fs, day);
      return st === 'reif' || st === 'ueberreif' ? { ok: true } : { ok: false, reason: 'Noch nicht erntereif' };
    }
    case 'maehen':
      return fieldStage(def, fs, day) === 'reif' ? { ok: true } : { ok: false, reason: 'Gras noch nicht mähbereit' };
    case 'abholzen':
      return fieldStage(def, fs, day) === 'reif' ? { ok: true } : { ok: false, reason: 'Wald noch nicht schlagreif' };
  }
}
