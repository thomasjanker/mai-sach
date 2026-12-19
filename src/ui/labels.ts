import { CROPS, DAYS_PER_MONTH, MACHINES, type ActionId, type CropId } from '../config/balance';
import { formatDate, monthName } from '../core/clock';
import type { FieldDef } from '../core/mapTypes';
import type { GameStore } from '../core/store';
import type { FieldStage, FieldState, MachineState } from '../core/types';

export const KIND_LABEL = { acker: 'Acker', wiese: 'Wiese', wald: 'Wald' } as const;
export const ACTION_LABEL: Record<ActionId, string> = {
  saeen: 'Säen', ernten: 'Ernten', maehen: 'Mähen', abholzen: 'Abholzen', duengen: 'Düngen', transport: 'Mais liefern',
};
export const ACTION_VERB: Record<ActionId, string> = {
  saeen: 'Sät', ernten: 'Erntet', maehen: 'Mäht', abholzen: 'Holzt ab', duengen: 'Düngt', transport: 'Liefert Mais',
};

/** Mouse-over: wie lange eine Frucht bis zur Ernte braucht. `sowDay`: Aussaat an diesem Tag, `sowMonth`: Aussaat irgendwann in diesem Monat (0–11). */
export function growTitle(crop: CropId, when?: { sowDay?: number; sowMonth?: number }): string {
  const c = CROPS[crop];
  let t = `${c.name}: reift ${c.growDays} Tage nach der Aussaat (ca. ${Math.round(c.growDays / DAYS_PER_MONTH)} Monate)`;
  if (when?.sowDay !== undefined) t += `\nBei Aussaat heute erntereif ab ${formatDate(when.sowDay + c.growDays)}`;
  else if (when?.sowMonth !== undefined) t += `\nBei Aussaat im ${monthName(when.sowMonth)} erntereif ab ${monthName((when.sowMonth + Math.floor(c.growDays / DAYS_PER_MONTH)) % 12)}`;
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

export const machineLabel = (m: { id: string; type: keyof typeof MACHINES }): string => `${MACHINES[m.type].name} Nr. ${m.id.slice(1)}`;

export const machineName = (type: keyof typeof MACHINES): string => MACHINES[type].name;

export function machineStatus(store: GameStore, m: MachineState): string {
  const fname = m.job ? store.fieldById.get(m.job.fieldId)?.name ?? '' : '';
  const fmt = (v: number) => v.toFixed(1).replace('.', ',');
  if (m.job?.action === 'transport' && m.status === 'anfahrt') return `Fährt ${fmt(m.cargo.mais)} t Mais zur ${store.biogasById(m.job.target ?? '')?.label ?? 'Biogasanlage'}`;
  if (m.status === 'rueckfahrt' && m.cargo.duenger > 0) return `Fährt mit ${fmt(m.cargo.duenger)} t Dünger zum Hof`;
  if (m.status === 'rueckfahrt' && m.cargo.mais > 0) return `Fährt mit ${fmt(m.cargo.mais)} t Mais zurück zum Hof`;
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
