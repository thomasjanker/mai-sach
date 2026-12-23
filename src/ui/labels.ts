import {
  BIOGAS, BUYERS, CROPS, DAYS_PER_MONTH, GEMUESEHOF, GOODS, GOOD_IDS, HOLZBETRIEB, MACHINES, OBSTHOF, PFERDEHOF, VERARBEITUNG, VERKAUF,
  type ActionId, type BuyerKind, type CropId, type GoodId,
} from '../config/balance';
import { isVerkauf } from '../core/betriebe';
import { aufzaehlung, formatEuro, formatHa, formatKwh } from '../core/format';
import { cargoGood } from '../core/stock';
import { formatMonths } from '../core/clock';
import type { Abnehmer, FieldDef } from '../core/mapTypes';
import type { GameStore } from '../core/store';
import type { FieldStage, FieldState, MachineState, Stock } from '../core/types';
import { spriteImage } from '../render/sprites';
import { el } from './dom';

export const KIND_LABEL = { acker: 'Acker', wiese: 'Wiese', wald: 'Wald' } as const;
export const ACTION_LABEL: Record<ActionId, string> = {
  saeen: 'Säen', ernten: 'Ernten', roden: 'Roden', haeckseln: 'Häckseln', maehen: 'Mähen', abholzen: 'Abholzen', transport: 'Waren liefern',
};
export const ACTION_VERB: Record<ActionId, string> = {
  saeen: 'Sät', ernten: 'Erntet', roden: 'Rodet', haeckseln: 'Häckselt', maehen: 'Mäht', abholzen: 'Holzt ab', transport: 'Liefert Waren',
};

/** Mouse-over: wann eine Frucht gesät wird und wie lange sie bis zur Ernte braucht. */
export function growTitle(crop: CropId): string {
  const c = CROPS[crop];
  return `${c.name}: Aussaat ${formatMonths(c.sowMonths)}, reift ${c.growDays} Tage (ca. ${Math.round(c.growDays / DAYS_PER_MONTH)} Monate)`;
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
    case 'heu': return 'Heu trocknet';
    case 'kahl': return 'Kahlschlag';
    case 'jung': return 'Junger Wald';
  }
}

/** Ladung in Worten, z. B. „12,0 t Gerste“. */
export const cargoText = (c: Stock): string =>
  GOOD_IDS.filter((g) => c[g] > 0).map((g) => `${formatHa(c[g])} t ${GOODS[g].name}`).join(', ');

export const machineLabel = (m: { id: string; type: keyof typeof MACHINES }): string => `${MACHINES[m.type].name} Nr. ${m.id.slice(1)}`;

export const machineName = (type: keyof typeof MACHINES): string => MACHINES[type].name;

export function machinePreview(type: keyof typeof MACHINES): HTMLImageElement {
  const { url, w, h } = spriteImage(MACHINES[type].sprite);
  return el('img', { class: 'preview', src: url, width: w, height: h, alt: '', draggable: 'false' });
}

export function machineStatus(store: GameStore, m: MachineState): string {
  const fname = m.job ? store.fieldById.get(m.job.fieldId)?.name ?? '' : '';
  const fmt = (v: number) => v.toFixed(1).replace('.', ',');
  const good = cargoGood(m.cargo);
  const zuhause = m.betrieb === null ? undefined : store.abnehmerById(m.betrieb)?.label;
  if (m.job?.pickup && m.status === 'anfahrt') return `Fährt zu ${store.abnehmerById(m.job.pickup)?.label}, um ${fmt(m.job.reserved)} t ${GOODS[m.job.good!].name} für ${store.abnehmerById(m.job.target ?? '')?.label} zu holen`;
  if (m.job?.action === 'transport' && m.status === 'anfahrt') return `Fährt ${fmt(m.cargo[good!])} t ${GOODS[good!].name} zu ${store.abnehmerById(m.job.target ?? '')?.label}`;
  if (m.status === 'rueckfahrt' && good) return `Fährt mit ${fmt(m.cargo[good])} t ${GOODS[good].name} zurück ${zuhause ? `zu ${zuhause}` : 'zum Hof'}`;
  switch (m.status) {
    case 'bereit': return zuhause ? `Bereit bei ${zuhause}` : 'Bereit am Hof';
    case 'anfahrt': return `Fährt zu ${fname}`;
    case 'arbeit': return `${ACTION_VERB[m.job!.action]} ${fname} – ${Math.min(100, Math.round((m.job!.workDone / Math.max(1, m.job!.workTotal)) * 100))} %`;
    case 'rueckfahrt': return zuhause ? `Fährt zurück zu ${zuhause}` : 'Fährt zum Hof';
    case 'zurTankstelle': return `Tank leer – fährt zur Tankstelle${m.tankStop ? ' ' + store.map.stations[m.tankStop.station]?.name : ''}`;
    case 'tankt': return `Tankt bei ${m.tankStop ? store.map.stations[m.tankStop.station]?.name : 'der Tankstelle'}`;
  }
}

