import { beforeEach, describe, expect, it } from 'vitest';
import { runDailyTick } from './daily';
import { newFieldState } from './fields';
import { ledgerTotals } from './ledger';
import { createNewGame } from './newGame';
import { Simulation } from './sim';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

let store: GameStore;
let sim: Simulation;

beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
  sim = new Simulation(store);
});

const own = (...ids: string[]) => {
  for (const id of ids) store.state.betriebe[id] = { stock: {}, open: true };
};
const machine = (id: string) => store.state.machines.find((m) => m.id === id)!;

function runUntil(cond: () => boolean, maxSteps = 40000) {
  for (let i = 0; i < maxSteps && !cond(); i++) sim.update(0.1);
  expect(cond()).toBe(true);
}

/** Eigene Bäckerei samt Kühllaster, der nur gast1 beliefert. */
const bakeryWithTruck = () => {
  own('back1');
  store.state.money = 1e6;
  expect(store.buyMachine('kuehllaster')).toEqual({ ok: true });
  const truck = store.state.machines.find((m) => m.type === 'kuehllaster')!;
  store.setDeliverTargets(truck.id, ['gast1']);
  store.state.betriebe['back1']!.stock.brot = 13;
  return truck;
};

describe('eigene Betriebe', () => {
  it('Weizen in die eigene Bäckerei: kein Erlös, Netzstrom kostet, Brot entsteht', () => {
    own('back1');
    store.state.storage.weizen = 10;
    store.setDeliverTargets('m3', ['back1']);
    const money = store.state.money;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money - money).toBeCloseTo(-10 * 120 * 0.3, 6);
    expect(ledgerTotals(store.state).netzstrom).toBeCloseTo(-10 * 120 * 0.3, 6);
    expect(store.state.totalRevenue).toBe(0);
    expect(store.state.betriebe['back1']!.stock.brot).toBeCloseTo(13, 6);
  });

  it('der Kühllaster bringt das Brot zur Gaststätte, dort zahlt die Gemeinde', () => {
    const truck = bakeryWithTruck();
    const money = store.state.money;
    expect(store.startTransport(truck.id)).toEqual({ ok: true });
    runUntil(() => store.state.betriebe['back1']!.stock.brot === 0 && truck.status === 'bereit');
    expect(store.state.money - money).toBeCloseTo(13 * 400, 6);
    expect(ledgerTotals(store.state).brot).toBeCloseTo(5200, 6);
  });

  it('Abbruch nach dem Abholen bringt das Brot zurück in die Bäckerei', () => {
    const truck = bakeryWithTruck();
    store.startTransport(truck.id);
    runUntil(() => !truck.job!.pickup);
    expect(truck.cargo.brot).toBe(10);
    truck.deliverTo = []; // sonst holt die Automatik die Ladung gleich wieder
    expect(store.cancelJob(truck.id).ok).toBe(true);
    runUntil(() => truck.status === 'bereit');
    expect(store.state.betriebe['back1']!.stock.brot).toBeCloseTo(13, 6);
    expect(store.state.storage.brot).toBe(0);
    expect(ledgerTotals(store.state).brot).toBe(0);
  });

  it('in der eigenen Gaststätte kaufen die Gäste täglich aus dem Vorrat', () => {
    own('gast1');
    store.state.betriebe['gast1']!.stock.bier = 1;
    const money = store.state.money;
    runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(0.4 * 900, 6);
    expect(store.state.betriebe['gast1']!.stock.bier).toBeCloseTo(0.6, 6);
    expect(ledgerTotals(store.state).gaeste).toBeCloseTo(0.4 * 900, 6);
  });

  it('eine volle Gaststätte wird nicht mehr beliefert', () => {
    own('gast1');
    store.state.betriebe['gast1']!.stock.brot = 10;
    store.setDeliverTargets('m3', ['gast1', 'gast2']);
    expect(store.nextDeliveryTarget(machine('m3'), 'brot')!.id).toBe('gast2');
    store.setDeliverTargets('m3', ['gast1']);
    expect(store.nextDeliveryTarget(machine('m3'), 'brot')).toBeNull();
    expect(store.nextDeliveryTarget(machine('m3'), 'bier')!.id).toBe('gast1');
  });

  it('eigene Biogasanlage: Strom ins Lager, Überschuss eingespeist, Dünger als Rückfracht', () => {
    own('nord');
    store.state.storage.mais = 10;
    store.setDeliverTargets('m3', ['nord']);
    const money = store.state.money;
    store.startTransport('m3');
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.energie.stored).toBe(2000);
    expect(store.state.energie.flows.total.fedIn).toBeCloseTo(8000, 6);
    expect(store.state.money - money).toBeCloseTo(8000 * 0.08, 6);
    expect(store.state.storage.duenger).toBe(5);
    expect(ledgerTotals(store.state).mais).toBe(0);
  });
});

describe('Gras', () => {
  it('kommt beim Mähen ins Lager und wird erst an der Biogasanlage bezahlt', () => {
    const map = makeTestMap();
    map.fields.push({ ...map.fields[0]!, id: 'g1', kind: 'wiese', name: 'Wiese Nr. 1' });
    store = new GameStore(createNewGame(map, 'testdorf', 150), map); // Juni: Mähzeit
    sim = new Simulation(store);
    store.state.fields['g1'] = { ...newFieldState(150), lastCut: 0 };
    expect(store.buyMachine('traktor_maehwerk_klein')).toEqual({ ok: true });
    const mower = store.state.machines.find((m) => m.type === 'traktor_maehwerk_klein')!;
    machine('m3').deliverTo = []; // erst mähen, dann liefern
    expect(store.assignJob(mower.id, 'g1', null)).toEqual({ ok: true });
    runUntil(() => mower.status === 'bereit');
    expect(store.state.storage.gras).toBe(2.5);
    expect(store.state.totalRevenue).toBe(0);
    store.setDeliverTargets('m3', ['sued']);
    expect(store.startTransport('m3')).toEqual({ ok: true });
    const money = store.state.money;
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money - money).toBeCloseTo(375, 6);
  });
});
