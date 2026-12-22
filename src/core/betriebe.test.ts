import { beforeEach, describe, expect, it } from 'vitest';
import { runDailyTick } from './daily';
import { newFieldState } from './fields';
import { ledgerTotals } from './ledger';
import { createNewGame } from './newGame';
import { Simulation } from './sim';
import { GameStore } from './store';
import { makeTestMap } from './testMap';
import { blockierteWaren, bookTrip, nextTarget, nurEigene } from './verteilung';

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

/** Eigene Bäckerei mit 14 t Brot, dazu der Lieferwagen vom Start. */
const bakeryWithTruck = () => {
  own('back1');
  store.state.betriebe['back1']!.stock.brot = 14;
  return machine('m3');
};

describe('eigene Betriebe', () => {
  it('Weizen in die eigene Bäckerei: kein Erlös, keine Stromkosten, Brot entsteht', () => {
    own('back1');
    store.state.storage.weizen = 10;
    expect(store.setVerteilung('weizen', { back1: 100 })).toEqual({ ok: true });
    store.setVerteilung('brot', {}); // sonst holt der Lieferwagen das Brot gleich ab
    const money = store.state.money;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money).toBe(money);
    expect(store.state.totalRevenue).toBe(0);
    expect(store.state.betriebe['back1']!.stock.brot).toBeCloseTo(13, 6);
  });

  it('der Lieferwagen bringt das Brot zur Gaststätte, dort zahlt die Gemeinde', () => {
    const truck = bakeryWithTruck();
    const money = store.state.money;
    expect(store.startTransport(truck.id)).toEqual({ ok: true });
    runUntil(() => store.state.betriebe['back1']!.stock.brot === 0 && truck.status === 'bereit');
    expect(store.state.money - money).toBeCloseTo(14 * 400, 6);
    expect(ledgerTotals(store.state).brot).toBeCloseTo(5600, 6);
  });

  it('Abbruch nach dem Abholen bringt das Brot zurück in die Bäckerei', () => {
    const truck = bakeryWithTruck();
    store.startTransport(truck.id);
    runUntil(() => !truck.job!.pickup);
    expect(truck.cargo.brot).toBe(12);
    store.setVerteilung('brot', {}); // sonst holt die Automatik die Ladung gleich wieder
    expect(store.cancelJob(truck.id).ok).toBe(true);
    runUntil(() => truck.status === 'bereit');
    expect(store.state.betriebe['back1']!.stock.brot).toBeCloseTo(14, 6);
    expect(store.state.storage.brot).toBe(0);
    expect(ledgerTotals(store.state).brot).toBe(0);
  });

  it('in der eigenen Gaststätte kaufen die Gäste täglich aus dem Vorrat', () => {
    own('gast1');
    store.state.betriebe['gast1']!.stock.bier = 1;
    const money = store.state.money;
    runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(0.1 * 600, 6);
    expect(store.state.betriebe['gast1']!.stock.bier).toBeCloseTo(0.9, 6);
    expect(ledgerTotals(store.state).gaeste).toBeCloseTo(0.1 * 600, 6);
  });

  it.each([['back1', 'lieferwagen', 2], ['brau', 'lieferwagen', 2], ['gem1', 'roder', 1], ['obst1', 'roder', 0]] as const)('Kauf von %s: danach %s × %i', (id, type, count) => {
    store.state.money = 1e6;
    expect(store.buyBetrieb(id)).toEqual({ ok: true });
    expect(store.state.machines.filter((m) => m.type === type)).toHaveLength(count);
  });

  it('Hofladen des eigenen Gemüsehofs: Kunden kaufen täglich Kartoffeln aus dem Vorrat', () => {
    own('gem1');
    store.state.betriebe['gem1']!.stock.kartoffel = 0.5;
    const money = store.state.money;
    runDailyTick(store, store.state.day);
    runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(0.5 * 260, 6); // am zweiten Tag nur noch der Rest
    expect(ledgerTotals(store.state).hofladen).toBeCloseTo(130, 6);
  });

  it('Obsthof: Kunden kaufen nur in der Erntezeit ab Hof, zu verteilen gibt es nichts', () => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('obst1')).toEqual({ ok: true });
    expect(store.state.verteilungOffen).toEqual([]);
    for (const [day, income] of [[149, 0], [150, 320], [209, 320], [210, 0]] as const) { // 30. Mai, 1. Juni, 30. Juli, 1. August
      const before = ledgerTotals(store.state).obst;
      store.state.day = day;
      runDailyTick(store, day);
      expect(ledgerTotals(store.state).obst - before).toBeCloseTo(income, 6);
    }
  });

  it('eigene Biogasanlage: das Gas geht ins Gasnetz und wird sofort bezahlt', () => {
    own('nord');
    store.state.storage.mais = 10;
    store.setVerteilung('mais', { nord: 100 });
    const money = store.state.money;
    store.startTransport('m3');
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money - money).toBeCloseTo(10 * 1000 * 0.3, 6);
    expect(ledgerTotals(store.state).biogas).toBeCloseTo(3000, 6);
    expect(ledgerTotals(store.state).mais).toBe(0);
    expect(store.state.mail[0]!.text).toContain('10.000 kWh Biogas ins Gasnetz eingespeist');
  });

  it.each(['back1', 'brau'])('Gaststätten gibt es erst mit %s', (verarbeiter) => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('gast1')).toEqual({ ok: false, reason: 'Gaststätten gibt es erst mit einer eigenen Bäckerei oder Brauerei' });
    expect(store.state.money).toBe(1e6);
    expect(store.buyBetrieb(verarbeiter)).toEqual({ ok: true });
    expect(store.buyBetrieb('gast1')).toEqual({ ok: true });
  });
});

