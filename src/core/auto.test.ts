import { beforeEach, describe, expect, it } from 'vitest';
import { runDailyTick } from './daily';
import { createNewGame } from './newGame';
import { occupancy } from './plan';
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

const machine = (id: string) => store.state.machines.find((m) => m.id === id)!;

function runUntil(cond: () => boolean, maxSteps = 20000) {
  for (let i = 0; i < maxSteps && !cond(); i++) sim.update(0.1);
  expect(cond()).toBe(true);
}

describe('Zuordnung', () => {
  it('Mähdrescher fährt von selbst los, wenn das Feld reif ist', () => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'weizen';
    fs.sownAt = store.state.day - 120; // noch nicht reif
    expect(store.assignMachine('a1', 'ernten', 'm2')).toEqual({ ok: true });
    expect(machine('m2').status).toBe('bereit');
    fs.sownAt = store.state.day - 300; // jetzt reif; nächster Tageswechsel schickt die Maschine los
    runDailyTick(store, store.state.day);
    expect(machine('m2').status).toBe('anfahrt');
    runUntil(() => machine('m2').status === 'bereit');
    expect(fs.crop).toBeNull();
  });

  it('Zuordnung eines bereits reifen Feldes startet sofort', () => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'weizen';
    fs.sownAt = store.state.day - 300;
    store.assignMachine('a1', 'ernten', 'm2');
    expect(machine('m2').status).toBe('anfahrt');
  });

  it('Sämaschine sät immer die festgelegte Frucht, aber nur in der Aussaatzeit', () => {
    const start = store.state.day;
    store.state.day = 200; // Juli: Gerste nicht säbar
    store.assignMachine('a2', 'saeen', 'm1');
    store.setPlanMonth('a2', 2, 'gerste');
    expect(machine('m1').status).toBe('bereit');
    store.state.day = start; // März
    runDailyTick(store, store.state.day);
    expect(machine('m1').status).toBe('anfahrt');
    runUntil(() => machine('m1').status === 'bereit');
    expect(store.state.fields['a2']!.crop).toBe('gerste');
  });

  it('Fruchtwechsel: gesät wird, was für den aktuellen Monat geplant ist', () => {
    store.state.seeds.weizen = 5;
    store.setPlanMonth('a2', 2, 'gerste'); // März
    store.assignMachine('a2', 'saeen', 'm1');
    expect(machine('m1').job?.crop).toBe('gerste');
    store.cancelJob('m1');
    runUntil(() => machine('m1').status === 'bereit');
    store.setPlanMonth('a2', 2, null);
    store.setPlanMonth('a2', 8, 'weizen'); // September
    store.state.day = 8 * 30 + 5;
    runDailyTick(store, store.state.day);
    expect(machine('m1').job?.crop).toBe('weizen');
  });

  it('Plan belegt das Feld gleich bis zur Ernte', () => {
    const plan = store.state.fields['a2']!.plan;
    expect(store.setPlanMonth('a2', 2, 'gerste').ok).toBe(true); // März → Ernte Juli
    expect(occupancy(plan).map((o) => o?.crop ?? null)).toEqual([null, null, 'gerste', 'gerste', 'gerste', 'gerste', 'gerste', null, null, null, null, null]);
    expect(occupancy(plan)[6]?.harvest).toBe(true);
    expect(store.setPlanMonth('a2', 3, 'mais').ok).toBe(false); // andere Frucht im belegten Zeitraum
    expect(store.setPlanMonth('a2', 8, 'weizen').ok).toBe(false); // Weizen läuft bis Juli und überlappt
    expect(store.setPlanMonth('a2', 3, 'gerste').ok).toBe(true); // dieselbe Frucht: zweiter Aussaatmonat
    expect(store.setPlanMonth('a2', 6, 'gerste').ok).toBe(false); // Juli ist keine Aussaatzeit
  });

  it('freie Monate werden nicht besät, aber später verplant', () => {
    store.state.day = 8 * 30 + 5; // September, nichts geplant
    store.assignMachine('a2', 'saeen', 'm1');
    expect(machine('m1').status).toBe('bereit');
    store.state.seeds.weizen = 5;
    store.setPlanMonth('a2', 8, 'weizen');
    expect(machine('m1').status).toBe('anfahrt');
  });

  it('ohne festgelegte Frucht wird nicht gesät', () => {
    store.assignMachine('a2', 'saeen', 'm1');
    runDailyTick(store, store.state.day);
    expect(machine('m1').status).toBe('bereit');
  });

  it('fehlendes Saatgut: eine Meldung, dann 30 Tage Ruhe', () => {
    store.state.seeds.gerste = 0;
    store.assignMachine('a2', 'saeen', 'm1');
    store.setPlanMonth('a2', 2, 'gerste');
    const warnings = () => store.state.mail.filter((m) => m.text.includes('Saatgut fehlt') || m.text.includes('fehlt Saatgut')).length;
    expect(warnings()).toBe(1);
    runDailyTick(store, store.state.day);
    runDailyTick(store, store.state.day);
    expect(warnings()).toBe(1);
    expect(machine('m1').status).toBe('bereit');
  });

  it('nach der Ernte sät dieselbe Automatik das Feld wieder ein', () => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'weizen';
    fs.sownAt = store.state.day - 300;
    store.assignMachine('a1', 'ernten', 'm2');
    store.assignMachine('a1', 'saeen', 'm1');
    store.setPlanMonth('a1', 2, 'gerste');
    runUntil(() => fs.crop === 'gerste');
    expect(store.state.seeds.gerste).toBeLessThan(5);
  });

  it('Zuordnung nur mit passender Maschine und eigenem Feld', () => {
    expect(store.assignMachine('a1', 'ernten', 'm1').ok).toBe(false); // Sämaschine kann nicht ernten
    expect(store.assignMachine('a1', 'abholzen', 'm1').ok).toBe(false); // Acker kennt kein Abholzen
    expect(store.assignMachine('w1', 'abholzen', null).ok).toBe(false); // Wald gehört dir nicht
    expect(store.setPlanMonth('w1', 2, 'gerste').ok).toBe(false);
    expect(store.setPlanMonth('a1', 6, 'gerste').ok).toBe(false); // Juli ist keine Aussaatzeit für Gerste
  });

  it('Verkauf entfernt die Zuordnung', () => {
    store.assignMachine('a1', 'saeen', 'm1');
    expect(store.fieldsOfMachine('m1').map((f) => f.id)).toEqual(['a1']);
    expect(store.sellMachine('m1').ok).toBe(true);
    expect(store.state.fields['a1']!.assigned).toEqual({});
  });

  it('Ende der Pacht löscht Zuordnung und Frucht', () => {
    store.assignMachine('a2', 'saeen', 'm1');
    store.setPlanMonth('a2', 2, 'gerste');
    runDailyTick(store, store.state.fields['a2']!.leasedUntil);
    const fs = store.state.fields['a2']!;
    expect(fs.owned).toBe(false);
    expect(fs.assigned).toEqual({});
    expect(fs.plan.every((c) => c === null)).toBe(true);
  });
});
