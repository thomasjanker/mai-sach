import { beforeEach, describe, expect, it } from 'vitest';
import { MACHINES } from '../config/balance';
import { runDailyTick } from './daily';
import { newFieldState } from './fields';
import { createNewGame } from './newGame';
import { Simulation, parkPosition } from './sim';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

let store: GameStore;
let sim: Simulation;

beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
  sim = new Simulation(store);
});

function runUntil(cond: () => boolean, maxSteps = 5000) {
  for (let i = 0; i < maxSteps && !cond(); i++) sim.update(0.1);
  expect(cond()).toBe(true);
}

describe('Ernte', () => {
  it('Erlös, Brache, Rückkehr zum Hof', () => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'raps';
    fs.sownAt = store.state.day - 330;
    const m = store.state.machines.find((x) => x.id === 'm2')!;
    expect(store.assignJob('m2', 'a1', null)).toEqual({ ok: true });
    const money0 = store.state.money;
    runUntil(() => m.status === 'bereit');
    const gain = store.state.money - money0;
    expect(gain).toBe(1710); // Fahren und Arbeiten kosten nichts, nur das Tanken
    expect(fs.crop).toBeNull();
    expect(fs.lockedBy).toBeNull();
    const [px, py] = parkPosition(store.hof, m.parkSlot);
    expect(m.x).toBeCloseTo(px, 6);
    expect(m.y).toBeCloseTo(py, 6);
    expect(m.job).toBeNull();
  });
});

describe('Aussaat', () => {
  it('Abbruch bei 50 % bucht Saatgut anteilig zurück', () => {
    const m = store.state.machines.find((x) => x.id === 'm1')!;
    expect(store.assignJob('m1', 'a2', 'gerste')).toEqual({ ok: true });
    expect(store.state.seeds.gerste).toBeCloseTo(4, 6);
    runUntil(() => m.job!.workDone >= m.job!.workTotal / 2);
    expect(m.status).toBe('arbeit');
    expect(store.cancelJob('m1')).toEqual({ ok: true });
    expect(store.state.seeds.gerste).toBeCloseTo(4.5, 1);
    expect(store.state.fields['a2']!.lockedBy).toBeNull();
    expect(store.state.fields['a2']!.crop).toBeNull();
    runUntil(() => m.status === 'bereit');
  });
  it('Säen setzt Frucht', () => {
    const m = store.state.machines.find((x) => x.id === 'm1')!;
    store.assignJob('m1', 'a2', 'gerste');
    runUntil(() => m.status === 'bereit');
    expect(store.state.fields['a2']!.crop).toBe('gerste');
    expect(store.state.seeds.gerste).toBeCloseTo(4, 6);
  });
});

describe('Pacht', () => {
  it('Jahrespacht wird nach 360 Tagen abgebucht', () => {
    const fs = store.state.fields['a1']!;
    store.state.day = fs.leasedAt + 359;
    store.state.dayFrac = 0.99;
    const money = store.state.money;
    sim.update(0.2);
    expect(store.state.day).toBe(fs.leasedAt + 360);
    expect(store.state.money).toBe(money - 800); // beide Startfelder (je 1 ha)
  });
  it('Pacht läuft nicht aus: auch Jahre später gehört das Feld noch dir und die Jahrespacht wird abgebucht', () => {
    const fs = store.state.fields['a1']!;
    store.state.money = 1e6;
    store.state.day = fs.leasedAt + 359;
    for (let i = 0; i < 5 * 360; i++) runDailyTick(store, store.state.day + 1 + i);
    expect(fs.owned).toBe(true);
    expect(store.state.mail.filter((m) => m.text.startsWith('Pacht für Acker Nr. 1 bezahlt')).length).toBe(5);
  });
  it('Kündigung wegen überzogenem Konto setzt Feld zurück, Eintrag bleibt', () => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'weizen';
    store.state.money = -20000;
    store.state.day = fs.leasedAt + 359;
    store.state.dayFrac = 0.99;
    sim.update(0.2);
    expect(fs.owned).toBe(false);
    expect(fs.crop).toBeNull();
    expect(store.state.fields['a1']).toBe(fs);
  });
  it('Kündigung bricht laufenden Job ab', () => {
    const fs = store.state.fields['a2']!;
    store.assignJob('m1', 'a2', 'gerste');
    store.state.money = -20000;
    store.state.day = fs.leasedAt + 359;
    store.state.dayFrac = 0.99;
    sim.update(0.2);
    expect(fs.owned).toBe(false);
    expect(fs.lockedBy).toBeNull();
    expect(store.state.seeds.gerste).toBeCloseTo(5, 1);
  });
  it('Neupachten behält Kahlschlag', () => {
    store.state.fields['w1'] = { ...newFieldState(60), owned: false, clearedAt: 100 };
    expect(store.leaseField('w1')).toEqual({ ok: true });
    expect(store.state.fields['w1']!.clearedAt).toBe(100);
    expect(store.state.fields['w1']!.owned).toBe(true);
    expect(store.state.money).toBe(30000 - 150);
    expect(store.leaseField('w1')).toEqual({ ok: false, reason: 'Bereits gepachtet' });
  });
  it('Pacht bei zu weit überzogenem Konto wird gekündigt', () => {
    const fs = store.state.fields['a1']!;
    store.state.money = -19900;
    runDailyTick(store, fs.leasedAt + 360);
    expect(fs.owned).toBe(false);
    expect(store.state.money).toBe(-19900);
  });
});

