import { BETRIEB_PRICE, CROPS, CROP_IDS, GOODS, GOOD_IDS, MACHINES, TANKSTELLE, WERT_FACTOR } from '../config/balance';
import { plantPrice } from './energy';
import type { GameStore } from './store';
import type { Score } from './world';

/** Vermögen: Geld plus halber Kaufpreis von Maschinen, Kraftwerken, Betrieben und Tankstellen plus Wert von Lager und Saatgut. */
export function scoreOf(store: GameStore): Score {
  const s = store.state;
  let v = s.money;
  for (const m of s.machines) v += MACHINES[m.type].price * WERT_FACTOR;
  for (const id of s.energie.plants) {
    const k = store.kraftwerkById(id);
    if (k) v += plantPrice(k) * WERT_FACTOR;
  }
  for (const [id, bs] of Object.entries(s.betriebe)) {
    const b = store.abnehmerById(id);
    if (b) v += BETRIEB_PRICE[b.kind] * WERT_FACTOR;
    for (const g of GOOD_IDS) v += (bs.stock[g] ?? 0) * GOODS[g].pricePerT;
  }
  v += s.tankstellen.length * TANKSTELLE.price * WERT_FACTOR;
  for (const g of GOOD_IDS) v += s.storage[g] * GOODS[g].pricePerT;
  for (const c of CROP_IDS) v += s.seeds[c] * CROPS[c].seedPricePerHa;
  return {
    vermoegen: Math.round(v),
    geld: Math.round(s.money),
    einnahmen: s.totalRevenue,
    flaecheHa: store.ownedAreaHa(),
    maschinen: s.machines.length,
    kraftwerke: s.energie.plants.length,
    betriebe: Object.keys(s.betriebe).length + s.tankstellen.length,
  };
}
