import { beforeEach, describe, expect, it } from 'vitest';
import { BETRIEB_PRICE, GOODS, MACHINES, VERARBEITUNG } from '../config/balance';
import { ledgerTotals } from './ledger';
import { runDailyTick } from './daily';
import { createNewGame } from './newGame';
import { emptyStock, stockTotal } from './stock';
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
  it('Neues Spiel enthält einen Lieferwagen und leere Lager', () => {
    expect(machine('m3').type).toBe('lieferwagen');
    expect(store.state.storage).toEqual(emptyStock());
  });

  it('das Startsaatgut reicht für das zweite Startfeld, mindestens 5', () => {
    expect(store.state.seeds.gerste).toBe(5);
    const map = makeTestMap();
    map.fields.find((f) => f.id === 'a2')!.areaHa = 11.7;
    expect(createNewGame(map).seeds.gerste).toBe(12);
  });
});

describe('Mais ins Lager', () => {
  it('Mais erntet nur der Maishäcksler, und nur ihn; er kommt ohne Geld ins Lager', () => {
    store.state.machines = store.state.machines.filter((m) => m.id !== 'm3'); // sonst führe der Lieferwagen den Mais gleich weg
    fieldA1().crop = 'mais';
    fieldA1().sownAt = store.state.day - 150;
    expect(store.assignJob('m2', 'a1', null)).toEqual({ ok: false, reason: 'Mais erntet nur der Maishäcksler' });
    store.state.money = 1e5;
    expect(store.buyMachine('haecksler')).toEqual({ ok: true });
    const chopper = store.state.machines.find((m) => m.type === 'haecksler')!;
    const money = store.state.money;
    expect(store.assignJob(chopper.id, 'a1', null)).toEqual({ ok: true });
    runUntil(() => chopper.status === 'bereit');
    expect(store.state.money).toBe(money);
    expect(store.state.totalRevenue).toBe(0);
    expect(store.state.storage.mais).toBeCloseTo(10, 6); // 1 ha × 10 t
    expect(fieldA1().crop).toBeNull();
    fieldA1().crop = 'weizen';
    fieldA1().sownAt = store.state.day - 300;
    expect(store.assignJob(chopper.id, 'a1', null)).toEqual({ ok: false, reason: 'Der Maishäcksler erntet nur Mais' });
  });

  it('Saatgut für Mais gibt es erst mit dem Häcksler', () => {
    expect(store.buySeed('mais', 1)).toEqual({ ok: false, reason: 'Für Mais fehlt dir: Maishäcksler' });
    store.state.money = 1e5;
    store.buyMachine('haecksler');
    expect(store.buySeed('mais', 1)).toEqual({ ok: true });
  });

  it.each([['gerste', 120, 6.5], ['weizen', 300, 7.5]] as const)('%s-Ernte bringt kein Geld, sondern Tonnen im Lager', (crop, days, yieldT) => {
    store.state.machines = store.state.machines.filter((m) => m.id !== 'm3');
    fieldA1().crop = crop;
    fieldA1().sownAt = store.state.day - days;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(store.state.totalRevenue).toBe(0);
    expect(store.state.storage[crop]).toBeCloseTo(yieldT, 6);
    expect(store.state.storage.mais).toBe(0);
  });

  it('Raps-Ernte bringt kein Geld, sondern Tonnen im Lager', () => {
    store.state.machines = store.state.machines.filter((m) => m.id !== 'm3');
    fieldA1().crop = 'raps';
    fieldA1().sownAt = store.state.day - 330;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(store.state.totalRevenue).toBe(0);
    expect(store.state.storage.raps).toBeCloseTo(3.8, 6);
  });
});

