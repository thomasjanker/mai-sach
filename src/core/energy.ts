import { ENERGIE, DAYS_PER_MONTH } from '../config/balance';
import { monthOf } from './clock';
import type { Abnehmer, Kraftwerk, MapData } from './mapTypes';
import type { GameStore } from './store';
import type { EnergieState, EnergyFlows } from './types';

export const emptyFlows = (): EnergyFlows => ({
  produced: 0, direct: 0, fromStore: 0, fromGrid: 0, gridCost: 0, fedIn: 0, fedInIncome: 0, lost: 0, sold: 0, soldIncome: 0, bought: 0, boughtCost: 0,
});

/** Neuer Spielstand: noch ohne Kraftwerk. */
export const newEnergie = (): EnergieState => ({
  plants: {}, stored: 0, modules: 0, accounts: {},
  flows: { today: emptyFlows(), yesterday: emptyFlows(), total: emptyFlows() },
});

/** Betriebe, die für ihre Verarbeitung Strom brauchen: Bäckereien (Brot) und die Brauerei (Bier). */
export const needsPower = (b: Abnehmer): boolean => b.kind === 'baeckerei' || b.kind === 'brauerei';
export const consumersOf = (map: Pick<MapData, 'abnehmer'>): Abnehmer[] => map.abnehmer.filter(needsPower);

export const storeCapacity = (e: EnergieState): number => ENERGIE.baseStoreKwh + e.modules * ENERGIE.moduleKwh;
export const plantPrice = (k: Kraftwerk): number => k.kw * ENERGIE.pricePerKw[k.kind];

/** Erzeugung eines Kraftwerks an einem Tag in kWh. */
export function dailyYield(k: Kraftwerk, day: number): number {
  const month = monthOf(day);
  return k.kind === 'solar'
    ? (k.kw * ENERGIE.solarKwhPerKwpMonth[month]!) / DAYS_PER_MONTH
    : k.kw * 24 * ENERGIE.windCapacityFactor[month]!;
}

/** Jahresertrag in kWh (Richtwert für Listen). */
export const yearlyYield = (k: Kraftwerk): number =>
  k.kind === 'solar'
    ? k.kw * ENERGIE.solarKwhPerKwpMonth.reduce((a, b) => a + b, 0)
    : k.kw * 24 * DAYS_PER_MONTH * ENERGIE.windCapacityFactor.reduce((a, b) => a + b, 0);

export const shareSum = (shares: Record<string, number>): number => Object.values(shares).reduce((a, b) => a + b, 0);

function add(a: EnergyFlows, b: Partial<EnergyFlows>): void {
  for (const k of Object.keys(b) as (keyof EnergyFlows)[]) a[k] += b[k] ?? 0;
}
/** Verbuchung in „heute“ und „gesamt“. */
function book(e: EnergieState, d: Partial<EnergyFlows>): void {
  add(e.flows.today, d);
  add(e.flows.total, d);
}

/**
 * Tageswechsel: Die Kraftwerke erzeugen Strom. Der zugeteilte Anteil geht verlustfrei an den eigenen Betrieb (bis zur Obergrenze)
 * oder wird an den Betrieb eines Mitspielers verkauft, der Rest geht ins Stromlager (mit Verlust); was dort nicht mehr hineinpasst, wird eingespeist.
 */
