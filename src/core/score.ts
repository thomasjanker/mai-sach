import { BRAUEREI, CROPS, CROP_IDS, GOODS, GOOD_IDS, MACHINES, SELL_FACTOR } from '../config/balance';
import { plantPrice } from './energy';
import type { GameStore } from './store';
import type { Score } from './world';

/** Vermögen: Geld plus Verkaufswert von Maschinen, Kraftwerken und Brauerei plus Wert von Lager und Saatgut. */
export function scoreOf(store: GameStore): Score {
  const s = store.state;
  let v = s.money;
  for (const m of s.machines) v += MACHINES[m.type].price * SELL_FACTOR;
  for (const id of Object.keys(s.energie.plants)) {
    const k = store.kraftwerkById(id);
    if (k) v += plantPrice(k) * SELL_FACTOR;
  }
  if (s.brauerei.owned) v += BRAUEREI.price * SELL_FACTOR;
  for (const g of GOOD_IDS) v += s.storage[g] * GOODS[g].pricePerT;
  for (const c of CROP_IDS) v += s.seeds[c] * CROPS[c].seedPricePerHa;
  return {
    vermoegen: Math.round(v),
    geld: Math.round(s.money),
    einnahmen: s.totalRevenue,
    flaecheHa: store.ownedAreaHa(),
    maschinen: s.machines.length,
    kraftwerke: Object.keys(s.energie.plants).length,
  };
}
