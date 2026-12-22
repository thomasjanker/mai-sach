import { ENERGIE, DAYS_PER_MONTH } from '../config/balance';
import { monthOf } from './clock';
import type { Kraftwerk } from './mapTypes';
import type { GameStore } from './store';
import type { EnergieState, EnergyFlows } from './types';

export const emptyFlows = (): EnergyFlows => ({ produced: 0, income: 0 });

/** Neuer Spielstand: noch ohne Kraftwerk. */
export const newEnergie = (): EnergieState => ({
  plants: [],
  flows: { today: emptyFlows(), yesterday: emptyFlows(), total: emptyFlows() },
});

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

/** Tageswechsel: Die Kraftwerke erzeugen Strom, der sofort an den Netzbetreiber verkauft wird. */
export function runEnergyDay(store: GameStore, day: number): void {
  const st = store.state;
  const e = st.energie;
  e.flows.yesterday = e.flows.today;
  e.flows.today = emptyFlows();
  let produced = 0;
  for (const k of store.map.kraftwerke) if (e.plants.includes(k.id)) produced += dailyYield(k, day);
  if (produced > 0) {
    const income = produced * ENERGIE.feedInPricePerKwh;
    for (const flows of [e.flows.today, e.flows.total]) {
      flows.produced += produced;
      flows.income += income;
    }
    st.money += income;
    st.totalRevenue += income;
    store.record('einspeisung', income);
    store.emit('money');
  }
  store.emit('energy');
}
