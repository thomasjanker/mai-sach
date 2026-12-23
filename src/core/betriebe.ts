// Kaufbare Betriebe: Annahme, Verarbeitung, Lager und Kundschaft.
import {
  BIOGAS, BUYERS, FUEL_PRICE_PER_L, GASTSTAETTE, GEMUESEHOF, GETRAENKEMARKT, GOODS, HOLZBETRIEB, OBSTHOF, PFERDEHOF, PRODUKT_QUELLE, SUPERMARKT,
  TANKSTELLE, VERARBEITUNG, isProduct, type BuyerKind, type GoodId, type VerarbeiterKind,
} from '../config/balance';
import { monthOf } from './clock';
import { formatEuro } from './format';
import type { Abnehmer, MapData } from './mapTypes';
import type { GameStore } from './store';
import type { BetriebState, GameState, Result } from './types';
import { nextTarget } from './verteilung';

const n = (v: number): string => Math.round(v).toLocaleString('de-DE');
const de1 = (v: number): string => v.toFixed(1).replace('.', ',');

/** Betriebe mit eigenem Vorrat nehmen nur bis zu dieser Menge je Ware an. */
export const VORRAT_T: Partial<Record<BuyerKind, number>> = {
  gaststaette: GASTSTAETTE.capT, supermarkt: SUPERMARKT.capT, pferdehof: PFERDEHOF.capT, gemuesehof: GEMUESEHOF.capT,
};

/** Bäckerei, Brauerei oder Getränkemarkt: Aus der gelieferten Ware wird eine andere. */
export const isVerarbeiter = (kind: BuyerKind): kind is VerarbeiterKind => kind in VERARBEITUNG;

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
    const v = VERARBEITUNG[b.kind];
    stock[v.product] = (stock[v.product] ?? 0) + t * v.productPerT;
    text = `${de1(t * v.productPerT)} t ${GOODS[v.product].name} warten dort auf den Lieferwagen.`;
  } else {
    stock[good] = (stock[good] ?? 0) + t;
    text = `Vorrat jetzt ${de1(stock[good]!)} t ${GOODS[good].name}.`;
  }
  store.emit('storage');
  return text;
}

/** Der eigene Betrieb mit dem größten Vorrat dieser Ware unter denen, in denen sie entsteht. */
export function productSource(store: GameStore, good: GoodId): Abnehmer | null {
  let best: Abnehmer | null = null;
  let most = 0;
  for (const [id, bs] of Object.entries(store.state.betriebe)) {
    const b = store.abnehmerById(id);
    if (!b || b.kind !== PRODUKT_QUELLE[good]) continue;
    const have = bs.stock[good] ?? 0;
    if (have > most) {
      most = have;
      best = b;
    }
  }
  return best;
}

/** Ladbarer Vorrat: Ernten liegen am Hof, Obst, Brot, Bier und Saft im Betrieb mit dem größten Vorrat (ohne den Saft für die Kunden im Markt). */
export function available(store: GameStore, good: GoodId): number {
  if (!isProduct(good)) return store.state.storage[good];
  const src = productSource(store, good);
  if (!src) return 0;
  const reserve = src.kind === 'getraenkemarkt' ? GETRAENKEMARKT.reserveT : 0;
  return Math.max(0, store.state.betriebe[src.id]!.stock[good]! - reserve);
}

/** Tagesernte einlagern; liefert, was Kunden heute ab Hof kaufen (t). */
function obsthofDay(store: GameStore, b: Abnehmer, bs: BetriebState, month: number): number {
  const s = OBSTHOF.sorten[b.obst!];
  const saison = s.months.includes(month);
  const stock = (bs.stock.obst ?? 0) + (saison ? s.perDayT : 0);
  if (stock <= 0) return 0;
  const wartet = saison && nextTarget(store, 'obst', stock) ? Math.min(stock, OBSTHOF.capT) : 0;
  bs.stock.obst = wartet;
  return stock - wartet;
}

/** Tageswechsel: Kundschaft der eigenen Betriebe und Tankstellen. */
export function runCustomersDay(store: GameStore): void {
  const st = store.state;
  const month = monthOf(st.day);
  const income = { gaeste: 0, reitstunden: 0, hofladen: 0, abhof: 0, getraenkemarkt: 0, supermarkt: 0, tankstelle: 0 };
  /** Bis zu perDay Tonnen aus dem Vorrat verbrauchen; liefert die Menge. */
  const take = (bs: BetriebState, g: GoodId, perDay: number): number => {
    const have = bs.stock[g] ?? 0;
    const t = Math.min(have, perDay);
    if (t > 0) bs.stock[g] = have - t;
    return t;
  };
  for (const [id, bs] of Object.entries(st.betriebe)) {
    const b = store.abnehmerById(id);
    if (b?.kind === 'gaststaette' || b?.kind === 'supermarkt') {
      const v = b.kind === 'gaststaette' ? GASTSTAETTE : SUPERMARKT;
      const key = b.kind === 'gaststaette' ? 'gaeste' : 'supermarkt';
      for (const g of BUYERS[b.kind].goods) income[key] += take(bs, g, v.perDay[g]!) * v.guestPricePerT[g]!;
    } else if (b?.kind === 'pferdehof') income.reitstunden += take(bs, 'heu', PFERDEHOF.perDayT) * PFERDEHOF.pricePerT;
    else if (b?.kind === 'gemuesehof') income.hofladen += take(bs, 'kartoffel', GEMUESEHOF.perDayT) * GEMUESEHOF.pricePerT;
    else if (b?.kind === 'getraenkemarkt') income.getraenkemarkt += take(bs, 'saft', GETRAENKEMARKT.perDayT) * GETRAENKEMARKT.pricePerT;
    else if (b?.kind === 'obsthof') income.abhof += obsthofDay(store, b, bs, month) * OBSTHOF.pricePerT;
  }
  income.tankstelle = st.tankstellen.length * TANKSTELLE.kundenLPerDay * (FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL);
  let total = 0;
  for (const [key, euro] of Object.entries(income) as [keyof typeof income, number][]) {
    if (euro <= 0) continue;
    total += euro;
    store.record(key, euro);
  }
  store.emit('storage'); // auch ohne Einnahmen: Das Obst am Obsthof wird mehr
  if (total <= 0) return;
  st.money += total;
  st.totalRevenue += total;
  store.emit('money');
}

const owns = (state: GameState, map: Pick<MapData, 'abnehmer'>, pred: (kind: BuyerKind) => boolean): boolean =>
  map.abnehmer.some((b) => pred(b.kind) && b.id in state.betriebe);

/** Warum der Spieler Betriebe dieser Art noch nicht kaufen darf; null = er darf. */
export function kaufSperre(state: GameState, map: Pick<MapData, 'abnehmer'>, kind: BuyerKind): string | null {
  if (kind === 'gaststaette' && !owns(state, map, isVerarbeiter)) return 'Gaststätten gibt es erst mit einer eigenen Bäckerei, der Brauerei oder dem Getränkemarkt';
  if (kind === 'getraenkemarkt' && !owns(state, map, (k) => k === 'obsthof')) return 'Den Getränkemarkt gibt es erst mit einem eigenen Obsthof';
  return null;
}
