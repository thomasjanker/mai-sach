import {
  CROPS, FERT_PER_HA, FERT_YIELD_BONUS, GRAS, LEASE_YEAR_DAYS, MACHINES, MONTHS_PER_YEAR, OVERRIPE_AFTER_DAYS, OVERRIPE_DECAY_DAYS, OVERRIPE_MIN_FACTOR, RENT_PER_HA_YEAR, WALD,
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
    owned: true, leasedAt: day, endsAt: null, reminded: false,
    crop: null, sownAt: 0, lastCut: -9999, clearedAt: null, lockedBy: null, fertilized: false, assigned: {}, plan: emptyPlan(), autoWarnDay: -9999,
  };
}

/** Aufgaben, die auf einem Feld dieser Art möglich sind. */
export function actionsForKind(kind: FieldDef['kind']): ActionId[] {
  return kind === 'acker' ? ['saeen', 'duengen', 'ernten'] : kind === 'wiese' ? ['maehen'] : ['abholzen'];
}

/** Nächster Jahrestag der Pachtung nach `day`: so lange läuft das aktuelle Pachtjahr. */
export const leaseYearEnd = (fs: Pick<FieldState, 'leasedAt'>, day: number): number =>
  fs.leasedAt + LEASE_YEAR_DAYS * (Math.floor((day - fs.leasedAt) / LEASE_YEAR_DAYS) + 1);

export const rentPerYear = (def: FieldDef): number => Math.round(def.areaHa * RENT_PER_HA_YEAR[def.kind]);

/** Dünger steigert den Ertrag des aktuellen Anbaus. */
export const fertilizerFactor = (fs: Pick<FieldState, 'fertilized'>): number => (fs.fertilized ? FERT_YIELD_BONUS : 1);

/** Erntemenge in t, wenn jetzt geerntet würde. */
export function harvestTonnes(def: FieldDef, fs: FieldState, day: number): number {
  if (!fs.crop) return 0;
  return def.areaHa * CROPS[fs.crop].yieldT * yieldFactor(fs, day) * fertilizerFactor(fs);
}

/** Erlös beim Ernten, Mähen oder Abholzen. Mais bringt hier nichts: er kommt ins Lager und wird an der Biogasanlage bezahlt. */
export function revenueFor(def: FieldDef, fs: FieldState, action: ActionId, day: number): number {
  switch (action) {
    case 'ernten': {
      if (!fs.crop || fs.crop === 'mais') return 0;
      return Math.round(harvestTonnes(def, fs, day) * CROPS[fs.crop].pricePerT);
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
  state: Pick<GameState, 'day' | 'seeds' | 'storage'>,
): CheckResult {
  if (!fs || !fs.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
  const kindOk = action === 'maehen' ? def.kind === 'wiese' : action === 'abholzen' ? def.kind === 'wald' : action !== 'transport' && def.kind === 'acker';
  if (!MACHINES[machineType].actions.includes(action) || !kindOk) return { ok: false, reason: 'Maschine kann das nicht' };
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
    case 'duengen': {
      const st = fieldStage(def, fs, day);
      if (fs.crop === null) return { ok: false, reason: 'Es wächst nichts auf dem Feld' };
      if (st !== 'gesaet' && st !== 'wachsend') return { ok: false, reason: 'Zu spät zum Düngen' };
      if (fs.fertilized) return { ok: false, reason: 'Schon gedüngt' };
      const need = def.areaHa * FERT_PER_HA;
      if (state.storage.duenger < need) return { ok: false, reason: `Zu wenig Dünger (${de2(state.storage.duenger)} von ${de2(need)} t)` };
      return { ok: true };
    }
    case 'transport':
      return { ok: false, reason: 'Nicht auf Feldern möglich' };
    case 'maehen':
      return fieldStage(def, fs, day) === 'reif' ? { ok: true } : { ok: false, reason: 'Gras noch nicht mähbereit' };
    case 'abholzen':
      return fieldStage(def, fs, day) === 'reif' ? { ok: true } : { ok: false, reason: 'Wald noch nicht schlagreif' };
  }
}