export const fuelText = (m: MachineState): string => {
  const tank = MACHINES[m.type].tank;
  return `${Math.round((m.fuel / tank) * 100)} % (${Math.round(m.fuel)} von ${tank} l)`;
};

/** Was ein Betrieb mit der Ware macht (Kurzbeschreibung für Auswahlfeld, Rathaus und Anleitung); mit `b` für genau diesen Betrieb. */
export function betriebInfo(kind: BuyerKind, b: Pick<Abnehmer, 'produkt' | 'obst'> = {}): string {
  const de = (v: number) => v.toLocaleString('de-DE');
  if (kind === 'holzbetrieb') {
    const { brennholz, moebel } = HOLZBETRIEB.produkte;
    if (b.produkt) {
      const p = HOLZBETRIEB.produkte[b.produkt];
      return `Aus 1 t Holz werden ${de(p.perT)} t ${p.name}, die Kunden gleich dort kaufen (${formatEuro(p.pricePerT)}/t).`;
    }
    return `Aus 1 t Holz werden je nach Betrieb ${de(brennholz.perT)} t ${brennholz.name} (${formatEuro(brennholz.pricePerT)}/t) oder ${de(moebel.perT)} t ${moebel.name} (${formatEuro(moebel.pricePerT)}/t), die Kunden gleich dort kaufen.`;
  }
  if (kind === 'biogas') {
    return `Aus 1 t Mais werden ${formatKwh(BIOGAS.kwhPerT.mais!)} Biogas; eingespeist ins Gasnetz zu ${Math.round(BIOGAS.gasPricePerKwh * 100)} ct je kWh.`;
  }
  if (kind === 'pferdehof') {
    return `Täglich werden bis zu ${de(PFERDEHOF.perDayT)} t Heu verfüttert (Lager ${PFERDEHOF.capT} t); Reitstunden bringen ${formatEuro(PFERDEHOF.pricePerT)} je t.`;
  }
  if (kind === 'gemuesehof') {
    return `Im Hofladen kaufen Kunden täglich bis zu ${de(GEMUESEHOF.perDayT)} t Kartoffeln (${formatEuro(GEMUESEHOF.pricePerT)}/t); Lager ${GEMUESEHOF.capT} t.`;
  }
  if (kind === 'obsthof') {
    const sorten = b.obst ? [OBSTHOF.sorten[b.obst]] : Object.values(OBSTHOF.sorten);
    return `In der Saison entstehen täglich ${sorten.map((s) => `${de(s.perDayT)} t Fruchtsaft (${s.name}, ${formatMonths(s.months)})`).join(' oder ')}; bis zu ${OBSTHOF.capT} t warten auf den Lieferwagen, den Rest kaufen Kunden ab Hof (${formatEuro(OBSTHOF.pricePerT)}/t).`;
  }
  if (isVerkauf(kind)) {
    const v = VERKAUF[kind];
    const sale = BUYERS[kind].goods.map((g) => `${de(v.perDay[g]!)} t ${GOODS[g].name} (${formatEuro(v.guestPricePerT[g]!)}/t)`);
    return `${kind === 'gaststaette' ? 'Gäste' : 'Kunden'} kaufen täglich bis zu ${aufzaehlung(sale)}; Lager ${v.capT} t je Ware.`;
  }
  const v = VERARBEITUNG[kind];
  const produkte = (Object.entries(v.products) as [GoodId, number][]).map(([p, je]) => `${de(je)} t ${GOODS[p].name}`);
  return `Aus 1 t ${GOODS[v.input].name} werden ${aufzaehlung(produkte)}.`;
}
