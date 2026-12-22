import { beforeEach, describe, expect, it } from 'vitest';
import { ENERGIE, VERARBEITUNG } from '../config/balance';
import { dailyYield, plantPrice, runEnergyDay, storeCapacity, usePower } from './energy';
import { ledgerTotals } from './ledger';
import { createNewGame } from './newGame';
import { Simulation } from './sim';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

let store: GameStore;
let sim: Simulation;
const e = () => store.state.energie;
const sol1 = () => store.kraftwerkById('sol1')!;

beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
  sim = new Simulation(store);
  e().plants = { sol1: { shares: {} } };
  store.state.betriebe = { back1: { stock: {}, open: true }, back2: { stock: {}, open: true } };
});

describe('Energie', () => {
  it('der Start enthält kein Kraftwerk', () => {
    const map = makeTestMap();
    expect(createNewGame(map).energie.plants).toEqual({});
  });

  it('Solar erzeugt im Sommer deutlich mehr als im Winter, Wind umgekehrt', () => {
    const wind = store.kraftwerkById('wind1')!;
    const july = 6 * 30, jan = 0;
    expect(dailyYield(sol1(), july)).toBeGreaterThan(dailyYield(sol1(), jan) * 2.5);
    expect(dailyYield(wind, jan)).toBeGreaterThan(dailyYield(wind, july) * 1.8);
  });

  it('ohne Zuteilung geht der Strom mit Verlust ins Stromlager, was nicht passt, wird eingespeist', () => {
    const day = 6 * 30;
    runEnergyDay(store, day);
    const prod = dailyYield(sol1(), day);
    expect(e().stored).toBeCloseTo(prod * (1 - ENERGIE.storeLoss), 6);
    expect(e().flows.today.lost).toBeCloseTo(prod * ENERGIE.storeLoss, 6);
    // Lager voll: Überschuss wird eingespeist und bezahlt
    e().stored = storeCapacity(e()) - 10;
    const money = store.state.money;
    runEnergyDay(store, day);
    expect(e().stored).toBe(storeCapacity(e()));
    const fed = prod * (1 - ENERGIE.storeLoss) - 10;
    expect(e().flows.today.fedIn).toBeCloseTo(fed, 6);
    expect(store.state.money - money).toBeCloseTo(fed * ENERGIE.feedInPricePerKwh, 6);
    expect(ledgerTotals(store.state).einspeisung).toBeCloseTo(fed * ENERGIE.feedInPricePerKwh, 6);
  });

  it('der zugeteilte Anteil geht verlustfrei an den Abnehmer, höchstens bis zur Obergrenze; der Rest ins Lager', () => {
    expect(store.setShare('sol1', 'back1', 60)).toEqual({ ok: true });
    const day = 6 * 30;
    const prod = dailyYield(sol1(), day);
    runEnergyDay(store, day);
    expect(e().accounts['back1']).toBeCloseTo(prod * 0.6, 6);
    expect(e().stored).toBeCloseTo(prod * 0.4 * (1 - ENERGIE.storeLoss), 6);
    e().accounts['back1'] = ENERGIE.accountCapKwh - 1; // fast voll: der Rest des Anteils fließt ins Lager
    e().stored = 0;
    runEnergyDay(store, day);
    expect(e().accounts['back1']).toBe(ENERGIE.accountCapKwh);
    expect(e().stored).toBeCloseTo((prod - 1) * (1 - ENERGIE.storeLoss), 6);
  });

  it('die Anteile eines Kraftwerks ergeben höchstens 100 %; nur Bäckereien und Brauerei können Strom bekommen', () => {
    store.setShare('sol1', 'back1', 70);
    store.setShare('sol1', 'back2', 50);
    expect(e().plants['sol1']!.shares).toEqual({ back1: 70, back2: 30 });
    store.setShare('sol1', 'back1', 0);
    expect(e().plants['sol1']!.shares).toEqual({ back2: 30 });
    expect(store.setShare('sol1', 'nord', 10).ok).toBe(false);
    expect(store.setShare('sol2', 'back1', 10).ok).toBe(false);
    expect(store.setShare('sol1', 'brau', 10)).toEqual({ ok: false, reason: 'Dieser Betrieb gehört niemandem' });
  });

  it('Verbrauch: erst der eigene Anteil, dann das Stromlager, den Rest kauft man im Netz', () => {
    e().accounts['back1'] = 100;
    e().stored = 300;
    store.state.money = 1000;
    const u = usePower(store, 'back1', 1000);
    expect(u).toMatchObject({ direct: 100, fromStore: 300, fromGrid: 600 });
    expect(u.cost).toBeCloseTo(600 * ENERGIE.gridPricePerKwh, 6);
    expect(e().accounts['back1']).toBe(0);
    expect(e().stored).toBe(0);
    expect(store.state.money).toBeCloseTo(1000 - u.cost, 6);
    expect(ledgerTotals(store.state).netzstrom).toBeCloseTo(-u.cost, 6);
  });

  it('eine Lieferung Weizen in die eigene Bäckerei braucht Strom; der fehlende Strom kostet', () => {
    const t = 5;
    store.state.storage.weizen = t;
    const money = store.state.money;
    const need = t * VERARBEITUNG.baeckerei.kwhPerT;
    expect(store.setDeliverTargets('m3', ['back1'])).toEqual({ ok: true });
    expect(store.startTransport('m3')).toEqual({ ok: true });
    for (let i = 0; i < 400000 && store.state.machines.find((m) => m.id === 'm3')!.status !== 'bereit'; i++) sim.update(0.1);
    const fuel = -ledgerTotals(store.state).kraftstoff;
    const grid = need * ENERGIE.gridPricePerKwh;
    expect(e().flows.total.fromGrid).toBeCloseTo(need, 6);
    expect(store.state.money - money).toBeCloseTo(-grid - fuel, 0);
  });

  it('Kraftwerke und Speichermodule kosten Geld; Windkraft ist teurer als ein Solarfeld gleicher Leistung', () => {
    const wind = store.kraftwerkById('wind1')!;
    const sol2 = store.kraftwerkById('sol2')!;
    expect(plantPrice(wind)).toBeGreaterThan(plantPrice(sol2));
    store.state.money = plantPrice(sol2) - 1;
    expect(store.buyKraftwerk('sol2').ok).toBe(false);
    store.state.money = plantPrice(sol2) + 1000;
    expect(store.buyKraftwerk('sol2')).toEqual({ ok: true });
    expect(store.state.money).toBe(1000);
    expect(store.buyKraftwerk('sol2').ok).toBe(false);
    store.state.money = ENERGIE.modulePrice;
    expect(store.buySpeicher()).toEqual({ ok: true });
    expect(storeCapacity(e())).toBe(ENERGIE.baseStoreKwh + ENERGIE.moduleKwh);
    expect(ledgerTotals(store.state).kraftwerke).toBe(-(plantPrice(sol2) + ENERGIE.modulePrice));
  });
});
