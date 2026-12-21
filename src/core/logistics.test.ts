import { beforeEach, describe, expect, it } from 'vitest';
import { BRAUEREI, FERT_MAX_PER_DELIVERY, GOODS, MACHINES } from '../config/balance';
import { ledgerTotals } from './ledger';
import { runDailyTick } from './daily';
import { createNewGame } from './newGame';
import { emptyStock, stockTotal } from './stock';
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
    expect(store.state.storage).toEqual(emptyStock());
  });
});

describe('Mais ins Lager', () => {
  it('Mais-Ernte bringt kein Geld, sondern Tonnen im Lager', () => {
    store.state.machines = store.state.machines.filter((m) => m.id !== 'm3'); // sonst führe der Traktor mit Anhänger den Mais gleich weg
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

  it('Raps wird weiter direkt bezahlt', () => {
    fieldA1().crop = 'raps';
    fieldA1().sownAt = store.state.day - 330;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(store.state.storage).toEqual(emptyStock());
    expect(store.state.totalRevenue).toBe(1710);
  });
});

describe('Biogasanlage', () => {
  it('liefert höchstens eine Anhängerladung, bekommt Geld und bringt begrenzt Dünger mit', () => {
    store.state.storage.mais = 13;
    expect(store.startTransport('m3')).toEqual({ ok: true });
    expect(machine('m3').cargo.mais).toBe(MACHINES.traktor_anhaenger.loadT);
    expect(store.state.storage.mais).toBe(1);
    const money = store.state.money;
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.money).toBe(money + 12 * 200);
    expect(store.state.storage.duenger).toBe(FERT_MAX_PER_DELIVERY); // 12 t × 0,5 = 6 t, begrenzt auf 5 t
    expect(machine('m3').cargo).toEqual(emptyStock());
    expect(store.state.mail[0]!.text).toContain('je Anlieferung begrenzt');
    expect(store.state.mail[0]!.text).toContain('bei Biogasanlage Nord abgeliefert');
  });

  it('kleine Menge: Dünger anteilig', () => {
    store.state.storage.mais = 4;
    store.startTransport('m3');
    runUntil(() => machine('m3').status === 'bereit');
    expect(store.state.storage.duenger).toBeCloseTo(2, 6);
    expect(store.state.storage.mais).toBe(0);
  });

  it('ohne Mais keine Fahrt, nur Anhänger-Traktoren liefern', () => {
    expect(store.startTransport('m3')).toEqual({ ok: false, reason: 'Nichts im Lager, das ein ausgewählter Abnehmer abnimmt' });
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
    expect(store.state.storage.duenger).toBe(0);
    expect(store.state.totalRevenue).toBe(0);
  });

  /** Läuft, bis alles verfahren ist, und liefert die Ziele der Fahrten in der Reihenfolge. */
  const deliveryTargets = (): string[] => {
    runDailyTick(store, store.state.day);
    const targets: string[] = [];
    let last: string | null = null;
    for (let i = 0; i < 400000 && (stockTotal(store.state.storage) - store.state.storage.duenger > 0 || machine('m3').status !== 'bereit'); i++) {
      sim.update(0.1);
      const t = machine('m3').job?.target ?? null;
      if (t && t !== last) targets.push(t);
      last = t;
    }
    return targets;
  };

  it('mehrere ausgewählte Anlagen werden abwechselnd beliefert', () => {
    expect(store.setDeliverTargets('m3', ['nord', 'sued'])).toEqual({ ok: true });
    store.state.storage.mais = 40; // Fuhren zu 12, 12, 12 und 4 t
    expect(deliveryTargets()).toEqual(['nord', 'sued', 'nord', 'sued']);
    expect(store.state.mail.some((m) => m.text.includes('bei Biogasanlage Süd abgeliefert'))).toBe(true);
  });

  it('nur eine ausgewählte Anlage wird immer beliefert, mindestens eine muss bleiben', () => {
    expect(store.setDeliverTargets('m3', ['sued'])).toEqual({ ok: true });
    store.state.storage.mais = 30;
    expect(deliveryTargets()).toEqual(['sued', 'sued', 'sued']);
    expect(store.setDeliverTargets('m3', []).ok).toBe(false);
    expect(store.setDeliverTargets('m3', ['gibt-es-nicht']).ok).toBe(false);
    expect(machine('m3').deliverTo).toEqual(['sued']);
    expect(store.setDeliverTargets('m1', ['nord']).ok).toBe(false); // Sämaschine liefert nicht
  });

  it('Gerste geht zur Brauerei und Weizen zu den Bäckereien, bezahlt wird erst dort', () => {
    store.state.storage.gerste = 5;
    store.state.storage.weizen = 30; // Fuhren zu 12, 12 und 6 t; die größere Menge zuerst
    store.state.energie.accounts = { back1: 1e5, back2: 1e5, brau: 1e5 }; // Strom für die Verarbeitung ist da, hier geht es nur um die Erlöse
    const money = store.state.money;
    const targets = deliveryTargets();
    expect(targets).toEqual(['back1', 'back2', 'back1', 'brau']);
    expect(store.state.money - money).toBeCloseTo(30 * GOODS.weizen.pricePerT + 5 * GOODS.gerste.pricePerT, 6);
    expect(store.state.storage.duenger).toBe(0); // Dünger gibt es nur von der Biogasanlage
    expect(store.state.mail.some((m) => m.text.includes('5,0 t Gerste bei Brauerei Test abgeliefert'))).toBe(true);
  });

  it('ohne ausgewählten Abnehmer bleibt die Ware im Lager', () => {
    expect(store.setDeliverTargets('m3', ['nord', 'sued'])).toEqual({ ok: true });
    store.state.storage.gerste = 20;
    expect(store.startTransport('m3').ok).toBe(false);
    runDailyTick(store, store.state.day);
    expect(machine('m3').status).toBe('bereit');
    expect(store.state.storage.gerste).toBe(20);
  });

  it('Abbruch zählt nicht als Lieferung', () => {
    store.state.storage.mais = 1.5;
    store.startTransport('m3');
    store.cancelJob('m3');
    runUntil(() => machine('m3').status === 'bereit');
    expect(machine('m3').lastDelivery).toEqual({});
    store.startTransport('m3');
    expect(machine('m3').job!.target).toBe('nord');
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

describe('Dünger', () => {
  const growing = () => {
    fieldA1().crop = 'raps';
    fieldA1().sownAt = store.state.day - 60;
  };

  it('braucht Dünger im Lager und einen wachsenden Anbau', () => {
    growing();
    expect(store.assignJob('m3', 'a1', null, 'duengen')).toEqual({ ok: false, reason: 'Zu wenig Dünger (0,00 von 1,00 t)' });
    store.state.storage.duenger = 3;
    expect(store.assignJob('m1', 'a1', null, 'duengen').ok).toBe(false); // Sämaschine kann das nicht
    fieldA1().sownAt = store.state.day - 330; // reif: zu spät zum Düngen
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
    fieldA1().sownAt = store.state.day - 330;
    store.assignJob('m2', 'a1', null);
    runUntil(() => machine('m2').status === 'bereit');
    expect(Math.abs(store.state.totalRevenue - 3.8 * 450 * 1.25)).toBeLessThanOrEqual(0.5);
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
    for (const m of state.machines) { delete m.cargo; delete m.deliverTo; delete m.lastDelivery; delete m.usage; }
    for (const f of Object.values<any>(state.fields)) delete f.fertilized;
    (globalThis as any).localStorage = { getItem: () => JSON.stringify(state), setItem() {}, removeItem() {} };
    const loaded = load(map)!;
    expect(loaded.storage).toEqual(emptyStock());
    expect(loaded.machines.some((m) => m.type === 'traktor_anhaenger')).toBe(true);
    expect(loaded.machines.every((m) => m.cargo && Object.keys(m.lastDelivery).length === 0)).toBe(true);
    expect(loaded.machines.every((m) => m.deliverTo.join() === 'nord,sued,brau,back1,back2,gast1,gast2')).toBe(true);
    expect(loaded.machines.every((m) => m.usage.days.length === 0)).toBe(true);
    expect(loaded.fields['a1']!.fertilized).toBe(false);
    expect(loaded.mail[0]!.text).toContain('Traktor mit Anhänger');
    void SAVE_KEY;
  });
});

describe('eigene Brauerei', () => {
  const rich = () => { store.state.money = BRAUEREI.price + 1000; };
  const truck = () => store.state.machines.find((m) => m.type === 'kuehllaster')!;

  it('kostet Geld, bringt einen Kühllaster mit und lässt sich nur einmal kaufen', () => {
    expect(store.buyBrauerei()).toEqual({ ok: false, reason: 'Nicht genug Geld' });
    expect(store.buyMachine('kuehllaster').ok).toBe(false); // ohne Brauerei kein Kühllaster
    rich();
    expect(store.buyBrauerei()).toEqual({ ok: true });
    expect(store.state.brauerei.owned).toBe(true);
    expect(store.state.money).toBe(1000);
    expect(truck()).toBeDefined();
    expect(ledgerTotals(store.state).brauerei).toBe(-BRAUEREI.price);
    expect(store.buyBrauerei().ok).toBe(false);
  });

  it('macht aus gelieferter Gerste Bier statt Geld', () => {
    rich();
    store.buyBrauerei();
    const money = store.state.money;
    store.state.energie.accounts = { back1: 1e5, back2: 1e5, brau: 1e5 };
    store.state.storage.gerste = 6;
    runDailyTick(store, store.state.day); // die Automatik schickt den Traktor mit Anhänger los
    expect(machine('m3').job?.target).toBe('brau');
    runUntil(() => machine('m3').status === 'bereit' && store.state.storage.gerste === 0, 400000);
    expect(store.state.money).toBe(money);
    expect(store.state.storage.bier).toBeCloseTo(6 * BRAUEREI.bierPerTGerste, 6);
    expect(store.state.mail.some((m) => m.text.includes('6,0 t Gerste an die eigene Brauerei Test geliefert'))).toBe(true);
  });

  it('der Kühllaster holt das Bier in der Brauerei ab und bringt es abwechselnd zu den Gaststätten', () => {
    rich();
    store.buyBrauerei();
    const money = store.state.money;
    store.state.storage.bier = 20; // zwei Fuhren zu 10 t
    runDailyTick(store, store.state.day); // die Automatik schickt den Kühllaster los
    expect(truck().job).toMatchObject({ pickup: 'brau', target: 'gast1' }); // erst zur Brauerei, noch ohne Ladung
    expect(truck().cargo.bier).toBe(0);
    let loadedOnTheWay = false;
    for (let i = 0; i < 400000 && (store.state.storage.bier > 0 || truck().status !== 'bereit'); i++) {
      sim.update(0.1);
      if (truck().job && !truck().job!.pickup && truck().cargo.bier === 10) loadedOnTheWay = true;
    }
    expect(loadedOnTheWay).toBe(true); // danach beladen weiter zur Gaststätte
    expect(store.state.money - money).toBeCloseTo(20 * GOODS.bier.pricePerT, 6);
    expect(ledgerTotals(store.state).bier).toBeCloseTo(20 * GOODS.bier.pricePerT, 6);
    expect(truck().lastDelivery.gaststaette).toBe('gast2'); // erste Fuhre gast1, zweite gast2
    expect(store.state.mail.some((m) => m.text.includes('10,0 t Bier bei Gaststätte Eins abgeliefert'))).toBe(true);
  });

  it('Abbruch vor dem Abholen lässt das Bier in der Brauerei', () => {
    rich();
    store.buyBrauerei();
    store.state.storage.bier = 10;
    expect(store.startTransport(truck().id)).toEqual({ ok: true });
    expect(store.state.storage.bier).toBe(0); // reserviert
    sim.update(0.5);
    expect(store.cancelJob(truck().id).ok).toBe(true);
    expect(store.state.storage.bier).toBe(10); // gleich zurückgebucht, die Ladung war noch nicht aufgenommen
    expect(truck().cargo.bier).toBe(0);
  });

  it('der Traktor mit Anhänger fährt kein Bier', () => {
    rich();
    store.buyBrauerei();
    store.state.storage.bier = 30;
    expect(store.startTransport('m3').ok).toBe(false);
  });
});
