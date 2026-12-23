import { beforeEach, describe, expect, it } from 'vitest';
import { runDailyTick } from './daily';
import { newFieldState } from './fields';
import { ledgerTotals } from './ledger';
import { createNewGame } from './newGame';
import { Simulation, parkPosition } from './sim';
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

/** Der Lieferwagen vom Start, fest dem Betrieb zugeordnet. */
const truckOf = (betrieb: string) => {
  const m = machine('m3');
  m.betrieb = betrieb;
  return m;
};
/** Eigene Bäckerei mit 14 t Brot und ihr Lieferwagen. */
const bakeryWithTruck = () => {
  own('back1');
  store.state.betriebe['back1']!.stock.brot = 14;
  return truckOf('back1');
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

  it.each(['back1', 'brau', 'obst1', 'vieh1'])('Kauf von %s: ein Lieferwagen kommt dazu, der dorthin gehört und dort parkt', (id) => {
    store.state.money = 1e6;
    expect(store.buyBetrieb(id)).toEqual({ ok: true });
    expect(store.state.machines.filter((m) => m.type === 'lieferwagen')).toHaveLength(2);
    const van = store.state.machines.at(-1)!;
    expect(van.betrieb).toBe(id);
    expect([van.x, van.y]).toEqual(parkPosition(store.abnehmerById(id)!, 0));
  });

  it('Gemüsehof bringt einen Roder; Betriebe, die nichts ausliefern, kein Fahrzeug', () => {
    store.state.money = 1e7;
    for (const id of ['back1', 'obst1', 'vieh1']) store.buyBetrieb(id); // vieh1, damit der Metzger zu haben ist
    const vorher = store.state.machines.length;
    for (const id of ['gast1', 'super1', 'metz1', 'saft1']) expect(store.buyBetrieb(id)).toEqual({ ok: true });
    expect(store.state.machines).toHaveLength(vorher);
    expect(store.buyBetrieb('gem1')).toEqual({ ok: true });
    expect(store.state.machines.at(-1)).toMatchObject({ type: 'roder', betrieb: null });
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

  describe('Obsthof', () => {
    /** Kirschgarten (Juni und Juli je Tag 0,32 t Saft) ohne Lieferwagen; liefert die Einnahmen ab Hof an diesem Tag. */
    const tag = (day: number): number => {
      const before = ledgerTotals(store.state).abhof;
      store.state.day = day;
      runDailyTick(store, day);
      return ledgerTotals(store.state).abhof - before;
    };
    const saft = () => store.state.betriebe['obst1']!.stock.saft ?? 0;
    beforeEach(() => {
      store.state.machines = store.state.machines.filter((m) => m.type !== 'lieferwagen');
      own('obst1');
    });

    it('nimmt laut Verteilung niemand den Saft, kaufen ihn Kunden in der Erntezeit gleich ab Hof', () => {
      expect(store.setVerteilung('saft', {})).toEqual({ ok: true });
      for (const [day, income] of [[149, 0], [150, 640], [209, 640], [210, 0]] as const) { // 30. Mai, 1. Juni, 30. Juli, 1. August
        expect(tag(day)).toBeCloseTo(income, 6);
      }
      expect(saft()).toBe(0);
    });

    it('sonst warten bis zu 8 t auf den Lieferwagen, der Überschuss und nach der Saison der Rest gehen ab Hof weg', () => {
      let income = 0;
      for (let day = 150; day < 150 + 23; day++) income += tag(day); // 23 × 0,32 t = 7,36 t
      expect(income).toBe(0);
      expect(saft()).toBeCloseTo(7.36, 6);
      expect(tag(173) + tag(174) + tag(175)).toBeCloseTo(0.32 * 2000, 6);
      expect(saft()).toBe(8);
      expect(tag(210)).toBeCloseTo(8 * 2000, 6); // 1. August
      expect(saft()).toBe(0);
    });
  });

  it('der Lieferwagen des Obsthofs bringt den Saft reihum zu Gaststätten, Getränkemarkt und Supermarkt, dort zahlt die Gemeinde', () => {
    own('obst1');
    const van = truckOf('obst1');
    const money = store.state.money;
    for (const target of ['gast1', 'gast2', 'saft1', 'super1']) {
      store.state.betriebe['obst1']!.stock.saft = 4;
      expect(store.startTransport(van.id)).toEqual({ ok: true });
      expect(van.job).toMatchObject({ pickup: 'obst1', target, good: 'saft' });
      runUntil(() => van.status === 'bereit');
    }
    expect(store.state.money - money).toBeCloseTo(16 * 3200, 6);
    expect(ledgerTotals(store.state).saft).toBeCloseTo(16 * 3200, 6);
  });

  it('im eigenen Getränkemarkt kaufen Kunden täglich Saft, den der Obsthof liefert', () => {
    own('obst1', 'saft1');
    const van = truckOf('obst1');
    store.setVerteilung('saft', { saft1: 100 });
    store.state.betriebe['obst1']!.stock.saft = 4;
    expect(store.startTransport(van.id)).toEqual({ ok: true });
    runUntil(() => van.status === 'bereit');
    expect(ledgerTotals(store.state).saft).toBe(0); // Geld gibt es erst von den Kunden
    const stock = store.state.betriebe['saft1']!.stock;
    const [kunden, vorrat] = [ledgerTotals(store.state).getraenkemarkt, stock.saft!];
    runDailyTick(store, store.state.day);
    expect(ledgerTotals(store.state).getraenkemarkt - kunden).toBeCloseTo(0.05 * 4500, 6);
    expect(stock.saft).toBeCloseTo(vorrat - 0.05, 6);
  });

  it('im eigenen Supermarkt kaufen Kunden täglich alle fünf Waren aus dem Vorrat, fehlt eine, bringt sie nichts', () => {
    own('super1');
    const stock = (store.state.betriebe['super1']!.stock = { saft: 1, kartoffel: 1, brot: 1, milch: 1 } as Record<string, number>);
    const alles = 0.03 * 4500 + 0.6 * 280 + 0.2 * 750 + 0.3 * 1000;
    runDailyTick(store, store.state.day);
    expect(ledgerTotals(store.state).supermarkt).toBeCloseTo(alles, 6);
    stock.bier = 0.1; // weniger, als die Kunden wollen
    runDailyTick(store, store.state.day);
    expect(ledgerTotals(store.state).supermarkt).toBeCloseTo(alles + 0.03 * 4500 + 0.4 * 280 + 0.2 * 750 + 0.3 * 1000 + 0.1 * 550, 6);
    expect(stock.bier).toBeCloseTo(0, 6);
  });

  it('ein voller Supermarkt nimmt nur die fehlenden Waren an', () => {
    own('super1');
    store.state.betriebe['super1']!.stock.kartoffel = 15;
    store.setVerteilung('kartoffel', { super1: 100 });
    store.setVerteilung('brot', { super1: 100 });
    expect(nextTarget(store, 'kartoffel', 5)?.b.id).toBe('gem1'); // Überlauf an die Gemeinde
    expect(nextTarget(store, 'brot', 5)?.b.id).toBe('super1');
  });

  it('den Getränkemarkt gibt es erst mit einem Obsthof', () => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('saft1')).toEqual({ ok: false, reason: 'Getränkemärkte gibt es erst, wenn du sie beliefern kannst. Es fehlt: Obsthof (Fruchtsaft)' });
    expect(store.state.money).toBe(1e6);
    expect(store.buyBetrieb('obst1')).toEqual({ ok: true });
    expect(store.buyBetrieb('saft1')).toEqual({ ok: true });
    expect(store.state.money).toBe(1e6 - 120000 - 40000);
  });

  it.each([
    ['nord', 'Biogasanlagen', 'Maishäcksler (Mais)', () => store.buyMachine('haecksler')],
    ['pferd1', 'Pferdehöfe', 'Traktor mit Mähwerk (Heu)', () => store.buyMachine('traktor_maehwerk')],
    ['holz1', 'Holzbetriebe', 'Forst-Harvester (Holz)', () => store.buyMachine('harvester')],
    ['metz1', 'Metzger', 'Viehzucht (Fleisch)', () => store.buyBetrieb('vieh1')],
    ['super1', 'Supermärkte', 'Obsthof (Fruchtsaft) oder Kartoffelroder (Kartoffeln) oder Bäckerei (Brot) oder Brauerei (Bier) oder Viehzucht (Milch)', () => store.buyMachine('roder')],
  ] as const)('%s ist erst zu haben, wenn man ihn beliefern kann', (id, plural, fehlt, freischalten) => {
    store.state.money = 1e7;
    expect(store.buyBetrieb(id)).toEqual({ ok: false, reason: `${plural} gibt es erst, wenn du sie beliefern kannst. Es fehlt: ${fehlt}` });
    expect(freischalten()).toEqual({ ok: true });
    expect(store.buyBetrieb(id)).toEqual({ ok: true });
  });

  it.each(['brau', 'back1', 'vieh1', 'gem1', 'obst1'])('%s ist mit der Startausrüstung zu haben', (id) => {
    store.state.money = 1e6;
    expect(store.buyBetrieb(id)).toEqual({ ok: true });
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

  const gastSperre = { ok: false, reason: 'Gaststätten gibt es erst, wenn du sie beliefern kannst. Es fehlt: Brauerei (Bier) oder Bäckerei (Brot) oder Obsthof (Fruchtsaft)' };

  it.each(['back1', 'brau', 'obst1'])('Gaststätten gibt es erst mit %s', (quelle) => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('gast1')).toEqual(gastSperre);
    expect(store.state.money).toBe(1e6);
    expect(store.buyBetrieb(quelle)).toEqual({ ok: true });
    expect(store.buyBetrieb('gast1')).toEqual({ ok: true });
  });

  it('eine Viehzucht schaltet Gaststätten nicht frei', () => {
    store.state.money = 1e6;
    store.buyBetrieb('vieh1');
    expect(store.buyBetrieb('gast1')).toEqual(gastSperre);
  });
});