describe('Viehzucht und Metzger', () => {
  it('die eigene Viehzucht macht aus Raps Milch und Fleisch; ihr Lieferwagen bringt beides weiter', () => {
    store.state.money = 1e6;
    expect(store.buyBetrieb('vieh1')).toEqual({ ok: true });
    const van = store.state.machines.find((m) => m.betrieb === 'vieh1')!;
    store.setVerteilung('milch', {}); // erst verarbeiten, dann liefern
    store.setVerteilung('fleisch', {});
    store.state.storage.raps = 36; // drei Fuhren: ergibt genug Fleisch für eine Ladung
    const money = store.state.money;
    const stock = store.state.betriebe['vieh1']!.stock;
    runUntil(() => {
      if (machine('m3').status === 'bereit' && store.state.storage.raps > 0) store.startTransport('m3');
      return store.state.storage.raps === 0 && machine('m3').status === 'bereit';
    });
    expect(stock.milch).toBe(36);
    expect(stock.fleisch).toBeCloseTo(2.88, 6);
    expect(store.state.money).toBe(money); // Geld gibt es erst für die Produkte
    store.setVerteilung('milch', { gemeinde: 100 });
    store.setVerteilung('fleisch', { gemeinde: 100 });
    expect(store.startTransport(van.id)).toEqual({ ok: true });
    expect(van.job).toMatchObject({ pickup: 'vieh1', target: 'super1', good: 'milch' });
    runUntil(() => stock.milch === 0 && stock.fleisch === 0 && van.status === 'bereit');
    expect(ledgerTotals(store.state).milch).toBeCloseTo(36 * 500, 6);
    expect(ledgerTotals(store.state).fleisch).toBeCloseTo(2.88 * 3000, 6);
    expect(store.state.mail.some((m) => m.text.includes('2,9 t Fleisch bei Metzger Eins abgeliefert'))).toBe(true);
  });

  it('in der eigenen Metzgerei kaufen die Kunden täglich Fleisch', () => {
    store.state.betriebe['metz1'] = { stock: { fleisch: 1 }, open: true };
    const money = store.state.money;
    runDailyTick(store, store.state.day);
    expect(store.state.money - money).toBeCloseTo(0.04 * 6000, 6);
    expect(ledgerTotals(store.state).metzger).toBeCloseTo(240, 6);
    expect(store.state.betriebe['metz1']!.stock.fleisch).toBeCloseTo(0.96, 6);
  });
});

describe('Kartoffeln', () => {
  const roder = () => store.state.machines.find((m) => m.type === 'roder')!;

  it('ohne Roder gibt es weder Saatgut noch Anbau noch einen Säauftrag', () => {
    const gesperrt = { ok: false, reason: 'Für Kartoffeln fehlt dir: Kartoffelroder' };
    expect(store.buySeed('kartoffel', 1)).toEqual(gesperrt);
    expect(store.setAnbau('a2', 'kartoffel')).toEqual(gesperrt);
    expect(store.assignJob('m1', 'a2', 'kartoffel')).toEqual(gesperrt);
  });

  it('nur der Roder erntet sie, und nur sie; der Lieferwagen bringt sie zum Gemüsehof', () => {
    store.state.money = 1e6;
    expect(store.buyMachine('roder')).toEqual({ ok: true });
    fieldA1().crop = 'kartoffel';
    fieldA1().sownAt = store.state.day - 140;
    expect(store.assignJob('m2', 'a1', null)).toEqual({ ok: false, reason: 'Kartoffeln erntet nur der Kartoffelroder' });
    expect(store.assignMachine('a1', 'roden', roder().id)).toEqual({ ok: true }); // zugeordnet: fährt von selbst los
    runUntil(() => ledgerTotals(store.state).kartoffel > 20 * 130 - 1, 400000); // 1 ha × 20 t, zwei Fuhren
    expect(ledgerTotals(store.state).kartoffel).toBeCloseTo(20 * 130, 6);
    expect(fieldA1().crop).toBeNull();
    expect(store.state.mail.some((m) => m.text.includes('Kartoffeln bei Gemüsehof Eins abgeliefert'))).toBe(true);
    runUntil(() => roder().status === 'bereit');
    fieldA1().crop = 'weizen';
    fieldA1().sownAt = store.state.day - 300;
    expect(store.assignJob(roder().id, 'a1', null)).toEqual({ ok: false, reason: 'Der Kartoffelroder erntet nur Kartoffeln' });
  });
});

