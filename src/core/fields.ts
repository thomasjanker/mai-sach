import {
  CROPS, GRAS, LEASE_YEAR_DAYS, MACHINES, MACHINE_IDS, OVERRIPE_AFTER_DAYS, OVERRIPE_DECAY_DAYS, OVERRIPE_MIN_FACTOR, RENT_PER_HA_YEAR, WALD,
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
  if (fs.heu > 0) return 'heu';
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

export function newFieldState(day: number): FieldState {
  return {
    owned: true, leasedAt: day, endsAt: null, reminded: false,
    crop: null, sownAt: 0, lastCut: -9999, heu: 0, clearedAt: null, lockedBy: null, assigned: {}, anbau: null, autoWarnDay: -9999,
  };
}

export type ErnteAktion = 'ernten' | 'roden' | 'haeckseln';
const ERNTE_AKTIONEN: ErnteAktion[] = ['ernten', 'roden', 'haeckseln'];

/** Aufgaben, die auf einem Feld dieser Art möglich sind. */
export function actionsForKind(kind: FieldDef['kind']): ActionId[] {
  return kind === 'acker' ? ['saeen', ...ERNTE_AKTIONEN] : kind === 'wiese' ? ['maehen'] : ['abholzen'];
}

/** Womit diese Frucht geerntet wird: Kartoffeln brauchen den Roder, Mais den Häcksler, alles andere den Mähdrescher. */
export const harvestAction = (crop: CropId): ErnteAktion => (crop === 'kartoffel' ? 'roden' : crop === 'mais' ? 'haeckseln' : 'ernten');

/** Die Maschine, die diese Aufgabe erledigt. */
export const maschineFuer = (action: ActionId): MachineTypeId => MACHINE_IDS.find((id) => MACHINES[id].actions.includes(action))!;

/** Maschine, die für den Anbau dieser Frucht noch fehlt: Man braucht eine zum Säen und eine zum Ernten. */
export function missingMachine(machines: readonly Pick<GameState['machines'][number], 'type'>[], crop: CropId): MachineTypeId | null {
  const can = (type: MachineTypeId, action: ActionId) => MACHINES[type].actions.includes(action);
  const action = (['saeen', harvestAction(crop)] as const).find((a) => !machines.some((m) => can(m.type, a)));
  return action ? maschineFuer(action) : null;
}

/** Grund, warum diese Frucht mangels Maschine nicht angebaut werden kann (auch kein Saatgut dafür), sonst null. */
export function anbauSperre(machines: GameState['machines'], crop: CropId): string | null {
  const missing = missingMachine(machines, crop);
  return missing && `Für ${CROPS[crop].name} fehlt dir: ${MACHINES[missing].name}`;
}

/** Aufgaben, die auf diesem gepachteten Feld anstehen können: jede Ernteaktion nur, wenn Frucht, Anbau oder Zuordnung es verlangen. */
export function relevantActions(kind: FieldDef['kind'], fs: Pick<FieldState, 'crop' | 'anbau' | 'assigned'>): ActionId[] {
  const crops = [fs.crop, fs.anbau].filter((c) => c !== null);
  const needed = new Set<ActionId>(crops.length ? crops.map(harvestAction) : ['ernten']);
  return actionsForKind(kind).filter((a) => !(ERNTE_AKTIONEN as ActionId[]).includes(a) || needed.has(a) || fs.assigned[a] !== undefined);
}

/** Was heute auf dem Feld gesät werden soll: die gewählte Frucht, wenn gerade ihre Aussaatzeit ist. */
export const sowableCrop = (fs: Pick<FieldState, 'anbau'>, day: number): CropId | null =>
  fs.anbau && CROPS[fs.anbau].sowMonths.includes(monthOf(day)) ? fs.anbau : null;

/** Nächster Jahrestag der Pachtung nach `day`: so lange läuft das aktuelle Pachtjahr. */
export const leaseYearEnd = (fs: Pick<FieldState, 'leasedAt'>, day: number): number =>
  fs.leasedAt + LEASE_YEAR_DAYS * (Math.floor((day - fs.leasedAt) / LEASE_YEAR_DAYS) + 1);

export const rentPerYear = (def: FieldDef): number => Math.round(def.areaHa * RENT_PER_HA_YEAR[def.kind]);

/** Erntemenge in t, wenn jetzt geerntet würde. */
export function harvestTonnes(def: FieldDef, fs: FieldState, day: number): number {
  if (!fs.crop) return 0;
  return def.areaHa * CROPS[fs.crop].yieldT * yieldFactor(fs, day);
}

const de2 = (v: number) => v.toFixed(2).replace('.', ',');

export type CheckResult = { ok: true } | { ok: false; reason: string };

export function checkAction(
  def: FieldDef, fs: FieldState | undefined, machineType: MachineTypeId, action: ActionId, crop: CropId | null,
  state: Pick<GameState, 'day' | 'seeds' | 'machines'>,
): CheckResult {
  if (!fs || !fs.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
  const kindOk = action === 'maehen' ? def.kind === 'wiese' : action === 'abholzen' ? def.kind === 'wald' : action !== 'transport' && def.kind === 'acker';
  if (!MACHINES[machineType].actions.includes(action) || !kindOk) return { ok: false, reason: 'Maschine kann das nicht' };
  if (fs.lockedBy !== null) return { ok: false, reason: 'Feld wird bereits bearbeitet' };
  const day = state.day;
  switch (action) {
    case 'saeen': {
      if (!crop) return { ok: false, reason: 'Keine Frucht gewählt' };
      const locked = anbauSperre(state.machines, crop);
      if (locked) return { ok: false, reason: locked };
      if (fs.crop !== null) return { ok: false, reason: 'Feld ist nicht brach' };
      const c = CROPS[crop];
      if (!c.sowMonths.includes(monthOf(day))) return { ok: false, reason: `Nicht in der Aussaatzeit (${formatMonths(c.sowMonths)})` };
      if (state.seeds[crop] < def.areaHa)
        return { ok: false, reason: `Zu wenig Saatgut (${de2(state.seeds[crop])} von ${de2(def.areaHa)} ha)` };
      return { ok: true };
    }
    case 'ernten':
    case 'roden':
    case 'haeckseln': {
      const st = fieldStage(def, fs, day);
      if (st !== 'reif' && st !== 'ueberreif') return { ok: false, reason: 'Noch nicht erntereif' };
      const noetig = harvestAction(fs.crop!);
      if (noetig === action) return { ok: true };
      // Braucht die Frucht eine Spezialmaschine, nennt der Grund sie; sonst, was die gewählte Maschine allein erntet.
      if (noetig !== 'ernten') return { ok: false, reason: `${CROPS[fs.crop!].name} erntet nur der ${MACHINES[maschineFuer(noetig)].name}` };
      return { ok: false, reason: action === 'roden' ? 'Der Kartoffelroder erntet nur Kartoffeln' : 'Der Maishäcksler erntet nur Mais' };
    }
    case 'transport':
      return { ok: false, reason: 'Nicht auf Feldern möglich' };
    case 'maehen':
      return fieldStage(def, fs, day) === 'reif' ? { ok: true } : { ok: false, reason: 'Gras noch nicht mähbereit' };
    case 'abholzen':
      return fieldStage(def, fs, day) === 'reif' ? { ok: true } : { ok: false, reason: 'Wald noch nicht schlagreif' };
  }
}