describe('feste Lieferwagen', () => {
  const at = (m: { x: number; y: number; parkSlot: number }, ort: { x: number; y: number }) =>
    expect([m.x, m.y]).toEqual(parkPosition(ort, m.parkSlot));

  it('der Wagen des Hofs lässt das Brot liegen, der der Bäckerei den Weizen am Hof', () => {
    own('back1');
    store.state.betriebe['back1']!.stock.brot = 14;
    expect(store.startTransport('m3').ok).toBe(false);
    store.state.betriebe['back1']!.stock.brot = 0;
    store.state.storage.weizen = 20;
    expect(store.startTransport(truckOf('back1').id).ok).toBe(false);
    expect(store.state.storage.weizen).toBe(20);
  });

  it('umstellen: Der freie Wagen fährt zum neuen Standplatz und zurück', () => {
    own('back1');
    const van = machine('m3');
    expect(store.setStandort('m3', 'back1')).toEqual({ ok: true });
    expect(van).toMatchObject({ betrieb: 'back1', parkSlot: 0, status: 'rueckfahrt' });
    runUntil(() => van.status === 'bereit');
    at(van, store.abnehmerById('back1')!);
    expect(store.setStandort('m3', null)).toEqual({ ok: true });
    expect(van.parkSlot).toBe(2); // neben Traktor und Mähdrescher
    runUntil(() => van.status === 'bereit');
    at(van, store.hof);
  });

  it('während der Lieferung umgestellt: Er liefert noch ab und fährt dann zum neuen Standort', () => {
    own('back1');
    const van = machine('m3');
    store.state.storage.mais = 5;
    store.startTransport('m3');
    expect(store.setStandort('m3', 'back1')).toEqual({ ok: true });
    expect(van.status).toBe('anfahrt');
    runUntil(() => van.status === 'bereit');
    expect(ledgerTotals(store.state).mais).toBeCloseTo(5 * 200, 6);
    at(van, store.abnehmerById('back1')!);
  });

  it('beim Tanken auf der Rückfahrt umgestellt: Er kommt am neuen Standort an', () => {
    own('back1');
    const van = machine('m3');
    store.state.storage.mais = 5;
    store.startTransport('m3');
    runUntil(() => van.status === 'rueckfahrt');
    van.fuel = 0;
    runUntil(() => van.status === 'tankt');
    expect(store.setStandort('m3', 'back1')).toEqual({ ok: true });
    runUntil(() => van.status === 'bereit');
    at(van, store.abnehmerById('back1')!);
  });

  it('nur eigene Betriebe, die etwas ausliefern, und nur Lieferwagen', () => {
    own('super1', 'back1');
    expect(store.setStandort('m3', 'back2')).toEqual({ ok: false, reason: 'Der Betrieb gehört dir nicht' });
    expect(store.setStandort('m3', 'super1')).toEqual({ ok: false, reason: 'Dort gibt es nichts abzuholen' });
    expect(store.setStandort('m2', 'back1')).toEqual({ ok: false, reason: 'Nur Lieferwagen lassen sich zuordnen' });
    expect(machine('m3').betrieb).toBeNull();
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
    store.buyMachine('haecksler');
    store.buyBetrieb('nord');
    expect(store.state.verteilung).toEqual({});
    store.buyBetrieb('sued');
    expect(store.state.verteilung).toEqual({ mais: { sued: 100 } });
  });

  it('nimmt ein Ziel nichts an, geht alles an die anderen, ohne dass es danach nachholt', () => {
    own('gast1');
    store.setVerteilung('brot', { gast1: 50, gemeinde: 50 });
    store.state.betriebe['gast1']!.stock.brot = 10; // voll
    expect(trips('brot', 4, 10)).toEqual(['gast2', 'super1', 'gast2', 'super1']); // Gemeinde reihum
    store.state.betriebe['gast1']!.stock.brot = 0;
    expect(trips('brot', 4, 10)).toEqual(['gast1', 'gast2', 'gast1', 'super1']);
  });

  it('sind die eigenen voll, geht die Ware an die Gemeinde', () => {
    own('gast1');
    store.setVerteilung('brot', { gast1: 100 });
    store.state.betriebe['gast1']!.stock.brot = 10;
    expect(nextTarget(store, 'brot', 10)?.b.id).toBe('gast2');
    own('gast2', 'super1'); // nichts mehr in Gemeindehand
    expect(nextTarget(store, 'brot', 10)).toBeNull();
  });

  it('ohne Anteil läuft nichts an die Gemeinde über', () => {
    own('gast1');
    store.state.betriebe['gast1']!.stock.brot = 10;
    expect(store.setVerteilung('brot', {})).toEqual({ ok: true });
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

  it('volle eigene Betriebe ohne Abnehmer in Gemeindehand werden ab einer vollen Wagenladung gemeldet', () => {
    own('back1', 'gast1', 'gast2', 'super1');
    store.state.betriebe['gast1']!.stock.brot = 10; // voll
    store.setVerteilung('brot', { gast1: 100 });
    store.state.betriebe['back1']!.stock.brot = 11;
    expect(blockierteWaren(store)).toEqual([]);
    store.state.betriebe['back1']!.stock.brot = 12;
    const list = blockierteWaren(store);
    expect(list).toHaveLength(1);
    expect(list[0]!.gruende).toEqual(['Gaststätte Eins: Lager für Brot ist voll', 'Keine Gaststätten und Supermärkte mehr in Gemeindehand']);
    expect(list[0]!.annehmer.map((b) => b.id)).toEqual(['gast2', 'super1']);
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
    expect(store.buyMachine('traktor_maehwerk')).toEqual({ ok: true });
    expect(store.buyBetrieb('pferd1')).toEqual({ ok: true });
    store.state.betriebe['pferd1']!.stock.heu = 0.25;
    const money = store.state.money;
    for (let i = 0; i < 3; i++) runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(0.25 * 500, 6);
    expect(ledgerTotals(store.state).reitstunden).toBeCloseTo(0.25 * 500, 6);
    expect(store.state.betriebe['pferd1']!.stock.heu).toBeCloseTo(0, 6);
  });

  it('Lieferung in den eigenen Pferdehof bringt erst bei den Reitstunden Geld; ist das Lager voll, geht das Heu an die Gemeinde', () => {
    own('pferd1');
    store.setVerteilung('heu', { pferd1: 100 });
    store.state.storage.heu = 2.5;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    const money = store.state.money;
    runUntil(() => store.state.betriebe['pferd1']!.stock.heu === 2.5);
    expect(store.state.money).toBe(money);
    expect(store.state.betriebe['pferd1']!.stock.heu).toBe(2.5);
    store.state.betriebe['pferd1']!.stock.heu = 30;
    expect(nextTarget(store, 'heu', 2.5)?.b.id).toBe('pferd2');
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
