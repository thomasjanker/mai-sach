// Kaufbare Betriebe: Annahme, Verarbeitung, Lager und Gäste.
import {
  BIOGAS, FERT_PER_T, GASTSTAETTE, GOODS, PRODUCT_IDS, VERARBEITUNG, isProduct,
  type GoodId,
} from '../config/balance';
import { addBiogasPower, usePower } from './energy';
import { formatEuro } from './format';
import type { Abnehmer, MapData } from './mapTypes';
import type { GameStore } from './store';
import type { BetriebState, GameState, Result } from './types';

const n = (v: number): string => Math.round(v).toLocaleString('de-DE');
const de1 = (v: number): string => v.toFixed(1).replace('.', ',');

/** Nimmt der Betrieb eines Spielers diese Ware an (von ihm selbst oder von einem Mitspieler)? */
export function betriebAccepts(b: Abnehmer, bs: Pick<BetriebState, 'open' | 'stock'>, good: GoodId, fromRival: boolean): Result {
  if (fromRival && !bs.open) return { ok: false, reason: 'nimmt keine Lieferungen von Mitspielern an' };
  // Geprüft wird vor der Fahrt: eine Ladung darf die Lagergrenze überschreiten.
  if (b.kind === 'gaststaette' && (bs.stock[good] ?? 0) >= GASTSTAETTE.capT) return { ok: false, reason: `Lager für ${GOODS[good].name} ist voll` };
  return { ok: true };
}

/** Kann man die Ware dorthin liefern? Unverkaufte Betriebe nehmen immer an. */
export function deliveryAccepted(store: GameStore, b: Abnehmer, good: GoodId): boolean {
  const own = store.state.betriebe[b.id];
  if (own) return betriebAccepts(b, own, good, false).ok;
  const rival = store.world.betriebOwner(b.id)?.betriebe.find((x) => x.id === b.id);
  return rival ? betriebAccepts(b, rival, good, true).ok : true;
}

/** Verarbeitung von t Tonnen im Betrieb dieses Spielers (er muss ihm gehören); liefert den Meldungstext und den Gärrest in t. */
export function processDelivery(store: GameStore, b: Abnehmer, good: GoodId, t: number): { text: string; fert: number } {
  const stock = store.state.betriebe[b.id]!.stock;
  let text: string;
  let fert = 0;
  if (b.kind === 'biogas') {
    const kwh = t * BIOGAS.kwhPerT[good]!;
    const { fedIn, income } = addBiogasPower(store, kwh);
    fert = t * FERT_PER_T;
    text = `${n(kwh)} kWh Strom gehen in dein Stromlager${fedIn > 0 ? `, davon ${n(fedIn)} kWh eingespeist (+${formatEuro(income)})` : ''}.`;
  } else if (b.kind === 'gaststaette') {
    stock[good] = (stock[good] ?? 0) + t;
    text = `Vorrat jetzt ${de1(stock[good]!)} t ${GOODS[good].name}.`;
  } else {
    const v = VERARBEITUNG[b.kind];
    const power = usePower(store, b.id, t * v.kwhPerT);
    stock[v.product] = (stock[v.product] ?? 0) + t * v.productPerT;
    text = `${de1(t * v.productPerT)} t ${GOODS[v.product].name} warten dort auf den Kühllaster.`;
    text += power.fromGrid > 0
      ? ` Strom: ${n(power.kwh)} kWh, davon ${n(power.fromGrid)} kWh aus dem Netz zugekauft: −${formatEuro(power.cost)}.`
      : ` Strom: ${n(power.kwh)} kWh aus deinen Kraftwerken.`;
  }
  store.emit('storage');
  return { text, fert };
}

/** Eigene Bäckerei oder Brauerei mit dem größten Vorrat dieses Produkts. */
export function productSource(store: GameStore, good: GoodId): Abnehmer | null {
  let best: Abnehmer | null = null;
  let most = 0;
  for (const [id, bs] of Object.entries(store.state.betriebe)) {
    const b = store.abnehmerById(id);
    if (!b || (b.kind !== 'baeckerei' && b.kind !== 'brauerei') || VERARBEITUNG[b.kind].product !== good) continue;
    const have = bs.stock[good] ?? 0;
    if (have > most) {
      most = have;
      best = b;
    }
  }
  return best;
}

/** Ladbarer Vorrat: Ernten liegen am Hof, Brot und Bier im Betrieb mit dem größten Vorrat. */
export function available(store: GameStore, good: GoodId): number {
  if (!isProduct(good)) return store.state.storage[good];
  const src = productSource(store, good);
  return src ? store.state.betriebe[src.id]!.stock[good]! : 0;
}

/** Tageswechsel: In den eigenen Gaststätten kaufen die Gäste aus dem Vorrat. */
export function runGuestsDay(store: GameStore): void {
  const st = store.state;
  let total = 0;
  for (const [id, bs] of Object.entries(st.betriebe)) {
    if (store.abnehmerById(id)?.kind !== 'gaststaette') continue;
    for (const g of PRODUCT_IDS) {
      const have = bs.stock[g] ?? 0;
      const sold = Math.min(have, GASTSTAETTE.perDay[g]!);
      if (sold <= 0) continue;
      bs.stock[g] = have - sold;
      total += sold * GASTSTAETTE.guestPricePerT[g]!;
    }
  }
  if (total <= 0) return;
  st.money += total;
  st.totalRevenue += total;
  store.record('gaeste', total);
  store.emit('money');
  store.emit('storage');
}

/** Hat der Spieler eine eigene Bäckerei oder Brauerei (und damit etwas für einen Kühllaster)? */
export const ownsVerarbeiter = (state: GameState, map: Pick<MapData, 'abnehmer'>): boolean =>
  map.abnehmer.some((b) => (b.kind === 'baeckerei' || b.kind === 'brauerei') && b.id in state.betriebe);