describe('Verteilung', () => {
  /** So viele Fahrten nacheinander planen; liefert die Ziele. */
  const trips = (good: 'weizen' | 'brot', n: number, tonnes = 12): string[] =>
    Array.from({ length: n }, () => {
      const z = nextTarget(store, good, tonnes)!;
      bookTrip(store, good, z, tonnes);
      return z.b.id;
    });

  it('Anteile werden über die Fahrten eingehalten; „Gemeinde“ geht reihum an die unverkauften Betriebe', () => {
    own('back1');
    store.setVerteilung('weizen', { back1: 70, gemeinde: 30 });
    const t = trips('weizen', 20);
    expect(t.filter((id) => id === 'back1')).toHaveLength(14);
    expect(t.filter((id) => id === 'back2')).toHaveLength(6);
  });

  it('ein Kauf ändert die Verteilung nicht: der neue Betrieb steht auf 0 %', () => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('back1')).toEqual({ ok: true });
    expect(store.state.verteilung).toEqual({});
    expect(store.state.verteilungOffen).toEqual(['back1']);
    expect(trips('weizen', 3)).toEqual(['back2', 'back2', 'back2']);
    store.verteilungGesehen(['back1']);
    expect(store.state.verteilungOffen).toEqual([]);
  });

  it('wer die Brauerei kauft, liefert die Gerste dorthin: Es gibt sonst keine Gemeinde mehr', () => {
    store.state.money = 1e6;
    store.buyBetrieb('brau');
    expect(store.state.verteilung).toEqual({ gerste: { brau: 100 } });
  });

  it('erst wenn der Käufer alle Biogasanlagen hat, geht sein Mais ohne Zutun an die eigene', () => {
    store.state.money = 1e6;
    store.buyBetrieb('nord');
    expect(store.state.verteilung).toEqual({});
    store.buyBetrieb('sued');
    expect(store.state.verteilung).toEqual({ mais: { sued: 100 } });
  });

  it('nimmt ein Ziel nichts an, geht alles an die anderen, ohne dass es danach nachholt', () => {
    own('gast1');
    store.setVerteilung('brot', { gast1: 50, gemeinde: 50 });
    store.state.betriebe['gast1']!.stock.brot = 10; // voll
    expect(trips('brot', 6, 10)).toEqual(['gast2', 'gast2', 'gast2', 'gast2', 'gast2', 'gast2']);
    store.state.betriebe['gast1']!.stock.brot = 0;
    expect(trips('brot', 4, 10)).toEqual(['gast1', 'gast2', 'gast1', 'gast2']);
  });

  it('nimmt keines an, bleibt die Ware liegen', () => {
    own('gast1');
    store.setVerteilung('brot', { gast1: 100 });
    store.state.betriebe['gast1']!.stock.brot = 10;
    expect(nextTarget(store, 'brot', 10)).toBeNull();
  });

  it('ein Anteil an einem wieder freien Betrieb zählt zur Gemeinde', () => {
    own('back1');
    store.setVerteilung('weizen', { back1: 100 });
    delete store.state.betriebe['back1'];
    expect(trips('weizen', 2)).toEqual(['back1', 'back2']); // beide unverkauft, reihum
  });

  it('nur ganze Prozente, zusammen 100 oder nichts, und nur passende Ziele', () => {
    expect(store.setVerteilung('weizen', { gemeinde: 90 }).ok).toBe(false);
    expect(store.setVerteilung('weizen', { gemeinde: 99.5, back1: 0.5 }).ok).toBe(false);
    expect(store.setVerteilung('weizen', { gemeinde: 150, back1: -50 }).ok).toBe(false);
    expect(store.setVerteilung('weizen', { nord: 100 }).ok).toBe(false);
    expect(store.setVerteilung('weizen', { gemeinde: 100, back1: 0 })).toEqual({ ok: true });
    expect(store.state.verteilung.weizen).toEqual({ gemeinde: 100 });
  });

  it('die Vorbelegung verteilt gleichmäßig auf die eigenen Abnehmer der Ware', () => {
    expect(nurEigene(store, 'weizen')).toBeNull();
    own('back1');
    expect(nurEigene(store, 'weizen')).toEqual({ back1: 100 });
    own('gast1', 'gast2');
    expect(nurEigene(store, 'brot')).toEqual({ gast1: 50, gast2: 50 });
    store.map.abnehmer.push({ ...store.map.abnehmer.find((b) => b.id === 'gast2')!, id: 'gast3' });
    own('gast3');
    expect(nurEigene(store, 'brot')).toEqual({ gast1: 34, gast2: 33, gast3: 33 });
  });

  it('volle eigene Gaststätte ist keine Sackgasse: das Brot wartet', () => {
    own('back1', 'gast1');
    store.state.betriebe['back1']!.stock.brot = 10;
    store.state.betriebe['gast1']!.stock.brot = 10; // voll
    store.setVerteilung('brot', { gast1: 100 });
    expect(nextTarget(store, 'brot', 10)).toBeNull();
    expect(blockierteWaren(store)).toEqual([]);
  });
});

