import { beforeEach, describe, expect, it } from 'vitest';
import { FERT_MAX_PER_DELIVERY, MACHINES } from '../config/balance';
import { runDailyTick } from './daily';
import { createNewGame } from './newGame';
import { SAVE_KEY, load } from './save';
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
const fieldA1 = () => store.state.fields['a1']!;

function runUntil(cond: () => boolean, maxSteps = 40000) {
  for (let i = 0; i < maxSteps && !cond(); i++) sim.update(0.1);
  expect(cond()).toBe(true);
}

describe('Grundausstattung', () => {
  it('Neues Spiel enthält einen Traktor mit Anhänger und leere Lager', () => {
    expect(machine('m3').type).toBe('traktor_anhaenger');
    expect(store.state.storage).toEqual({ mais: 0, duenger: 0 });
  });
});

describe('Mais ins Lager', () => {
  it('Mais-Ernte bringt kein Geld, sondern Tonnen im Lager', () => {
    fieldA1().crop = 'mais';
    fieldA1().sownAt = store.state.day - 150;
    const money = store.state.money;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(store.state.money).toBe(money);
    expect(store.state.totalRevenue).toBe(0);
    expect(store.state.storage.mais).toBeCloseTo(10, 6); // 1 ha × 10 t
    expect(fieldA1().crop).toBeNull();
  });

  it('andere Früchte werden weiter direkt bezahlt', () => {
    fieldA1().crop = 'weizen';
    fieldA1().sownAt = store.state.day - 300;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(store.state.storage.mais).toBe(0);
    expect(store.state.totalRevenue).toBe(1650);
  });
});

describe('Biogasanlage', () => {
  it('liefert höchstens eine Anhängerladung, bekommt Geld und bringt begrenzt Dünger mit', () => {
    store.state.storage.mais = 20;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    expect(machine('m3').cargo.mais).toBe(MACHINES.traktor_anhaenger.loadT);
    expect(store.state.storage.mais).toBe(8);
    const money = store.state.money;
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money).toBe(money + 12 * 200);
    expect(store.state.storage.duenger).toBe(FERT_MAX_PER_DELIVERY); // 12 t × 0,5 = 6 t, begrenzt auf 5 t
    expect(machine('m3').cargo).toEqual({ mais: 0, duenger: 0 });
    expect(store.state.mail[0]!.text).toContain('je Anlieferung begrenzt');
    expect(store.state.mail[0]!.text).toContain('an der Biogasanlage Nord abgeliefert');
  });

  it('kleine Menge: Dünger anteilig', () => {
    store.state.storage.mais = 4;
    store.startTransport('m3');
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.storage.duenger).toBeCloseTo(2, 6);
    expect(store.state.storage.mais).toBe(0);
  });

  it('ohne Mais keine Fahrt, nur Anhänger-Traktoren liefern', () => {
    expect(store.startTransport('m3')).toEqual({ ok: false, reason: 'Kein Mais im Lager' });
    store.state.storage.mais = 5;
    expect(store.startTransport('m1').ok).toBe(false);
  });

  it('Abbruch unterwegs: der Mais kommt zurück ins Lager', () => {
    store.state.storage.mais = 12;
    store.startTransport('m3');
    sim.update(0.5);
    expect(store.cancelJob('m3').ok).toBe(true);
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.storage.mais).toBeCloseTo(12, 6);
    expect(store.state.storage.duenger).toBe(0);
    expect(store.state.totalRevenue).toBe(0);
  });

  it('mehrere ausgewählte Anlagen werden abwechselnd beliefert', () => {
    expect(machine('m3').deliverTo).toEqual(['nord', 'sued']);
    store.state.storage.mais = 100;
    const targets: string[] = [];
    for (let i = 0; i < 4; i++) {
      expect(store.startTransport('m3')).toEqual({ ok: true });
      targets.push(machine('m3').job!.target!);
      runUntil(() => machine('m3').status === 'bereit');
    }
    expect(targets).toEqual(['nord', 'sued', 'nord', 'sued']);
    expect(store.state.mail.some((m) => m.text.includes('an der Biogasanlage Süd abgeliefert'))).toBe(true);
  });

  it('nur eine ausgewählte Anlage wird immer beliefert, mindestens eine muss bleiben', () => {
    expect(store.setDeliverTargets('m3', ['sued'])).toEqual({ ok: true });
    store.state.storage.mais = 100;
    for (let i = 0; i < 2; i++) {
      store.startTransport('m3');
      expect(machine('m3').job!.target).toBe('sued');
      runUntil(() => machine('m3').status === 'bereit');
    }
    expect(store.setDeliverTargets('m3', []).ok).toBe(false);
    expect(store.setDeliverTargets('m3', ['gibt-es-nicht']).ok).toBe(false);
    expect(machine('m3').deliverTo).toEqual(['sued']);
    expect(store.setDeliverTargets('m1', ['nord']).ok).toBe(false); // Sämaschine liefert nicht
  });

  it('direkt gewählte Anlage hat Vorrang und setzt die Abwechslung fort', () => {
    store.state.storage.mais = 100;
    store.startTransport('m3', 'sued');
    expect(machine('m3').job!.target).toBe('sued');
    runUntil(() => machine('m3').status === 'bereit');
    expect(machine('m3').lastDelivery).toBe('sued');
    store.startTransport('m3');
    expect(machine('m3').job!.target).toBe('nord'); // nach sued kommt wieder nord
  });

  it('Abbruch zählt nicht als Lieferung', () => {
    store.state.storage.mais = 24;
    store.startTransport('m3');
    store.cancelJob('m3');
    runUntil(() => machine('m3').status === 'bereit');
    expect(machine('m3').lastDelivery).toBeNull();
    store.startTransport('m3');
    expect(machine('m3').job!.target).toBe('nord');
  });

  it('Auto-Lieferung fährt von selbst, sobald genug Mais im Lager liegt', () => {
    expect(store.setAutoDeliver('m3', true).ok).toBe(true);
    expect(machine('m3').status).toBe('bereit');
    store.state.storage.mais = 30;
    runDailyTick(store, store.state.day);
    expect(machine('m3').status).toBe('anfahrt');
    runUntil(() => store.state.storage.mais === 0 && machine('m3').status === 'bereit', 200000);
    expect(store.state.totalRevenue).toBe(30 * 200);
    expect(store.setAutoDeliver('m1', true).ok).toBe(false);
  });
});