describe('Biogasanlage', () => {
  it('liefert höchstens eine Wagenladung und bekommt Geld', () => {
    store.state.storage.mais = 13;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    expect(machine('m3').cargo.mais).toBe(MACHINES.lieferwagen.loadT);
    expect(store.state.storage.mais).toBe(1);
    const money = store.state.money;
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money).toBe(money + 12 * 200);
    expect(machine('m3').cargo).toEqual(emptyStock());
    expect(store.state.mail[0]!.text).toContain('bei Biogasanlage Nord abgeliefert');
  });

  it('ohne Mais keine Fahrt, nur Lieferwagen liefern', () => {
    expect(store.startTransport('m3')).toEqual({ ok: false, reason: 'Nichts im Lager, das laut Verteilung gerade jemand abnimmt' });
    store.state.storage.mais = 5;
    expect(store.startTransport('m1').ok).toBe(false);
  });

  it('Abbruch unterwegs: der Mais kommt zurück ins Lager', () => {
    store.state.storage.mais = 1.5; // zu wenig, damit die Automatik gleich wieder losfährt
    store.startTransport('m3');
    sim.update(0.5);
    expect(store.cancelJob('m3').ok).toBe(true);
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.storage.mais).toBeCloseTo(1.5, 6);
    expect(store.state.totalRevenue).toBe(0);
  });

  /** Läuft, bis alles verfahren ist, und liefert die Ziele der Fahrten in der Reihenfolge. */
  const deliveryTargets = (): string[] => {
    runDailyTick(store, store.state.day);
    const targets: string[] = [];
    let last: string | null = null;
    for (let i = 0; i < 400000 && (stockTotal(store.state.storage) > 0 || machine('m3').status !== 'bereit'); i++) {
      sim.update(0.1);
      const t = machine('m3').job?.target ?? null;
      if (t && t !== last) targets.push(t);
      last = t;
    }
    return targets;
  };

  it('die unverkauften Anlagen werden abwechselnd beliefert', () => {
    store.state.storage.mais = 40; // Fuhren zu 12, 12, 12 und 4 t
    expect(deliveryTargets()).toEqual(['nord', 'sued', 'nord', 'sued']);
    expect(store.state.mail.some((m) => m.text.includes('bei Biogasanlage Süd abgeliefert'))).toBe(true);
  });

  it('Gerste geht zur Brauerei und Weizen zu den Bäckereien, bezahlt wird erst dort', () => {
    store.state.storage.gerste = 5;
    store.state.storage.weizen = 30; // Fuhren zu 12, 12 und 6 t; die größere Menge zuerst
    const money = store.state.money;
    const targets = deliveryTargets();
    expect(targets).toEqual(['back1', 'back2', 'back1', 'brau']);
    expect(store.state.money - money).toBeCloseTo(30 * GOODS.weizen.pricePerT + 5 * GOODS.gerste.pricePerT, 6);
    expect(store.state.mail.some((m) => m.text.includes('5,0 t Gerste bei Brauerei Test abgeliefert'))).toBe(true);
  });

  it('bei 0 % bleibt die Ware im Lager', () => {
    expect(store.setVerteilung('gerste', {})).toEqual({ ok: true });
    store.state.storage.gerste = 20;
    expect(store.startTransport('m3').ok).toBe(false);
    runDailyTick(store, store.state.day);
    expect(machine('m3').status).toBe('bereit');
    expect(store.state.storage.gerste).toBe(20);
  });

  it('Auto-Lieferung fährt von selbst, sobald genug Mais im Lager liegt', () => {
    expect(machine('m3').status).toBe('bereit');
    store.state.storage.mais = 30;
    runDailyTick(store, store.state.day);
    expect(machine('m3').status).toBe('anfahrt');
    runUntil(() => store.state.storage.mais === 0 && machine('m3').status === 'bereit', 200000);
    expect(store.state.totalRevenue).toBe(30 * 200);
  });
});