describe('Heu', () => {
  /** Wiese Nr. 1 (1 ha), im Juni von einem eigenen Traktor mit Mähwerk gemäht. */
  const mown = () => {
    const map = makeTestMap();
    map.fields.push({ ...map.fields[0]!, id: 'g1', kind: 'wiese', name: 'Wiese Nr. 1' });
    store = new GameStore(createNewGame(map, 'testdorf', 150), map);
    sim = new Simulation(store);
    store.state.fields['g1'] = { ...newFieldState(150), lastCut: 0 };
    expect(store.buyMachine('traktor_maehwerk')).toEqual({ ok: true });
    const mower = store.state.machines.find((m) => m.type === 'traktor_maehwerk')!;
    store.setVerteilung('heu', {}); // erst trocknen, dann liefern
    expect(store.assignJob(mower.id, 'g1', null)).toEqual({ ok: true });
    runUntil(() => mower.status === 'bereit');
    return store.state.fields['g1']!;
  };

  it('trocknet drei Tage auf der Wiese, kommt ins Lager und wird erst beim Pferdehof bezahlt', () => {
    const fs = mown();
    expect(fs.heu).toBe(2.5);
    runDailyTick(store, fs.lastCut + 2);
    expect(store.state.storage.heu).toBe(0);
    runDailyTick(store, fs.lastCut + 3);
    expect(store.state.storage.heu).toBe(2.5);
    expect(fs.heu).toBe(0);
    expect(store.state.totalRevenue).toBe(0);
    store.setVerteilung('heu', { gemeinde: 100 });
    expect(store.startTransport('m3')).toEqual({ ok: true });
    const money = store.state.money;
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money - money).toBeCloseTo(2.5 * 200, 6);
  });

  it('endet die Pacht beim Trocknen, kommt das Heu trotzdem ins Lager', () => {
    const fs = mown();
    fs.endsAt = fs.lastCut + 1;
    runDailyTick(store, fs.lastCut + 1);
    expect(fs.owned).toBe(false);
    expect(store.state.storage.heu).toBe(2.5);
  });

  it('im eigenen Pferdehof wird das Heu nach und nach bei Reitstunden verfüttert', () => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('pferd1')).toEqual({ ok: true });
    store.state.betriebe['pferd1']!.stock.heu = 0.25;
    const money = store.state.money;
    for (let i = 0; i < 3; i++) runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(0.25 * 500, 6);
    expect(ledgerTotals(store.state).reitstunden).toBeCloseTo(0.25 * 500, 6);
    expect(store.state.betriebe['pferd1']!.stock.heu).toBeCloseTo(0, 6);
  });

  it('Lieferung in den eigenen Pferdehof bringt erst bei den Reitstunden Geld; ist das Lager voll, nimmt er nichts an', () => {
    own('pferd1');
    store.setVerteilung('heu', { pferd1: 100 });
    store.state.storage.heu = 2.5;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    const money = store.state.money;
    runUntil(() => store.state.betriebe['pferd1']!.stock.heu === 2.5);
    expect(store.state.money).toBe(money);
    expect(store.state.betriebe['pferd1']!.stock.heu).toBe(2.5);
    store.state.betriebe['pferd1']!.stock.heu = 30;
    expect(nextTarget(store, 'heu', 2.5)).toBeNull();
  });
});