describe('Dünger', () => {
  const growing = () => {
    fieldA1().crop = 'weizen';
    fieldA1().sownAt = store.state.day - 60;
  };

  it('braucht Dünger im Lager und einen wachsenden Anbau', () => {
    growing();
    expect(store.assignJob('m3', 'a1', null, 'duengen')).toEqual({ ok: false, reason: 'Zu wenig Dünger (0,00 von 1,00 t)' });
    store.state.storage.duenger = 3;
    expect(store.assignJob('m1', 'a1', null, 'duengen').ok).toBe(false); // Sämaschine kann das nicht
    fieldA1().sownAt = store.state.day - 300; // reif: zu spät zum Düngen
    expect(store.assignJob('m3', 'a1', null, 'duengen').ok).toBe(false);
  });

  it('düngen verbraucht Dünger und steigert den Ertrag um 25 %', () => {
    growing();
    store.state.storage.duenger = 3;
    expect(store.assignJob('m3', 'a1', null, 'duengen')).toEqual({ ok: true });
    expect(store.state.storage.duenger).toBe(2);
    runUntil(() => machine('m3').status === 'bereit');
    expect(fieldA1().fertilized).toBe(true);
    expect(store.assignJob('m3', 'a1', null, 'duengen').ok).toBe(false); // nur einmal je Anbau
    fieldA1().sownAt = store.state.day - 300;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(store.state.totalRevenue).toBe(Math.round(7.5 * 220 * 1.25));
    expect(fieldA1().fertilized).toBe(false);
  });

  it('Abbruch gibt den nicht ausgebrachten Dünger zurück', () => {
    growing();
    store.state.storage.duenger = 3;
    store.assignJob('m3', 'a1', null, 'duengen');
    expect(store.cancelJob('m3').ok).toBe(true);
    expect(store.state.storage.duenger).toBeCloseTo(3, 6);
  });

  it('Automatik: zugeordneter Traktor düngt von selbst', () => {
    growing();
    store.state.storage.duenger = 3;
    expect(store.assignMachine('a1', 'duengen', 'm3').ok).toBe(true);
    expect(machine('m3').status).toBe('anfahrt');
    expect(machine('m3').job?.action).toBe('duengen');
    expect(store.assignMachine('a1', 'duengen', 'm1').ok).toBe(false);
  });
});

describe('alter Spielstand', () => {
  it('bekommt Lager und den Gratis-Traktor mit Anhänger', () => {
    const map = makeTestMap();
    const state = createNewGame(map) as any;
    delete state.storage;
    state.machines = state.machines.filter((m: any) => m.type !== 'traktor_anhaenger');
    for (const m of state.machines) { delete m.cargo; delete m.autoDeliver; delete m.deliverTo; delete m.lastDelivery; delete m.usage; }
    for (const f of Object.values<any>(state.fields)) delete f.fertilized;
    (globalThis as any).localStorage = { getItem: () => JSON.stringify(state), setItem() {}, removeItem() {} };
    const loaded = load(map)!;
    expect(loaded.storage).toEqual({ mais: 0, duenger: 0 });
    expect(loaded.machines.some((m) => m.type === 'traktor_anhaenger')).toBe(true);
    expect(loaded.machines.every((m) => m.cargo && m.autoDeliver === false && m.lastDelivery === null)).toBe(true);
    expect(loaded.machines.every((m) => m.deliverTo.join() === 'nord,sued')).toBe(true);
    expect(loaded.machines.every((m) => m.usage.days.length === 0)).toBe(true);
    expect(loaded.fields['a1']!.fertilized).toBe(false);
    expect(loaded.mail[0]!.text).toContain('Traktor mit Anhänger');
    void SAVE_KEY;
  });
});
