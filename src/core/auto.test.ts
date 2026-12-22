import { beforeEach, describe, expect, it } from 'vitest';
import { runDailyTick } from './daily';
import { seedShortages } from './auto';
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
    store.setAnbau('a2', 'gerste');
    expect(machine('m1').status).toBe('bereit');
    store.state.day = start; // März
    runDailyTick(store, store.state.day);
    expect(machine('m1').status).toBe('anfahrt');
    runUntil(() => machine('m1').status === 'bereit');
    expect(store.state.fields['a2']!.crop).toBe('gerste');
  });

  it('die gewählte Frucht wird in jedem Monat ihrer Aussaatzeit gesät, sonst nicht', () => {
    store.state.seeds.weizen = 5;
    store.setAnbau('a2', 'weizen'); // Aussaat September und Oktober
    store.assignMachine('a2', 'saeen', 'm1');
    expect(machine('m1').status).toBe('bereit'); // März
    store.state.day = 9 * 30 + 5; // Oktober
    runDailyTick(store, store.state.day);
    expect(machine('m1').job?.crop).toBe('weizen');
  });

  it('ohne festgelegte Frucht wird nicht gesät', () => {
    store.assignMachine('a2', 'saeen', 'm1');
    runDailyTick(store, store.state.day);
    expect(machine('m1').status).toBe('bereit');
  });

  it('fehlendes Saatgut: eine Meldung, dann 30 Tage Ruhe', () => {
    store.state.seeds.gerste = 0;
    store.assignMachine('a2', 'saeen', 'm1');
    store.setAnbau('a2', 'gerste');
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
    store.setAnbau('a1', 'gerste');
    runUntil(() => fs.crop === 'gerste');
    expect(store.state.seeds.gerste).toBeLessThan(5);
  });

  it('Zuordnung nur mit passender Maschine und eigenem Feld', () => {
    expect(store.assignMachine('a1', 'ernten', 'm1').ok).toBe(false); // Sämaschine kann nicht ernten
    expect(store.assignMachine('a1', 'abholzen', 'm1').ok).toBe(false); // Acker kennt kein Abholzen
    expect(store.assignMachine('w1', 'abholzen', null).ok).toBe(false); // Wald gehört dir nicht
    expect(store.setAnbau('w1', 'gerste').ok).toBe(false); // nicht gepachtet
    expect(store.setAnbau('a1', 'heu' as never).ok).toBe(false); // keine Ackerfrucht
  });

  it('angebaut wird nur, wofür man die Maschinen hat; auch Saatgut gibt es nur dafür', () => {
    const fehlt = { ok: false, reason: 'Für Kartoffeln fehlt dir: Kartoffelroder' };
    expect(store.setAnbau('a2', 'kartoffel')).toEqual(fehlt);
    store.state.money = 1000;
    expect(store.buySeed('kartoffel', 1)).toEqual(fehlt);
    expect(store.state.money).toBe(1000);
    store.state.seeds.kartoffel = 5;
    store.state.day = 95; // April: Aussaatzeit
    expect(store.assignJob('m1', 'a2', 'kartoffel').ok).toBe(false);
    store.state.money = 1e6;
    store.buyMachine('roder');
    expect(store.buySeed('kartoffel', 1)).toEqual({ ok: true });
    expect(store.setAnbau('a2', 'kartoffel')).toEqual({ ok: true });
    store.assignMachine('a2', 'saeen', 'm1');
    expect(machine('m1').job?.crop).toBe('kartoffel');
    store.state.machines = store.state.machines.filter((m) => m.type !== 'traktor_saat');
    expect(store.setAnbau('a1', 'gerste')).toEqual({ ok: false, reason: 'Für Gerste fehlt dir: Traktor mit Sämaschine' });
  });

  it('Kündigung der Pacht löscht Zuordnung und Fruchtwahl', () => {
    store.assignMachine('a2', 'saeen', 'm1');
    store.setAnbau('a2', 'gerste');
    store.state.money = -20000;
    runDailyTick(store, store.state.fields['a2']!.leasedAt + 360);
    const fs = store.state.fields['a2']!;
    expect(fs.owned).toBe(false);
    expect(fs.assigned).toEqual({});
    expect(fs.anbau).toBeNull();
  });
});