describe('Einkauf/Verkauf', () => {
  it('Dispo-Rahmen für Saatgut', () => {
    store.state.money = -19950;
    expect(store.buySeed('gerste', 1)).toEqual({ ok: false, reason: 'Dispo-Rahmen reicht nicht aus' });
    store.state.money = -19850;
    expect(store.buySeed('gerste', 1)).toEqual({ ok: true });
  });
  it('Maschinenkauf verlangt Guthaben', () => {
    store.state.money = -100;
    expect(store.buyMachine('traktor_maehwerk')).toEqual({ ok: false, reason: 'Nicht genug Geld' });
    store.state.money = 50000;
    expect(store.buyMachine('traktor_maehwerk')).toEqual({ ok: true });
    expect(store.state.machines.at(-1)!.parkSlot).toBe(3); // Slot 2 belegt der Gratis-Traktor mit Anhänger
  });
  it('Verkauf nur am Hof, zu 50 %', () => {
    store.assignJob('m1', 'a2', 'gerste');
    expect(store.sellMachine('m1')).toEqual({ ok: false, reason: 'Maschine ist unterwegs' });
    const money = store.state.money;
    expect(store.sellMachine('m2')).toEqual({ ok: true });
    expect(store.state.money).toBe(money + MACHINES.maehdrescher_klein.price / 2);
    expect(store.state.machines.find((m) => m.id === 'm2')).toBeUndefined();
  });
});

describe('Konto & Pause', () => {
  it('Überzogen-Post einmalig', () => {
    store.state.money = -100;
    runDailyTick(store, store.state.day + 1);
    runDailyTick(store, store.state.day + 2);
    expect(store.state.mail.filter((m) => m.text.startsWith('Dein Konto ist überzogen')).length).toBe(1);
  });
  it('Pause: nichts bewegt sich, keine Kosten', () => {
    store.assignJob('m1', 'a2', 'gerste');
    store.state.speed = 0;
    const m = store.state.machines[0]!;
    const { x, money, day } = { x: m.x, money: store.state.money, day: store.state.day };
    for (let i = 0; i < 50; i++) sim.update(0.1);
    expect(m.x).toBe(x);
    expect(store.state.money).toBe(money);
    expect(store.state.day).toBe(day);
  });
});

describe('Geschwindigkeit', () => {
  it.each([10, 100] as const)('%i× erledigt den Auftrag genauso', (speed) => {
    const fs = store.state.fields['a1']!;
    fs.crop = 'weizen';
    fs.sownAt = store.state.day - 300;
    store.assignJob('m2', 'a1', null);
    store.state.speed = speed;
    const m = store.state.machines.find((x) => x.id === 'm2')!;
    runUntil(() => m.status === 'bereit');
    expect(fs.crop).toBeNull();
    expect(store.state.fields['a1']!.lockedBy).toBeNull();
  });
});
