// Kaufbare Betriebe: Annahme, Verarbeitung, Lager und Kundschaft.
import {
  BETRIEB_FAHRZEUG, BIOGAS, BUYERS, FUEL_PRICE_PER_L, GEMUESEHOF, GOODS, HOLZBETRIEB, MACHINES, OBSTHOF, PFERDEHOF, PRODUKT_QUELLE, RAW_GOOD_IDS,
  TANKSTELLE, VERARBEITUNG, VERKAUF, isProduct, produkteVon, type BuyerKind, type CropId, type GoodId, type VerarbeiterKind, type VerkaufKind,
} from '../config/balance';
import { monthOf } from './clock';
import { maschineFuer, missingMachine } from './fields';
import { aufzaehlung, formatEuro } from './format';
import type { Abnehmer, MapData } from './mapTypes';
import type { GameStore } from './store';
import type { BetriebState, GameState, MachineState, Result } from './types';
import { nextTarget } from './verteilung';

const n = (v: number): string => Math.round(v).toLocaleString('de-DE');
const de1 = (v: number): string => v.toFixed(1).replace('.', ',');

/** Betriebe mit eigenem Vorrat nehmen nur bis zu dieser Menge je Ware an. */
export const VORRAT_T: Partial<Record<BuyerKind, number>> = {
  ...Object.fromEntries(Object.entries(VERKAUF).map(([kind, v]) => [kind, v.capT])), pferdehof: PFERDEHOF.capT, gemuesehof: GEMUESEHOF.capT,
};

/** Bäckerei, Brauerei oder Viehzucht: Aus der gelieferten Ware werden andere. */
export const isVerarbeiter = (kind: BuyerKind): kind is VerarbeiterKind => kind in VERARBEITUNG;
/** Betriebe, in denen Kunden oder Gäste aus dem Vorrat kaufen. */
export const isVerkauf = (kind: BuyerKind): kind is VerkaufKind => kind in VERKAUF;

/**
 * Nimmt der Betrieb eines Spielers diese Ware an? `rival` ist gesetzt, wenn ein Mitspieler liefert:
 * Ladung in t und Konto des Besitzers, der sie bezahlen muss.
 */
export function betriebAccepts(b: Abnehmer, bs: Pick<BetriebState, 'open' | 'stock'>, good: GoodId, rival?: { money: number; tonnes: number }): Result {
  if (rival && !bs.open) return { ok: false, reason: 'nimmt keine Lieferungen von Mitspielern an' };
  if (rival && rival.money < rival.tonnes * GOODS[good].pricePerT) return { ok: false, reason: 'kann die Lieferung nicht bezahlen' };
  // Geprüft wird vor der Fahrt: eine Ladung darf die Lagergrenze überschreiten.
  if ((bs.stock[good] ?? 0) >= (VORRAT_T[b.kind] ?? Infinity)) return { ok: false, reason: `Lager für ${GOODS[good].name} ist voll` };
  return { ok: true };
}

/** Nimmt dieser Abnehmer so viele Tonnen der Ware von diesem Spieler an? Unverkaufte Betriebe nehmen immer an. */
export function annahme(store: GameStore, b: Abnehmer, good: GoodId, tonnes: number): Result {
  const own = store.state.betriebe[b.id];
  if (own) return betriebAccepts(b, own, good);
  const holder = store.world.betriebOwner(b.id);
  if (!holder) return { ok: true };
  return betriebAccepts(b, holder.betriebe.find((x) => x.id === b.id)!, good, { money: holder.money, tonnes });
}

/** Kann man so viele Tonnen der Ware dorthin liefern? */
export const deliveryAccepted = (store: GameStore, b: Abnehmer, good: GoodId, tonnes: number): boolean => annahme(store, b, good, tonnes).ok;

