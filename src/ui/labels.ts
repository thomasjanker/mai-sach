import { CROPS, DAYS_PER_MONTH, GOODS, GOOD_IDS, MACHINES, type ActionId, type CropId } from '../config/balance';
import { formatHa } from '../core/format';
import { cargoGood } from '../core/stock';
import { monthName } from '../core/clock';
import type { FieldDef } from '../core/mapTypes';
import type { GameStore } from '../core/store';
import type { FieldStage, FieldState, MachineState, Stock } from '../core/types';

export const KIND_LABEL = { acker: 'Acker', wiese: 'Wiese', wald: 'Wald' } as const;
export const ACTION_LABEL: Record<ActionId, string> = {
  saeen: 'Säen', ernten: 'Ernten', maehen: 'Mähen', abholzen: 'Abholzen', duengen: 'Düngen', transport: 'Waren liefern',
};
export const ACTION_VERB: Record<ActionId, string> = {
  saeen: 'Sät', ernten: 'Erntet', maehen: 'Mäht', abholzen: 'Holzt ab', duengen: 'Düngt', transport: 'Liefert Waren',
};

/** Mouse-over: wie lange eine Frucht bis zur Ernte braucht. `sowMonth`: Aussaat irgendwann in diesem Monat (0–11). */
export function growTitle(crop: CropId, when?: { sowMonth?: number }): string {
  const c = CROPS[crop];
  let t = `${c.name}: reift ${c.growDays} Tage nach der Aussaat (ca. ${Math.round(c.growDays / DAYS_PER_MONTH)} Monate)`;
  if (when?.sowMonth !== undefined) t += `\nBei Aussaat im ${monthName(when.sowMonth)} erntereif ab ${monthName((when.sowMonth + Math.floor(c.growDays / DAYS_PER_MONTH)) % 12)}`;
  return t;
}

export function stageLabel(def: FieldDef, stage: FieldStage, fs: FieldState | undefined): string {
  const crop = fs?.crop ? ` (${CROPS[fs.crop].name})` : '';
  switch (stage) {
    case 'brach': return 'Brach';
    case 'gesaet': return 'Gesät' + crop;
    case 'wachsend': return def.kind === 'acker' ? 'Wächst' + crop : 'Wächst';
    case 'reif': return def.kind === 'acker' ? 'Erntereif' + crop : def.kind === 'wiese' ? 'Mähbereit' : 'Schlagreif';
    case 'ueberreif': return 'Überreif' + crop;
    case 'fremd': return 'Nicht gepachtet';
    case 'gemaeht': return 'Gemäht';
    case 'kahl': return 'Kahlschlag';
    case 'jung': return 'Junger Wald';
  }
}

/** Ladung in Worten, z. B. „12,0 t Gerste“ oder „5,0 t Dünger“. */
export const cargoText = (c: Stock): string =>
  [...GOOD_IDS.map((g) => [g, GOODS[g].name] as const), ['duenger', 'Dünger'] as const].filter(([k]) => c[k] > 0).map(([k, name]) => `${formatHa(c[k])} t ${name}`).join(', ');

export const machineLabel = (m: { id: string; type: keyof typeof MACHINES }): string => `${MACHINES[m.type].name} Nr. ${m.id.slice(1)}`;

export const machineName = (type: keyof typeof MACHINES): string => MACHINES[type].name;

export function machineStatus(store: GameStore, m: MachineState): string {
  const fname = m.job ? store.fieldById.get(m.job.fieldId)?.name ?? '' : '';
  const fmt = (v: number) => v.toFixed(1).replace('.', ',');
  const good = cargoGood(m.cargo);
  if (m.job?.pickup && m.status === 'anfahrt') return `Fährt zur ${store.abnehmerById(m.job.pickup)?.label}, um ${fmt(m.job.reserved)} t Bier für ${store.abnehmerById(m.job.target ?? '')?.label} zu holen`;
  if (m.job?.action === 'transport' && m.status === 'anfahrt') return `Fährt ${fmt(m.cargo[good!])} t ${GOODS[good!].name} zu ${store.abnehmerById(m.job.target ?? '')?.label}`;
  if (m.status === 'rueckfahrt' && m.cargo.duenger > 0) return `Fährt mit ${fmt(m.cargo.duenger)} t Dünger zum Hof`;
  if (m.status === 'rueckfahrt' && good) return `Fährt mit ${fmt(m.cargo[good])} t ${GOODS[good].name} zurück zum Hof`;
  switch (m.status) {
    case 'bereit': return 'Bereit am Hof';
    case 'anfahrt': return `Fährt zu ${fname}`;
    case 'arbeit': return `${ACTION_VERB[m.job!.action]} ${fname} – ${Math.min(100, Math.round((m.job!.workDone / Math.max(1, m.job!.workTotal)) * 100))} %`;
    case 'rueckfahrt': return 'Fährt zum Hof';
    case 'zurTankstelle': return `Tank leer – fährt zur Tankstelle${m.tankStop ? ' ' + store.map.stations[m.tankStop.station]?.name : ''}`;
    case 'tankt': return `Tankt bei ${m.tankStop ? store.map.stations[m.tankStop.station]?.name : 'der Tankstelle'}`;
  }
}

export const fuelText = (m: MachineState): string => {
  const tank = MACHINES[m.type].tank;
  return `${Math.round((m.fuel / tank) * 100)} % (${Math.round(m.fuel)} von ${tank} l)`;
};
