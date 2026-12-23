import { beforeEach, describe, expect, it } from 'vitest';
import { MACHINES } from '../config/balance';
import { createNewGame } from './newGame';
import { Simulation } from './sim';
import { GameStore } from './store';
import { makeTestMap } from './testMap';
import type { MachineState } from './types';

let store: GameStore;
let sim: Simulation;
let m: MachineState;

beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
  sim = new Simulation(store);
  m = store.state.machines.find((x) => x.id === 'm2')!;
  const fs = store.state.fields['a1']!;
  fs.crop = 'raps';
  store.setVerteilung('raps', {}); // sonst brächte der Lieferwagen während der Tests Geld ein
  fs.sownAt = store.state.day - 330;
});

function runUntil(cond: () => boolean, maxSteps = 20000) {
  for (let i = 0; i < maxSteps && !cond(); i++) sim.update(0.1);
  expect(cond()).toBe(true);
}

describe('Tank', () => {
  it('Fahren und Arbeiten verbrauchen Kraftstoff', () => {
    expect(m.fuel).toBe(MACHINES.maehdrescher.tank);
    store.assignJob('m2', 'a1', null);
    runUntil(() => m.status === 'bereit');
    expect(m.fuel).toBeLessThan(MACHINES.maehdrescher.tank);
    expect(m.fuel).toBeGreaterThan(0);
  });

  it('leerer Tank mitten in der Arbeit: zur Tankstelle, volltanken, an gleicher Stelle weiterarbeiten', () => {
    store.assignJob('m2', 'a1', null);
    runUntil(() => m.status === 'arbeit' && m.job!.workDone > 60);
    m.fuel = 0.001; // fast leer
    const seen = new Set<string>();
    const money0 = store.state.money;
    for (let i = 0; i < 20000 && m.status !== 'bereit'; i++) {
      sim.update(0.1);
      seen.add(m.status);
    }
    expect(seen.has('zurTankstelle')).toBe(true);
    expect(seen.has('tankt')).toBe(true);
    expect(m.status).toBe('bereit');
    expect(store.state.fields['a1']!.crop).toBeNull(); // Ernte wurde trotzdem fertig
    expect(m.fuel).toBeGreaterThan(MACHINES.maehdrescher.tank * 0.9);
    // die Tankrechnung (80 l …) wurde abgebucht
    expect(store.state.money).toBeLessThan(money0 - 100);
    expect(store.state.mail.some((x) => x.text.includes('getankt'))).toBe(true);
  });

  it('leerer Tank am Hof: erst tanken, dann zum Feld', () => {
    m.fuel = 0;
    store.assignJob('m2', 'a1', null);
    sim.update(0.1);
    expect(m.status).toBe('zurTankstelle');
    expect(m.job).not.toBeNull();
    runUntil(() => m.status === 'bereit');
    expect(store.state.fields['a1']!.crop).toBeNull();
  });

  it('Abbruch auf dem Weg zur Tankstelle bringt die Maschine heim und gibt das Feld frei', () => {
    m.fuel = 0;
    store.assignJob('m2', 'a1', null);
    sim.update(0.1);
    expect(m.status).toBe('zurTankstelle');
    expect(store.cancelJob('m2').ok).toBe(true);
    expect(store.state.fields['a1']!.lockedBy).toBeNull();
    runUntil(() => m.status === 'bereit');
    expect(m.tankStop).toBeNull();
  });
});