describe('eigene Brauerei', () => {
  const price = BETRIEB_PRICE.brauerei;
  const rich = () => { store.state.money = price + 1000; };
  const own = () => { rich(); expect(store.buyBetrieb('brau')).toEqual({ ok: true }); };
  /** Der Lieferwagen, der beim Kauf mitkommt. */
  const truck = () => store.state.machines.find((m) => m.betrieb === 'brau')!;
  const beer = () => store.state.betriebe['brau']!.stock.bier ?? 0;

  it('kostet Geld, bringt einen Lieferwagen mit und lässt sich nur einmal kaufen', () => {
    expect(store.buyBetrieb('brau')).toEqual({ ok: false, reason: 'Nicht genug Geld' });
    own();
    expect(store.state.betriebe['brau']).toEqual({ stock: {}, open: true });
    expect(store.state.money).toBe(1000);
    expect(store.state.machines.filter((m) => m.type === 'lieferwagen')).toHaveLength(2); // einer war schon da
    expect(ledgerTotals(store.state).betriebe).toBe(-price);
    expect(store.buyBetrieb('brau')).toEqual({ ok: false, reason: 'Der Betrieb gehört dir schon' });
  });

  it('macht aus gelieferter Gerste Bier statt Geld', () => {
    own();
    store.setVerteilung('bier', {}); // sonst holt es der Lieferwagen gleich ab
    const money = store.state.money;
    store.state.storage.gerste = 6;
    store.state.machines = store.state.machines.filter((m) => m.id === 'm3');
    runDailyTick(store, store.state.day); // die Automatik schickt den Lieferwagen los
    expect(machine('m3').job?.target).toBe('brau');
    runUntil(() => machine('m3').status === 'bereit' && store.state.storage.gerste === 0, 400000);
    expect(store.state.money).toBe(money);
    expect(beer()).toBeCloseTo(6 * VERARBEITUNG.brauerei.products.bier!, 6);
    expect(store.state.mail.some((m) => m.text.includes('6,0 t Gerste an deinen Betrieb Brauerei Test geliefert'))).toBe(true);
  });

  it('der Lieferwagen holt das Bier in der Brauerei ab und bringt es abwechselnd zu den Gaststätten', () => {
    own();
    store.state.machines = store.state.machines.filter((m) => m.betrieb === 'brau');
    const money = store.state.money;
    store.state.betriebe['brau']!.stock.bier = 24; // zwei Fuhren zu 12 t
    runDailyTick(store, store.state.day); // die Automatik schickt den Lieferwagen los
    expect(truck().job).toMatchObject({ pickup: 'brau', target: 'gast1', good: 'bier' }); // erst zur Brauerei, noch ohne Ladung
    expect(truck().cargo.bier).toBe(0);
    let loadedOnTheWay = false;
    for (let i = 0; i < 400000 && (beer() > 0 || truck().status !== 'bereit'); i++) {
      sim.update(0.1);
      if (truck().job && !truck().job!.pickup && truck().cargo.bier === 12) loadedOnTheWay = true;
    }
    expect(loadedOnTheWay).toBe(true); // danach beladen weiter zur Gaststätte
    expect(store.state.money - money).toBeCloseTo(24 * GOODS.bier.pricePerT, 6);
    expect(ledgerTotals(store.state).bier).toBeCloseTo(24 * GOODS.bier.pricePerT, 6);
    expect(store.state.gemeindeZuletzt.bier).toBe('gast2'); // erste Fuhre gast1, zweite gast2
    expect(store.state.mail.some((m) => m.text.includes('12,0 t Bier bei Gaststätte Eins abgeliefert'))).toBe(true);
  });

  it('Abbruch vor dem Abholen lässt das Bier in der Brauerei', () => {
    own();
    store.state.betriebe['brau']!.stock.bier = 10;
    expect(store.startTransport(truck().id)).toEqual({ ok: true });
    expect(beer()).toBe(0); // reserviert
    sim.update(0.5);
    expect(store.cancelJob(truck().id).ok).toBe(true);
    expect(beer()).toBe(10); // gleich zurückgebucht, die Ladung war noch nicht aufgenommen
    expect(truck().cargo.bier).toBe(0);
  });
});

describe('Holz', () => {
  const harvester = () => store.state.machines.find((m) => m.type === 'harvester')!;
  /** Wald w1 (1 ha) gepachtet, Harvester gekauft. */
  const forest = () => {
    store.state.money = 1e6;
    expect(store.leaseField('w1')).toEqual({ ok: true });
    expect(store.buyMachine('harvester')).toEqual({ ok: true });
  };
  const assign = () => expect(store.assignMachine('w1', 'abholzen', harvester().id)).toEqual({ ok: true });

  it('der Harvester bringt das Holz direkt zum Holzbetrieb, bezahlt wird bei der Ankunft', () => {
    forest();
    assign();
    runUntil(() => harvester().job?.action === 'transport', 400000);
    expect(harvester().job).toMatchObject({ target: 'holz1', good: 'holz' });
    expect(harvester().cargo.holz).toBe(20);
    expect(ledgerTotals(store.state).holz).toBe(0);
    const money = store.state.money;
    runUntil(() => harvester().job?.action !== 'transport' || harvester().status === 'rueckfahrt');
    expect(store.state.money - money).toBeCloseTo(1500, 6);
    expect(ledgerTotals(store.state).holz).toBeCloseTo(1500, 6);
    expect(store.state.storage.holz).toBe(0);
  });

  it.each(['holz1', 'holz2'])('im eigenen Holzbetrieb %s wird gleich verkauft', (id) => {
    forest();
    expect(store.buyBetrieb(id)).toEqual({ ok: true });
    expect(store.setVerteilung('holz', { [id]: 100 })).toEqual({ ok: true });
    assign();
    runUntil(() => ledgerTotals(store.state).holzprodukte > 0, 400000);
    expect(ledgerTotals(store.state).holzprodukte).toBeCloseTo(2250, 6);
    expect(ledgerTotals(store.state).holz).toBe(0);
    expect(store.state.storage.holz).toBe(0);
  });

  it('ohne Abnehmer laut Verteilung fährt der Harvester nicht los und meldet sich nur einmal', () => {
    forest();
    store.state.verteilung.holz = {};
    assign();
    expect(store.assignJob(harvester().id, 'w1', null)).toEqual({ ok: false, reason: 'Laut deiner Verteilung nimmt gerade kein Holzbetrieb das Holz an' });
    for (let i = 0; i < 29; i++) runDailyTick(store, ++store.state.day);
    expect(harvester().status).toBe('bereit');
    expect(store.state.mail.filter((m) => m.text.includes('Der Harvester wartet'))).toHaveLength(1);
  });
});