export function runEnergyDay(store: GameStore, day: number): void {
  const st = store.state;
  const e = st.energie;
  e.flows.yesterday = e.flows.today;
  e.flows.today = emptyFlows();
  const cap = storeCapacity(e);
  let toStore = 0;
  let sold = 0;
  for (const k of store.map.kraftwerke) {
    const plant = e.plants[k.id];
    if (!plant) continue;
    const prod = dailyYield(k, day);
    book(e, { produced: prod });
    let rest = prod;
    for (const [cid, pct] of Object.entries(plant.shares)) {
      const part = (prod * pct) / 100;
      if (st.betriebe[cid]) {
        const acc = e.accounts[cid] ?? 0;
        const take = Math.min(part, Math.max(0, ENERGIE.accountCapKwh - acc));
        e.accounts[cid] = acc + take;
        rest -= take;
      } else {
        const take = store.world.sellPower(cid, part);
        rest -= take;
        sold += take;
      }
    }
    toStore += rest;
  }
  const lost = toStore * ENERGIE.storeLoss;
  e.stored += toStore - lost;
  let fedIn = 0;
  if (e.stored > cap) {
    fedIn = e.stored - cap;
    e.stored = cap;
  }
  const income = fedIn * ENERGIE.feedInPricePerKwh;
  book(e, { lost, fedIn, fedInIncome: income });
  if (income > 0) {
    st.money += income;
    st.totalRevenue += income;
    store.record('einspeisung', income);
  }
  const soldIncome = sold * ENERGIE.salePricePerKwh;
  if (soldIncome > 0) {
    st.money += soldIncome;
    st.totalRevenue += soldIncome;
    store.record('stromverkauf', soldIncome);
    book(e, { sold, soldIncome });
  }
  if (income + soldIncome > 0) store.emit('money');
  store.emit('energy');
}

/** Strom aus der eigenen Biogasanlage: ohne Verlust ins Stromlager; was nicht hineinpasst, wird eingespeist. */
export function addBiogasPower(store: GameStore, kwh: number): { fedIn: number; income: number } {
  const st = store.state;
  const e = st.energie;
  const room = Math.max(0, storeCapacity(e) - e.stored);
  e.stored += Math.min(kwh, room);
  const fedIn = Math.max(0, kwh - room);
  const income = fedIn * ENERGIE.feedInPricePerKwh;
  book(e, { produced: kwh, fedIn, fedInIncome: income });
  if (income > 0) {
    st.money += income;
    st.totalRevenue += income;
    store.record('einspeisung', income);
    store.emit('money');
  }
  store.emit('energy');
  return { fedIn, income };
}

/** Strom von einem Mitspieler für den eigenen Betrieb: bis zur Obergrenze abnehmen und bezahlen; liefert die angenommenen kWh. */
export function receivePower(store: GameStore, consumerId: string, kwh: number): number {
  const st = store.state;
  const e = st.energie;
  const acc = e.accounts[consumerId] ?? 0;
  const take = Math.min(kwh, Math.max(0, ENERGIE.accountCapKwh - acc));
  if (take <= 0) return 0;
  e.accounts[consumerId] = acc + take;
  const cost = take * ENERGIE.salePricePerKwh;
  st.money -= cost;
  store.record('stromeinkauf', -cost);
  book(e, { bought: take, boughtCost: cost });
  store.emit('money');
  store.emit('energy');
  return take;
}

export interface PowerUse { kwh: number; direct: number; fromStore: number; fromGrid: number; cost: number }

/** Strom für die Verarbeitung einer Lieferung: erst der zugeteilte Anteil des Abnehmers, dann das Stromlager, den Rest kauft man im Netz. */
export function usePower(store: GameStore, consumerId: string, kwh: number): PowerUse {
  const st = store.state;
  const e = st.energie;
  let need = kwh;
  const acc = e.accounts[consumerId] ?? 0;
  const direct = Math.min(acc, need);
  e.accounts[consumerId] = acc - direct;
  need -= direct;
  const fromStore = Math.min(e.stored, need);
  e.stored -= fromStore;
  need -= fromStore;
  const cost = need * ENERGIE.gridPricePerKwh;
  if (cost > 0) {
    st.money -= cost;
    store.record('netzstrom', -cost);
    store.emit('money');
  }
  book(e, { direct, fromStore, fromGrid: need, gridCost: cost });
  store.emit('energy');
  return { kwh, direct, fromStore, fromGrid: need, cost };
}