/** Verarbeitung von t Tonnen im Betrieb dieses Spielers (er muss ihm gehören); liefert den Meldungstext. */
export function processDelivery(store: GameStore, b: Abnehmer, good: GoodId, t: number): string {
  const st = store.state;
  const stock = st.betriebe[b.id]!.stock;
  let text: string;
  if (b.kind === 'biogas') {
    const kwh = t * BIOGAS.kwhPerT[good]!;
    const income = kwh * BIOGAS.gasPricePerKwh;
    st.money += income;
    st.totalRevenue += income;
    store.record('biogas', income);
    store.emit('money');
    text = `${n(kwh)} kWh Biogas ins Gasnetz eingespeist: +${formatEuro(income)}.`;
  } else if (b.kind === 'holzbetrieb') {
    const produkt = HOLZBETRIEB.produkte[b.produkt!];
    const menge = t * produkt.perT;
    const income = menge * produkt.pricePerT;
    st.money += income;
    st.totalRevenue += income;
    store.record('holzprodukte', income);
    store.emit('money');
    text = `${de1(menge)} t ${produkt.name} verkauft: +${formatEuro(income)}.`;
  } else if (isVerarbeiter(b.kind)) {
    const produkte = Object.entries(VERARBEITUNG[b.kind].products) as [GoodId, number][];
    for (const [p, je] of produkte) stock[p] = (stock[p] ?? 0) + t * je;
    text = `${aufzaehlung(produkte.map(([p, je]) => `${de1(t * je)} t ${GOODS[p].name}`))} warten dort auf den Lieferwagen.`;
  } else {
    stock[good] = (stock[good] ?? 0) + t;
    text = `Vorrat jetzt ${de1(stock[good]!)} t ${GOODS[good].name}.`;
  }
  store.emit('storage');
  return text;
}

/** Waren, die ein Lieferwagen dieses Standorts fährt: am Hof (null) die Ernten, in einem Betrieb dessen Produkte. */
export const ladeWaren = (store: GameStore, ort: string | null): GoodId[] => {
  if (ort === null) return RAW_GOOD_IDS;
  const b = store.abnehmerById(ort); // fehlt er in einer neuen Karte, gibt es dort nichts zu holen
  return b ? produkteVon(b.kind) : [];
};

/** Vorrat dieser Ware an einem Standort (t). */
export const vorratAn = (store: GameStore, good: GoodId, ort: string | null): number =>
  ort === null ? store.state.storage[good] : store.state.betriebe[ort]?.stock[good] ?? 0;

/** Größter abholbereiter Vorrat dieser Ware: Ernten am Hof, Produkte in den Betrieben, in denen sie entstehen. */
export function available(store: GameStore, good: GoodId): number {
  if (!isProduct(good)) return store.state.storage[good];
  let most = 0;
  for (const id of Object.keys(store.state.betriebe)) {
    if (store.abnehmerById(id)?.kind === PRODUKT_QUELLE[good]) most = Math.max(most, vorratAn(store, good, id));
  }
  return most;
}

/** Tagesernte einlagern; liefert, was Kunden heute ab Hof kaufen (t). */
function obsthofDay(store: GameStore, b: Abnehmer, bs: BetriebState, month: number): number {
  const s = OBSTHOF.sorten[b.obst!];
  const saison = s.months.includes(month);
  const stock = (bs.stock.saft ?? 0) + (saison ? s.perDayT : 0);
  if (stock <= 0) return 0;
  const wartet = saison && nextTarget(store, 'saft', stock) ? Math.min(stock, OBSTHOF.capT) : 0;
  bs.stock.saft = wartet;
  return stock - wartet;
}