describe('Saatgut-Engpass', () => {
  it('meldet anstehende Aussaat ohne Saatgut, bis das Lager reicht', () => {
    store.state.seeds.gerste = 0;
    store.setAnbau('a2', 'gerste'); // März
    let s = seedShortages(store);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ crop: 'gerste', need: 1, have: 0, fieldIds: ['a2'] });
    store.state.seeds.gerste = 1;
    expect(seedShortages(store)).toEqual([]);
  });

  it('zählt den Bedarf mehrerer Felder zusammen', () => {
    store.state.fields['a1']!.crop = null;
    store.setAnbau('a1', 'gerste');
    store.setAnbau('a2', 'gerste');
    store.state.seeds.gerste = 1.5;
    const s = seedShortages(store);
    expect(s[0]).toMatchObject({ need: 2, have: 1.5 });
  });

  it('kein Engpass außerhalb der Aussaatzeit, bei bestelltem oder gerade bearbeitetem Feld', () => {
    store.state.seeds.gerste = 0;
    store.setAnbau('a2', 'gerste');
    store.state.day = 200; // Juli: keine Aussaatzeit für Gerste
    expect(seedShortages(store)).toEqual([]);
    store.state.day = 60;
    store.state.fields['a2']!.lockedBy = 'm1';
    expect(seedShortages(store)).toEqual([]);
    store.state.fields['a2']!.lockedBy = null;
    store.state.fields['a2']!.crop = 'gerste';
    expect(seedShortages(store)).toEqual([]);
  });
});

describe('Pacht kündigen', () => {
  const fieldState = () => store.state.fields['a2']!;

  it('endet zum nächsten Jahrestag, bis dahin bleibt das Feld nutzbar', () => {
    store.state.day = fieldState().leasedAt + 100;
    expect(store.cancelLease('a2')).toEqual({ ok: true });
    expect(fieldState().endsAt).toBe(fieldState().leasedAt + 360);
    expect(store.cancelLease('a2').ok).toBe(false); // doppelt kündigen
    runDailyTick(store, fieldState().leasedAt + 359);
    expect(fieldState().owned).toBe(true);
    runDailyTick(store, fieldState().leasedAt + 360);
    expect(fieldState().owned).toBe(false);
    expect(store.state.mail.some((m) => m.text.startsWith('Pacht für Acker Nr. 2 bezahlt'))).toBe(false); // keine weitere Jahrespacht
    expect(store.state.mail.some((m) => m.text.startsWith('Pacht für Acker Nr. 2 ist beendet'))).toBe(true);
  });

  it('am Jahrestag selbst gekündigt: Ende erst im Jahr darauf', () => {
    store.state.day = fieldState().leasedAt + 360;
    store.cancelLease('a2');
    expect(fieldState().endsAt).toBe(fieldState().leasedAt + 720);
  });

  it('Kündigung lässt sich zurücknehmen, danach läuft die Pacht weiter', () => {
    store.cancelLease('a2');
    expect(store.revokeCancellation('a2').ok).toBe(true);
    expect(fieldState().endsAt).toBeNull();
    store.state.money = 1e6;
    runDailyTick(store, fieldState().leasedAt + 360);
    expect(fieldState().owned).toBe(true);
    expect(store.revokeCancellation('a2').ok).toBe(false);
  });

  it('beim Ende wird ein laufender Job abgebrochen und die Zuordnung gelöst', () => {
    store.assignMachine('a2', 'saeen', 'm1');
    store.setAnbau('a2', 'gerste');
    expect(machine('m1').status).toBe('anfahrt');
    store.cancelLease('a2');
    runDailyTick(store, fieldState().endsAt!);
    expect(fieldState().owned).toBe(false);
    expect(fieldState().lockedBy).toBeNull();
    expect(fieldState().assigned).toEqual({});
    expect(store.state.seeds.gerste).toBeCloseTo(5, 1);
  });

  it('Automatik sät nur, was vor dem Ende der Pacht noch reif wird', () => {
    store.setAnbau('a2', 'gerste'); // März, 120 Tage bis zur Reife
    store.state.day = 70;
    fieldState().endsAt = 70 + 100; // Pacht endet vor der Reife
    store.assignMachine('a2', 'saeen', 'm1');
    runDailyTick(store, 70);
    expect(machine('m1').status).toBe('bereit');
    fieldState().endsAt = 70 + 130; // reicht gerade
    runDailyTick(store, 70);
    expect(machine('m1').status).toBe('anfahrt');
  });
});