describe('Tankstellen', () => {
  /** Zweite Tankstelle am Hof, näher als die Teststation. */
  const twoStations = () => {
    const map = makeTestMap();
    map.stations.push({ id: 'station2', name: 'Hofstation', address: 'Hof 1', x: 0, y: 20, node: 0 });
    store = new GameStore(createNewGame(map), map);
    sim = new Simulation(store);
  };
  /** Traktor mit leerem Tank losschicken; liefert, wo er tankt. */
  const refuel = () => {
    const m = machine('m3');
    m.fuel = 0;
    store.state.storage.mais = 5;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    runUntil(() => m.status === 'tankt');
    const index = m.tankStop!.station;
    const money = store.state.money;
    runUntil(() => m.status !== 'tankt');
    return { station: store.map.stations[index]!.id, cost: money - store.state.money };
  };

  it('getankt wird an der nächsten oder an der gewählten Tankstelle', () => {
    twoStations();
    expect(refuel().station).toBe('station2');
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.setTankwahl('station1')).toEqual({ ok: true });
    expect(refuel().station).toBe('station1');
    expect(store.setTankwahl('gibtsnicht')).toEqual({ ok: false, reason: 'Unbekannte Tankstelle' });
  });

  it('die eigene verkauft zum Einkaufspreis und bringt jeden Tag Geld von Autofahrern', () => {
    store.state.money = 1e5;
    expect(store.buyTankstelle('station1')).toEqual({ ok: true });
    expect(store.state.money).toBe(2e4);
    expect(store.buyTankstelle('station1')).toEqual({ ok: false, reason: 'Die Tankstelle gehört dir schon' });
    expect(refuel().cost).toBeCloseTo(120 * 1.2, 6);
    const money = store.state.money;
    runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(120 * 0.6, 6);
  });
});
