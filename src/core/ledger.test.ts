import { beforeEach, describe, expect, it } from 'vitest';
import { INCOME_KEYS, EXPENSE_KEYS, ledgerTotals } from './ledger';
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

const runUntil = (cond: () => boolean) => {
  for (let i = 0; i < 400000 && !cond(); i++) sim.update(0.1);
  expect(cond()).toBe(true);
};
const sumAll = () => {
  const t = ledgerTotals(store.state);
  return [...INCOME_KEYS, ...EXPENSE_KEYS].reduce((a, k) => a + t[k], 0);
};

describe('Wirtschaftsstatistik', () => {
  it('bucht Einnahmen und Ausgaben nach Quelle; die Summe ist die Änderung des Kontos', () => {
    store.state.machines = store.state.machines.filter((m) => m.id !== 'm3');
    store.state.money = 100000;
    expect(store.buySeed('gerste', 3)).toEqual({ ok: true });
    expect(store.buyMachine('lieferwagen')).toEqual({ ok: true });
    expect(store.leaseField('w1')).toEqual({ ok: true });
    const bought = store.state.machines.at(-1)!;
    // Raps und Weizen werden erst bei der Lieferung bezahlt
    store.setVerteilung('raps', {}); // erst ernten, dann liefern
    const a1 = store.state.fields['a1']!;
    a1.crop = 'raps';
    a1.sownAt = store.state.day - 330;
    store.assignJob('m2', 'a1', null);
    runUntil(() => store.state.machines.find((m) => m.id === 'm2')!.status === 'bereit');
    expect(ledgerTotals(store.state).raps).toBe(0);
    store.state.storage.weizen = 5;
    store.startTransport(bought.id);
    runUntil(() => bought.status === 'bereit');
    store.setVerteilung('raps', { gemeinde: 100 });
    store.startTransport(bought.id);
    runUntil(() => bought.status === 'bereit');

    const t = ledgerTotals(store.state);
    expect(t.saatgut).toBe(-300);
    expect(t.maschinen).toBe(-55000);
    expect(t.pacht).toBeLessThan(0);
    expect(t.raps).toBe(1710);
    expect(t.weizen).toBe(5 * 260);
    expect(t.gerste + t.mais + t.heu + t.holz).toBe(0);
    expect(sumAll()).toBeCloseTo(store.state.money - 100000, 6);
  });

  it('trennt die Spieljahre', () => {
    store.record('raps', 100);
    store.state.day += 360;
    store.record('raps', 40);
    expect(ledgerTotals(store.state, 1).raps).toBe(100);
    expect(ledgerTotals(store.state, 2).raps).toBe(40);
    expect(ledgerTotals(store.state).raps).toBe(140);
  });
});
