import { beforeEach, describe, expect, it } from 'vitest';
import { ENERGIE } from '../config/balance';
import { dailyYield, plantPrice, runEnergyDay } from './energy';
import { ledgerTotals } from './ledger';
import { createNewGame } from './newGame';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

let store: GameStore;
const e = () => store.state.energie;
const sol1 = () => store.kraftwerkById('sol1')!;

beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
});

describe('Energie', () => {
  it('der Start enthält kein Kraftwerk, ein Tageswechsel bringt dann nichts', () => {
    expect(e().plants).toEqual([]);
    const money = store.state.money;
    runEnergyDay(store, 180);
    expect(store.state.money).toBe(money);
  });

  it('Solar erzeugt im Sommer deutlich mehr als im Winter, Wind umgekehrt', () => {
    const wind = store.kraftwerkById('wind1')!;
    const july = 6 * 30, jan = 0;
    expect(dailyYield(sol1(), july)).toBeGreaterThan(dailyYield(sol1(), jan) * 2.5);
    expect(dailyYield(wind, jan)).toBeGreaterThan(dailyYield(wind, july) * 1.8);
  });

  it('der Strom aller eigenen Kraftwerke wird am selben Tag an den Netzbetreiber verkauft', () => {
    e().plants = ['sol1', 'wind1'];
    const day = 6 * 30;
    const prod = dailyYield(sol1(), day) + dailyYield(store.kraftwerkById('wind1')!, day);
    const money = store.state.money;
    runEnergyDay(store, day);
    expect(store.state.money - money).toBeCloseTo(prod * ENERGIE.feedInPricePerKwh, 6);
    expect(e().flows.today.produced).toBeCloseTo(prod, 6);
    expect(ledgerTotals(store.state).einspeisung).toBeCloseTo(prod * ENERGIE.feedInPricePerKwh, 6);
    runEnergyDay(store, day);
    expect(e().flows.yesterday.income).toBeCloseTo(prod * ENERGIE.feedInPricePerKwh, 6);
    expect(e().flows.total.produced).toBeCloseTo(2 * prod, 6);
  });

  it('Kraftwerke kosten Geld und lassen sich nur einmal kaufen; Windkraft ist teurer als ein Solarfeld gleicher Leistung', () => {
    const wind = store.kraftwerkById('wind1')!;
    const sol2 = store.kraftwerkById('sol2')!;
    expect(plantPrice(wind)).toBeGreaterThan(plantPrice(sol2));
    store.state.money = plantPrice(sol2) - 1;
    expect(store.buyKraftwerk('sol2').ok).toBe(false);
    store.state.money = plantPrice(sol2) + 1000;
    expect(store.buyKraftwerk('sol2')).toEqual({ ok: true });
    expect(store.state.money).toBe(1000);
    expect(e().plants).toEqual(['sol2']);
    expect(store.buyKraftwerk('sol2').ok).toBe(false);
    expect(ledgerTotals(store.state).kraftwerke).toBe(-plantPrice(sol2));
  });
});
