import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame } from './newGame';
import { Simulation } from './sim';
import { GameStore } from './store';
import { makeTestMap } from './testMap';
import { USAGE_DAYS, rollUsage, utilization } from './usage';

let store: GameStore;
let sim: Simulation;

beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
  sim = new Simulation(store);
});

const machine = (id: string) => store.state.machines.find((m) => m.id === id)!;

describe('Auslastung', () => {
  it('eine Maschine, die nur am Hof steht, hat 0 % Auslastung', () => {
    for (let i = 0; i < 100; i++) sim.update(0.1);
    expect(utilization(machine('m1'))).toMatchObject({ steht: 1, auslastung: 0 });
  });

  it('Arbeit und Fahrt werden getrennt gezählt, die Anteile ergeben 100 %', () => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'weizen';
    fs.sownAt = store.state.day - 300;
    store.assignJob('m2', 'a1', null);
    for (let i = 0; i < 20000 && machine('m2').status !== 'bereit'; i++) sim.update(0.1);
    for (let i = 0; i < 300; i++) sim.update(0.1); // danach wieder Stillstand
    const u = utilization(machine('m2'));
    expect(u.arbeit).toBeGreaterThan(0);
    expect(u.fahrt).toBeGreaterThan(0);
    expect(u.steht).toBeGreaterThan(0);
    expect(u.arbeit + u.fahrt + u.tanken + u.steht).toBeCloseTo(1, 9);
    expect(u.auslastung).toBeCloseTo(u.arbeit + u.fahrt + u.tanken, 9);
    expect(utilization(machine('m1')).auslastung).toBe(0); // andere Maschinen bleiben unberührt
  });

  it('nur die letzten 30 Tage zählen', () => {
    const m = machine('m1');
    m.usage.today = [1, 0, 0, 0]; // ein voll ausgelasteter Tag
    rollUsage(m);
    expect(utilization(m).auslastung).toBeGreaterThan(0.99);
    for (let i = 0; i < USAGE_DAYS - 1; i++) {
      m.usage.today = [0, 0, 0, 1];
      rollUsage(m);
    }
    expect(m.usage.days.length).toBe(USAGE_DAYS - 1);
    expect(utilization(m).auslastung).toBe(0);
  });
});