/** Tageswechsel: Kundschaft der eigenen Betriebe und Tankstellen. */
export function runCustomersDay(store: GameStore): void {
  const st = store.state;
  const month = monthOf(st.day);
  const income = { gaeste: 0, reitstunden: 0, hofladen: 0, abhof: 0, getraenkemarkt: 0, supermarkt: 0, metzger: 0, tankstelle: 0 };
  /** Bis zu perDay Tonnen aus dem Vorrat verbrauchen; liefert die Menge. */
  const take = (bs: BetriebState, g: GoodId, perDay: number): number => {
    const have = bs.stock[g] ?? 0;
    const t = Math.min(have, perDay);
    if (t > 0) bs.stock[g] = have - t;
    return t;
  };
  for (const [id, bs] of Object.entries(st.betriebe)) {
    const b = store.abnehmerById(id);
    if (b && isVerkauf(b.kind)) {
      const v = VERKAUF[b.kind];
      const key = b.kind === 'gaststaette' ? 'gaeste' : b.kind;
      for (const g of BUYERS[b.kind].goods) income[key] += take(bs, g, v.perDay[g]!) * v.guestPricePerT[g]!;
    } else if (b?.kind === 'pferdehof') income.reitstunden += take(bs, 'heu', PFERDEHOF.perDayT) * PFERDEHOF.pricePerT;
    else if (b?.kind === 'gemuesehof') income.hofladen += take(bs, 'kartoffel', GEMUESEHOF.perDayT) * GEMUESEHOF.pricePerT;
    else if (b?.kind === 'obsthof') income.abhof += obsthofDay(store, b, bs, month) * OBSTHOF.pricePerT;
  }
  income.tankstelle = st.tankstellen.length * TANKSTELLE.kundenLPerDay * (FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL);
  let total = 0;
  for (const [key, euro] of Object.entries(income) as [keyof typeof income, number][]) {
    if (euro <= 0) continue;
    total += euro;
    store.record(key, euro);
  }
  store.emit('storage'); // auch ohne Einnahmen: Der Saft am Obsthof wird mehr
  if (total <= 0) return;
  st.money += total;
  st.totalRevenue += total;
  store.emit('money');
}

const owns = (state: GameState, map: Pick<MapData, 'abnehmer'>, pred: (kind: BuyerKind) => boolean): boolean =>
  map.abnehmer.some((b) => pred(b.kind) && b.id in state.betriebe);

/** Was dem Spieler fehlt, um diese Ware selbst zu liefern (Maschine oder Betriebsart); null = er kann es. */
function fehltFuer(state: GameState, map: Pick<MapData, 'abnehmer'>, machines: readonly Pick<MachineState, 'type'>[], good: GoodId): string | null {
  const quelle = PRODUKT_QUELLE[good];
  if (quelle) return owns(state, map, (k) => k === quelle) ? null : BUYERS[quelle].name;
  if (good === 'heu' || good === 'holz') {
    const action = good === 'heu' ? 'maehen' : 'abholzen';
    return machines.some((m) => MACHINES[m.type].actions.includes(action)) ? null : MACHINES[maschineFuer(action)].name;
  }
  const missing = missingMachine(machines, good as CropId);
  return missing && MACHINES[missing].name;
}

/**
 * Warum der Spieler Betriebe dieser Art noch nicht kaufen darf; null = er darf. Er muss mindestens eine Ware, die sie
 * annehmen, selbst liefern können; das mitgelieferte Fahrzeug zählt mit.
 */
export function kaufSperre(state: GameState, map: Pick<MapData, 'abnehmer'>, kind: BuyerKind): string | null {
  const fahrzeug = BETRIEB_FAHRZEUG[kind];
  const machines = fahrzeug ? [...state.machines, { type: fahrzeug }] : state.machines;
  const fehlt: string[] = [];
  for (const good of BUYERS[kind].goods) {
    const was = fehltFuer(state, map, machines, good);
    if (was === null) return null;
    fehlt.push(`${was} (${GOODS[good].name})`);
  }
  return fehlt.length ? `${BUYERS[kind].plural} gibt es erst, wenn du sie beliefern kannst. Es fehlt: ${fehlt.join(' oder ')}` : null;
}
