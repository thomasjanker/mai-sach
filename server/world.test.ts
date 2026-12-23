import { describe, expect, it } from 'vitest';
import { BETRIEB_PRICE, CHAT, MP, START_DAY, START_MONEY } from '../src/config/balance';
import { ledgerTotals } from '../src/core/ledger';
import { endLease } from '../src/core/daily';
import { fieldStage } from '../src/core/fields';
import { blockierteWaren, nextTarget } from '../src/core/verteilung';
import type { MapData } from '../src/core/mapTypes';
import { emptyStock } from '../src/core/stock';
import { makeTestMap } from '../src/core/testMap';
import { World } from './world';

function mapWithHoefe(): MapData {
  const m = makeTestMap();
  const base = m.hoefe[0]!;
  m.hoefe = [
    base,
    { ...base, id: 'zweidorf', place: 'Zweidorf', startFieldIds: ['a2', 'a2'] },
    { ...base, id: 'dreidorf', place: 'Dreidorf', startFieldIds: ['w1', 'w1'] },
  ];
  return m;
}
const newWorld = (maxPlayers?: number) => new World(mapWithHoefe(), { speed: 4, maxPlayers });
const join = (w: World, name: string, hof: string, now = 0) => {
  const r = w.join(name, hof, now);
  if (!r.ok) throw new Error(r.reason);
  return r.player;
};

/** Alle drücken „Start“: Die Runde läuft. */
const start = (w: World) => {
  for (const p of w.playerList()) w.setReady(p.id, true);
};

describe('Beitritt', () => {
  it('Hof frei: klappt; vergeben: abgelehnt', () => {
    const w = newWorld();
    expect(w.join('Anna', 'testdorf', 0).ok).toBe(true);
    expect(w.join('Bernd', 'testdorf', 0)).toEqual({ ok: false, reason: 'Dieser Hof ist schon vergeben' });
  });
  it('Name ohne Beachtung der Schreibweise eindeutig', () => {
    const w = newWorld();
    join(w, 'Anna', 'testdorf');
    expect(w.join('anna', 'zweidorf', 0)).toEqual({ ok: false, reason: 'Den Namen „anna“ hat schon ein Mitspieler' });
  });
  it('leerer Name', () => {
    const w = newWorld();
    expect(w.join('   ', 'testdorf', 0)).toEqual({ ok: false, reason: 'Bitte einen Namen mit 1 bis 20 Zeichen eingeben' });
    expect(w.join('x'.repeat(21), 'testdorf', 0).ok).toBe(false);
  });
  it('Spielerzahl begrenzt', () => {
    const w = newWorld(2);
    join(w, 'A', 'testdorf');
    join(w, 'B', 'zweidorf');
    expect(w.join('C', 'dreidorf', 0)).toEqual({ ok: false, reason: 'Das Spiel ist voll (2 Spieler)' });
    expect(w.lobby(null).full).toBe(true);
  });
  it('Standard sind 10 Spieler', () => {
    expect(newWorld().maxPlayers).toBe(MP.maxPlayers);
  });
  it('Startguthaben: 30.000 €, oder was die Umgebung vorgibt, auch nach einem Neustart des Servers', () => {
    expect(join(newWorld(), 'Anna', 'testdorf').state.money).toBe(START_MONEY);
    const w = World.load(mapWithHoefe(), null, { startMoney: 100_000_000, now: 0 });
    expect(join(w, 'Anna', 'testdorf').state.money).toBe(100_000_000);
    const w2 = World.load(mapWithHoefe(), JSON.parse(JSON.stringify(w.serialize())), { startMoney: 100_000_000, now: 0 });
    expect(join(w2, 'Bernd', 'zweidorf').state.money).toBe(100_000_000);
  });
});

describe('Besitz', () => {
  it('ein gepachtetes Feld kann kein Mitspieler pachten', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    start(w);
    a.state.money = 1e6;
    expect(w.act(a.id, 1, 'leaseField', ['w1'])).toEqual({ ok: true });
    expect(w.act(b.id, 1, 'leaseField', ['w1'])).toEqual({ ok: false, reason: 'Gepachtet von Anna' });
  });
  it('Brauerei und Kraftwerk gehören nur einem', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    start(w);
    a.state.money = BETRIEB_PRICE.brauerei + 1e6;
    b.state.money = BETRIEB_PRICE.brauerei + 1e6;
    expect(w.act(a.id, 1, 'buyBetrieb', ['brau'])).toEqual({ ok: true });
    expect(w.act(b.id, 1, 'buyBetrieb', ['brau'])).toEqual({ ok: false, reason: 'Brauerei Test gehört Anna' });
    expect(w.act(a.id, 2, 'buyKraftwerk', ['wind1'])).toEqual({ ok: true });
    expect(w.act(b.id, 2, 'buyKraftwerk', ['wind1'])).toEqual({ ok: false, reason: 'Das Kraftwerk gehört Anna' });
  });
  it('wer ausscheidet, gibt seine Felder frei', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    start(w);
    a.state.money = 1e6;
    w.act(a.id, 1, 'leaseField', ['w1']);
    w.remove(a.id);
    expect(w.act(b.id, 1, 'leaseField', ['w1'])).toEqual({ ok: true });
    expect(w.lobby(null).players.map((p) => p.hofId)).toEqual(['zweidorf']);
  });
  it('wer den Warteraum verlässt, gibt seinen Hof frei', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    join(w, 'Bernd', 'zweidorf');
    w.remove(a.id);
    expect(w.join('Carl', 'testdorf', 0).ok).toBe(true);
  });
  it('Startfelder eines Mitspielers werden nicht doppelt vergeben, Kraftwerke hat am Start niemand', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    expect(a.state.energie.plants).toEqual([]);
    expect(b.state.energie.plants).toEqual([]);
    expect(b.state.fields).toEqual({}); // a2 gehört schon Anna
    expect(a.state.fields['a2']?.owned).toBe(true);
  });
});

describe('Verbindung', () => {
  it('scheidet nach 30 Minuten Trennung aus, verbundene nie', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    const t0 = 1_000_000;
    w.setConnected(a.id, false, t0);
    expect(w.expire(t0 + 29 * 60000)).toEqual([]);
    expect(w.expire(t0 + 30 * 60000)).toEqual(['Anna']);
    expect(w.byId(b.id)).toBeDefined();
    expect(w.expire(t0 + 1000 * 60000)).toEqual([]);
  });
  it('anyConnected', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.anyConnected()).toBe(true);
    w.setConnected(a.id, false, 0);
    expect(w.anyConnected()).toBe(false);
  });
  it('Lobby kennt Rückkehrer und abgelaufene Marken', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.lobby(a.token).resume).toEqual({ name: 'Anna', hofId: 'testdorf', ready: false, online: true });
    expect(w.lobby('unbekannt').expired).toBe(true);
    expect(w.lobby(null).expired).toBe(false);
  });
});

describe('Uhr', () => {
  it('alle Spieler im Gleichschritt', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    start(w);
    for (let i = 0; i < 100; i++) w.tick(0.1);
    expect(b.state.day).toBe(a.state.day);
    expect(b.state.dayFrac).toBe(a.state.dayFrac);
    expect(a.state.dayFrac).toBeGreaterThan(0);
  });
});

describe('Aktionen und Übertragung', () => {
  it('unbekannte Aktion wird abgelehnt', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.act(a.id, 1, 'setSpeed' as never, [1])).toEqual({ ok: false, reason: 'Unbekannte Aktion' });
    expect(a.state.speed).toBe(4);
  });
  it('kaputte Argumente werden abgelehnt und ändern nichts', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    start(w);
    const vorher = JSON.stringify(a.state);
    const abgelehnt = { ok: false, reason: 'Ungültige Aktion' };
    // Namen, die jedes Objekt von Haus aus kennt, sind keine Maschine, Frucht oder Kennung
    for (const name of ['gibtsnicht', '__proto__', 'constructor', 'toString', null, 1, {}, ['traktor_saat']]) {
      expect(w.act(a.id, 1, 'buyMachine', [name])).toEqual(abgelehnt);
      expect(w.act(a.id, 1, 'buySeed', [name, 5])).toEqual(abgelehnt);
      expect(w.act(a.id, 1, 'setBetriebOpen', [name, true])).toEqual(abgelehnt);
      expect(w.act(a.id, 1, 'leaseField', [name])).toEqual(abgelehnt);
    }
    expect(w.act(a.id, 1, 'buySeed', ['weizen', '5'])).toEqual(abgelehnt);
    expect(w.act(a.id, 1, 'verteilungGesehen', [null])).toEqual(abgelehnt);
    expect(JSON.stringify(a.state)).toBe(vorher);
    expect('open' in {}).toBe(false);
  });
  it('vor dem Start der Runde geht keine Aktion', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.act(a.id, 1, 'buyMachine', ['traktor_maehwerk'])).toEqual({ ok: false, reason: 'Die Runde hat noch nicht begonnen' });
    expect(a.state.machines).toHaveLength(3);
  });
  it('im Namen gehen nur sichtbare, unterscheidbare Zeichen', () => {
    for (const name of ['Tom\u200b', 'T\u043em', 'A\u001b[2J', 'Tom\u3164', '(Gast)']) {
      expect(newWorld().join(name, 'testdorf', 0).ok, JSON.stringify(name)).toBe(false);
    }
    for (const name of ['Jörg-Zoë 2', 'Anna ❤️', 'Bäuerin 👩‍🌾', '🚜🇩🇪', "O'Neil & Co."]) {
      expect(newWorld().join(name, 'testdorf', 0).ok, name).toBe(true);
    }
    const w = newWorld();
    join(w, 'Tom', 'testdorf');
    // sehen nach dem Vereinheitlichen aus wie „Tom“
    for (const name of ['\uff34om\u200d', '\u202eTom']) expect(w.join(name, 'zweidorf', 0).ok).toBe(false);
  });
  it('Warteraum: wer andere 5 Minuten auf „Start“ warten lässt, verliert den Platz', () => {
    const min = 60000;
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf', 0);
    const b = join(w, 'Bernd', 'zweidorf', 0);
    expect(w.clearWaitingRoom(60 * min)).toEqual([]); // niemand wartet
    w.setReady(a.id, true, 60 * min);
    const c = join(w, 'Carl', 'dreidorf', 62 * min);
    expect(w.clearWaitingRoom(65 * min - 1)).toEqual([]);
    expect(w.clearWaitingRoom(65 * min)).toEqual([{ id: b.id, name: 'Bernd' }]);
    expect(w.phase).toBe('warten'); // Carl kam später und hat noch Zeit
    expect(w.clearWaitingRoom(67 * min)).toEqual([{ id: c.id, name: 'Carl' }]);
    expect(w.phase).toBe('laeuft');
    expect(w.clearWaitingRoom(999 * min)).toEqual([]);
  });
  it('Warteraum: ein voller Raum, in dem niemand startet, wird wieder frei', () => {
    const w = newWorld(2);
    join(w, 'Anna', 'testdorf', 0);
    join(w, 'Bernd', 'zweidorf', 600000);
    expect(w.clearWaitingRoom(600000)).toEqual([]);
    expect(w.clearWaitingRoom(900000)).toHaveLength(2);
    expect(w.join('Carl', 'testdorf', 900000).ok).toBe(true);
  });
  it('Beitreten und Verlassen löscht den Chat im Warteraum nicht', () => {
    const w = newWorld();
    w.sayGuest('g-1', 'hallo', 1);
    w.remove(join(w, 'Anna', 'testdorf').id);
    expect(w.chat).toHaveLength(1);
  });
  it('Zustand ohne Wegpunkte, Mitspieler mit Vermögen, Bestätigung der letzten Aktion', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    w.act(b.id, 7, 'markMailRead', []);
    a.state.machines[0]!.path = [1, 2, 0];
    expect(a.state.machines[0]!.path.length).toBeGreaterThan(0);
    const snap = JSON.parse(w.snapshotJson(a.id));
    expect(snap.you.machines.every((m: { path: number[] }) => m.path.length === 0)).toBe(true);
    expect(snap.rivals[0].score.vermoegen).toBeGreaterThan(0);
    expect(snap.rivals[0].name).toBe('Bernd');
    expect(snap.rivals[0].betriebe).toEqual([]);
    expect(JSON.parse(w.snapshotJson(b.id)).ack).toBe(7);
  });
  it('gefahrene Wege eigener und fremder Maschinen, nach dem Versand leer', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    start(w);
    const ma = a.state.machines[0]!, mb = b.state.machines[0]!;
    for (const m of [ma, mb]) {
      m.status = 'rueckfahrt';
      m.path = [m.x + 500, m.y, 0];
    }
    w.tick(0.1);
    const snap = JSON.parse(w.snapshotJson(a.id));
    const punkt = (m: { x: number; y: number }) => [100, Math.round(m.x * 10) / 10, Math.round(m.y * 10) / 10, 0];
    expect(snap.zeit).toBe(100);
    expect(snap.wege[ma.id]).toEqual(punkt(ma));
    expect(snap.wege[`${b.id}/${mb.id}`]).toEqual(punkt(mb));
    w.wegeVersendet();
    expect(JSON.parse(w.snapshotJson(a.id)).wege).toEqual({});
  });
});

describe('Speichern', () => {
  it('Roundtrip erhält Spieler, Geld und Tag; Abwesenheit beginnt neu', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf', 5);
    const b = join(w, 'Bernd', 'zweidorf', 5);
    start(w);
    b.state.money = 1e6;
    w.act(b.id, 1, 'leaseField', ['w1']);
    a.state.money = 12345;
    for (let i = 0; i < 700; i++) w.tick(0.1);
    const data = JSON.parse(JSON.stringify(w.serialize()));
    const w2 = World.load(mapWithHoefe(), data, { speed: 40, now: 999 });
    const a2 = w2.byToken(a.token)!;
    expect(w2.playerList().length).toBe(2);
    expect(a2.name).toBe('Anna');
    expect(a2.state.money).toBe(a.state.money);
    expect(w2.day).toBe(w.day);
    expect(w2.phase).toBe('laeuft');
    expect(a2.ready).toBe(true);
    expect(a2.state.speed).toBe(40);
    expect(a2.lastSeen).toBe(999);
    expect(a2.connected).toBe(false);
    expect(w2.act(a2.id, 1, 'leaseField', ['w1'])).toEqual({ ok: false, reason: 'Gepachtet von Bernd' });
  });
  it('ein Speicherstand der alten Version wird verworfen', () => {
    const w = newWorld();
    join(w, 'Anna', 'testdorf');
    const old = { ...w.serialize(), version: 2 } as never;
    const w2 = World.load(mapWithHoefe(), old, { speed: 4, now: 0 });
    expect(w2.playerList()).toEqual([]);
    expect(w2.phase).toBe('warten');
  });
});

describe('Einladungen', () => {
  const E = 'e'.repeat(43);
  const F = 'f'.repeat(43);
  const neuGeladen = (w: World) => World.load(mapWithHoefe(), JSON.parse(JSON.stringify(w.serialize())), { now: 0 });

  it('eine Einladung ist ein Spieler; ohne Einladung sind mehrere möglich', () => {
    const w = newWorld();
    expect(w.join('Anna', 'testdorf', 0, E).ok).toBe(true);
    expect(w.join('Bernd', 'zweidorf', 0, E)).toEqual({ ok: false, reason: 'Mit deiner Einladung spielt schon jemand mit. Lade die Seite neu, dann spielst du dort weiter.' });
    start(w); // auch in der laufenden Runde ist das der hilfreiche Hinweis
    expect(w.join('Bernd', 'zweidorf', 0, E)).toMatchObject({ reason: expect.stringContaining('Mit deiner Einladung') });
    const offen = newWorld();
    join(offen, 'Anna', 'testdorf');
    expect(offen.join('Bernd', 'zweidorf', 0).ok).toBe(true);
  });

  it('der Spieler wird nach Neustart wiedergefunden, ohne und mit fremder Marke', () => {
    const w = newWorld();
    const r = w.join('Anna', 'testdorf', 0, E);
    if (!r.ok) throw new Error(r.reason);
    const bernd = w.join('Bernd', 'zweidorf', 0, F);
    if (!bernd.ok) throw new Error(bernd.reason);
    const w2 = neuGeladen(w);
    expect(w2.mitEinladung(E, null)?.name).toBe('Anna');
    expect(w2.mitEinladung(E, bernd.player.token)?.name).toBe('Anna');
    expect(w2.mitEinladung('g'.repeat(43), r.player.token)).toBeUndefined();
  });

  it('wer vor den Einladungen mitspielte, wird an der Marke erkannt und übernommen', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const data = JSON.parse(JSON.stringify(w.serialize()));
    delete data.players[0].einladung; // Speicherstand von vorher
    const w2 = World.load(mapWithHoefe(), data, { now: 0 });
    expect(w2.mitEinladung(E, null)).toBeUndefined();
    expect(w2.mitEinladung(E, a.token)?.name).toBe('Anna');
    expect(neuGeladen(w2).mitEinladung(E, null)?.name).toBe('Anna');
    expect(w2.mitEinladung(F, a.token)).toBeUndefined();
  });

  it('Mitspieler bekommen den Code nie zu sehen', () => {
    const w = newWorld();
    w.join('Anna', 'testdorf', 0, E);
    const b = w.join('Bernd', 'zweidorf', 0, F);
    if (!b.ok) throw new Error(b.reason);
    start(w);
    expect(JSON.stringify(w.lobby(b.player.token))).not.toContain(E);
    expect(w.snapshotJson(b.player.id)).not.toContain(E);
  });
});

describe('Warteraum und Rundenende', () => {
  it('Geschwindigkeit: im Warteraum für alle wählbar, bleibt beim Speichern, neue Runde wieder 4×', () => {
    const w = new World(mapWithHoefe(), {});
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    expect(w.setSpeed(b.id, 6)).toBe(true);
    expect([a.state.speed, b.state.speed, w.lobby(null).speed]).toEqual([6, 6, 6]);
    expect(w.setSpeed(a.id, 5)).toBe(false);
    expect(w.setSpeed('p99', 8)).toBe(false);
    start(w);
    expect(w.setSpeed(a.id, 8)).toBe(false);
    const w2 = World.load(mapWithHoefe(), JSON.parse(JSON.stringify(w.serialize())), { now: 0 });
    expect(w2.lobby(null).speed).toBe(6);
    expect(w2.byId(a.id)!.state.speed).toBe(6);
    w2.endAll(a.id);
    expect(w2.lobby(null).speed).toBe(4);
  });
  it('die Zeit steht, bis alle „Start“ gedrückt haben; danach kommt niemand mehr dazu', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    expect(w.lobby(null).phase).toBe('warten');
    w.tick(1);
    expect(a.state.dayFrac).toBe(0);
    expect(w.setReady(a.id, true)).toBe(false);
    expect(w.lobby(null).players.map((p) => p.ready)).toEqual([true, false]);
    expect(w.setReady(b.id, true)).toBe(true);
    expect(w.phase).toBe('laeuft');
    expect(w.join('Carl', 'dreidorf', 0)).toEqual({ ok: false, reason: 'Gerade läuft eine Runde. Neue Spieler können erst mitspielen, wenn sie beendet ist.' });
  });

  it('geht der Letzte, der noch nicht bereit war, beginnt die Runde; gehen alle, wartet die nächste', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    w.setReady(a.id, true);
    w.remove(b.id);
    expect(w.phase).toBe('laeuft');
    w.tick(0.25);
    w.remove(a.id);
    expect(w.phase).toBe('warten');
    expect(w.dayFrac).toBe(0);
  });

  it('„für alle beenden“: Wertung nach Vermögen, dann eine leere Welt im Warteraum', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    expect(w.endAll(a.id)).toBeNull();
    start(w);
    b.state.money += 1e6;
    for (let i = 0; i < 100; i++) w.tick(0.1);
    const r = w.endAll(a.id)!;
    expect(r.by).toBe('Anna');
    expect(r.ranking.map((x) => [x.name, x.hof])).toEqual([['Bernd', 'Zweidorf'], ['Anna', 'Testdorf']]);
    expect(r.ranking[0]!.vermoegen).toBeGreaterThan(r.ranking[1]!.vermoegen);
    expect(w.playerList()).toEqual([]);
    expect(w.phase).toBe('warten');
    expect(w.day).toBe(START_DAY);
  });
});

describe('Geschäfte zwischen Mitspielern', () => {
  const two = () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    start(w);
    a.state.money = 1e6;
    b.state.money = 1e6;
    return { w, a, b };
  };
  const trailer = (p: { state: { machines: { id: string; status: string }[] } }) => p.state.machines.find((m) => m.id === 'm3')!;
  const driveHome = (w: World, p: Parameters<typeof trailer>[0]) => {
    for (let i = 0; i < 4000 && trailer(p).status !== 'bereit'; i++) w.tick(0.1);
    expect(trailer(p).status).toBe('bereit');
  };

  it('Weizen in die Bäckerei der Mitspielerin: sie bezahlt und bekommt das Brot', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyBetrieb', ['back1']);
    w.act(a.id, 2, 'setVerteilung', ['brot', {}]); // das Brot bleibt zum Nachzählen liegen
    const annaBefore = a.state.money;
    const berndBefore = b.state.money;
    b.state.storage.weizen = 6;
    w.act(b.id, 1, 'setVerteilung', ['weizen', { back1: 100 }]);
    expect(w.act(b.id, 2, 'startTransport', ['m3'])).toEqual({ ok: true });
    driveHome(w, b);
    expect(b.state.money - berndBefore).toBeCloseTo(1560, 6);
    expect(ledgerTotals(b.state).weizen).toBeCloseTo(1560, 6);
    expect(ledgerTotals(a.state).wareneinkauf).toBeCloseTo(-1560, 6);
    expect(a.state.money - annaBefore).toBeCloseTo(-1560, 6);
    expect(a.state.betriebe['back1']!.stock.brot).toBeCloseTo(7.8, 6);
    expect(a.state.mail[0]!.text).toMatch(/^Bernd hat 6,0 t Weizen an deinen Betrieb Bäckerei Eins geliefert/);
  });

  /** Anna besitzt das Holzwerk, Bernd holzt Wald Nr. 1 ab und liefert dorthin; liefert Bernds Harvester. */
  const wood = (w: World, a: ReturnType<typeof join>, b: ReturnType<typeof join>) => {
    w.act(a.id, 0, 'buyMachine', ['harvester']); // ohne Holz zu liefern, gibt es kein Holzwerk
    w.act(a.id, 1, 'buyBetrieb', ['holz1']);
    w.act(b.id, 1, 'leaseField', ['w1']);
    w.act(b.id, 2, 'buyMachine', ['harvester']);
    w.act(b.id, 3, 'setVerteilung', ['holz', { holz1: 100 }]);
    const h = () => b.state.machines.find((m) => m.type === 'harvester')!;
    expect(w.act(b.id, 4, 'assignMachine', ['w1', 'abholzen', h().id])).toEqual({ ok: true });
    for (let i = 0; i < 100000 && h().job?.action !== 'transport'; i++) w.tick(0.1);
    expect(h().job).toMatchObject({ target: 'holz1', good: 'holz' });
    return h;
  };

  it('Tankstelle der Mitspielerin: Bernd zahlt den Spritpreis, sie verdient die Spanne', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyTankstelle', ['station1']);
    expect(w.act(b.id, 1, 'buyTankstelle', ['station1'])).toEqual({ ok: false, reason: 'Die Tankstelle gehört Anna' });
    const t = trailer(b) as unknown as { fuel: number; status: string };
    t.fuel = 0;
    b.state.storage.mais = 5;
    w.act(b.id, 2, 'startTransport', ['m3']);
    driveHome(w, b);
    expect(-ledgerTotals(b.state).kraftstoff).toBeCloseTo(120 * 1.8, 6);
    expect(ledgerTotals(a.state).tankstelle).toBeGreaterThanOrEqual(120 * 0.6 - 1e-6);
  });

  it('Holz ins Holzwerk der Mitspielerin: sie bezahlt und verkauft das Brennholz gleich', () => {
    const { w, a, b } = two();
    const h = wood(w, a, b);
    const annaBefore = a.state.money;
    for (let i = 0; i < 4000 && h().status !== 'bereit'; i++) w.tick(0.1);
    expect(ledgerTotals(b.state).holz).toBeCloseTo(1500, 6);
    expect(ledgerTotals(a.state).wareneinkauf).toBeCloseTo(-1500, 6);
    expect(ledgerTotals(a.state).holzprodukte).toBeCloseTo(2250, 6);
    expect(a.state.money - annaBefore).toBeCloseTo(750, 6);
  });

  it('Annahme während der Fahrt abgeschaltet: das Holz kommt in Bernds Lager', () => {
    const { w, a, b } = two();
    const h = wood(w, a, b);
    w.act(a.id, 2, 'setBetriebOpen', ['holz1', false]);
    for (let i = 0; i < 4000 && h().status !== 'bereit'; i++) w.tick(0.1);
    expect(b.state.storage.holz).toBe(20);
    expect(ledgerTotals(b.state).holz).toBe(0);
  });

  it('ein gefällter Wald bleibt auch für die Mitspieler gefällt', () => {
    const { w, a, b } = two();
    wood(w, a, b);
    const { clearedAt } = b.state.fields['w1']!;
    expect(clearedAt).not.toBeNull();
    expect(a.state.fields['w1']).toMatchObject({ owned: false, clearedAt });

    endLease(b.store, 'w1', 'Pacht beendet');
    expect(w.act(a.id, 2, 'leaseField', ['w1'])).toEqual({ ok: true });
    const def = a.store.map.fields.find((f) => f.id === 'w1')!;
    expect(fieldStage(def, a.state.fields['w1'], a.state.day)).toBe('kahl');
    const harvester = a.state.machines.find((m) => m.type === 'harvester')!;
    expect(a.store.assignJob(harvester.id, 'w1', null)).toEqual({ ok: false, reason: 'Wald noch nicht schlagreif' });
  });

  it('ein Kauf wird allen Mitspielern zur Verteilung vorgelegt, ohne sie zu ändern', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyBetrieb', ['brau']);
    expect(a.state.verteilungOffen).toEqual(['brau']);
    expect(b.state.verteilungOffen).toEqual(['brau']);
    expect(b.state.verteilung).toEqual({});
    expect(a.state.verteilung).toEqual({ gerste: { brau: 100 } });
    // Ohne Brauerei in Gemeindehand bleibt die Gerste liegen, bis Bernd sie zuteilt
    expect(nextTarget(b.store, 'gerste', 6)).toBeNull();
    w.act(b.id, 1, 'verteilungGesehen', [['brau']]);
    w.act(b.id, 2, 'setVerteilung', ['gerste', { brau: 100 }]);
    expect(b.state.verteilungOffen).toEqual([]);
    expect(nextTarget(b.store, 'gerste', 6)!.b.id).toBe('brau');
    expect(a.state.verteilungOffen).toEqual(['brau']);
  });

  it('wer die Ladung nicht bezahlen kann, wird nicht beliefert', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyBetrieb', ['back1']);
    b.state.storage.weizen = 6; // kostet 1.560 €
    w.act(b.id, 1, 'setVerteilung', ['weizen', { back1: 50, gemeinde: 50 }]);
    const next = () => nextTarget(b.store, 'weizen', 6)!.b.id;
    a.state.money = 1559;
    expect(next()).toBe('back2');
    a.state.money = 1560;
    expect(next()).toBe('back1');
  });

  it('reicht das Geld bei der Ankunft nicht mehr, kommt die Ladung zurück; genau passend wird bezahlt', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyBetrieb', ['back1']);
    w.act(b.id, 1, 'setVerteilung', ['weizen', { back1: 100 }]);
    b.state.storage.weizen = 1.5; // 390 €; zu wenig für die Automatik
    expect(w.act(b.id, 2, 'startTransport', ['m3'])).toEqual({ ok: true });
    a.state.money = 100;
    driveHome(w, b);
    expect(a.state.money).toBe(100);
    expect(b.state.storage.weizen).toBeCloseTo(1.5, 6);
    expect(b.state.mail[0]!.text).toContain('Bäckerei Eins kann die Lieferung nicht bezahlen');
    a.state.money = 390;
    expect(w.act(b.id, 3, 'startTransport', ['m3'])).toEqual({ ok: true });
    driveHome(w, b);
    expect(a.state.money).toBeCloseTo(0, 6);
    expect(b.state.storage.weizen).toBe(0);
  });

  it('abgeschaltete Annahme: der Betrieb wird übersprungen', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyBetrieb', ['back1']);
    w.act(a.id, 2, 'setBetriebOpen', ['back1', false]);
    w.act(b.id, 1, 'setVerteilung', ['weizen', { back1: 50, gemeinde: 50 }]);
    expect(nextTarget(b.store, 'weizen', 6)!.b.id).toBe('back2');
  });

  it('während der Fahrt abgeschaltet: die Ladung kommt zurück, niemand zahlt', () => {
    const { w, a, b } = two();
    w.act(a.id, 1, 'buyBetrieb', ['back1']);
    const annaBefore = a.state.money;
    const berndBefore = b.state.money;
    b.state.storage.weizen = 1.5; // zu wenig für die Automatik
    w.act(b.id, 1, 'setVerteilung', ['weizen', { back1: 100 }]);
    w.act(b.id, 2, 'startTransport', ['m3']);
    w.act(a.id, 2, 'setBetriebOpen', ['back1', false]);
    driveHome(w, b);
    expect(b.state.storage.weizen).toBeCloseTo(1.5, 6);
    expect(b.state.money).toBe(berndBefore);
    expect(a.state.money).toBe(annaBefore);
    expect(b.state.mail[0]!.text).toContain('Die Ladung kommt zurück');
  });

  it('Mais in die Biogasanlage der Mitspielerin: sie bezahlt die Ware und bekommt das Gasgeld', () => {
    const { w, a, b } = two();
    w.act(a.id, 0, 'buyMachine', ['haecksler']);
    w.act(a.id, 1, 'buyBetrieb', ['nord']);
    const annaBefore = a.state.money;
    b.state.storage.mais = 10;
    w.act(b.id, 1, 'setVerteilung', ['mais', { nord: 100 }]);
    w.act(b.id, 2, 'startTransport', ['m3']);
    driveHome(w, b);
    expect(a.state.money - annaBefore).toBeCloseTo(10 * 1000 * 0.3 - 10 * 200, 6);
    expect(ledgerTotals(a.state).biogas).toBeCloseTo(3000, 6);
    expect(a.state.mail[0]!.text).toContain('Biogas ins Gasnetz eingespeist');
  });

  /** Anna gehört die einzige Brauerei, bei Bernd liegt Gerste. */
  const gerste = (tonnes: number) => {
    const s = two();
    s.w.act(s.a.id, 1, 'buyBetrieb', ['brau']);
    s.b.state.storage.gerste = tonnes;
    return s;
  };

  it('Sackgasse: kein Ziel nimmt die Gerste an, mit Grund und möglichen Abnehmern', () => {
    const { w, a, b } = gerste(50);
    const brau = w.map.abnehmer.find((x) => x.id === 'brau')!;
    expect(blockierteWaren(b.store)).toEqual([{ good: 'gerste', tonnes: 50, gruende: ['Keine Brauereien mehr in Gemeindehand'], annehmer: [brau] }]);
    w.act(b.id, 1, 'setVerteilung', ['gerste', { brau: 100 }]);
    expect(blockierteWaren(b.store)).toEqual([]);
    w.act(a.id, 2, 'setBetriebOpen', ['brau', false]);
    expect(blockierteWaren(b.store)).toEqual([
      { good: 'gerste', tonnes: 50, gruende: ['Brauerei Test (Anna): nimmt keine Lieferungen von Mitspielern an'], annehmer: [] },
    ]);
    w.act(a.id, 3, 'setBetriebOpen', ['brau', true]);
    a.state.money = 0;
    expect(blockierteWaren(b.store)[0]!.gruende).toEqual(['Brauerei Test (Anna): kann die Lieferung nicht bezahlen']);
  });

  it('keine Sackgasse unter der Mindestladung oder bei 0 %', () => {
    expect(blockierteWaren(gerste(1.9).b.store)).toEqual([]);
    const { w, b } = gerste(50);
    w.act(b.id, 1, 'setVerteilung', ['gerste', {}]);
    expect(blockierteWaren(b.store)).toEqual([]);
  });
});

describe('Chat', () => {
  it('eine Zeile Text mit Absender, gekürzt; Leeres und Unbekannte werden abgelehnt', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.say(a.id, '  Servus\n\n  beinand  ', 1000)).toEqual({ zeit: 1000, from: a.id, name: 'Anna', text: 'Servus beinand' });
    expect(w.say(a.id, 'x'.repeat(CHAT.maxLength + 5), 1000)).toMatchObject({ zeit: 1001, text: 'x'.repeat(CHAT.maxLength) });
    expect(w.say(a.id, ' \n ', 2000)).toBeNull();
    expect(w.say(a.id, 42, 2000)).toBeNull();
    expect(w.say('p99', 'hallo', 2000)).toBeNull();
    expect(w.sayGuest('g-1', ' hallo ', 3000)).toEqual({ zeit: 3000, from: 'g-1', name: '', text: 'hallo', gast: true });
    expect(w.sayGuest('g-1', '   ', 3000)).toBeNull();
    expect(w.chat).toHaveLength(3);
  });

  it('behält die letzten Nachrichten über das Speichern, bis die Runde endet', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    for (let i = 0; i <= CHAT.keep; i++) w.say(a.id, `n${i}`, i);
    const w2 = World.load(mapWithHoefe(), JSON.parse(JSON.stringify(w.serialize())), { now: 0 });
    expect(w2.chat).toHaveLength(CHAT.keep);
    expect([w2.chat[0]!.text, w2.chat.at(-1)!.text]).toEqual(['n1', `n${CHAT.keep}`]);
    start(w2);
    w2.endAll(a.id);
    expect(w2.chat).toEqual([]);
  });
});

describe('Speicherstand mit Gras (Version 7)', () => {
  it('wird auf Heu umgestellt, die laufende Runde geht weiter', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    start(w);
    const data = JSON.parse(JSON.stringify(w.serialize()));
    data.version = 7;
    const s = data.players[0].state;
    const alt = (gras: number) => ({ mais: 0, gras, gerste: 0, weizen: 0, holz: 0, bier: 0, brot: 0 });
    s.storage = { ...alt(4), mais: 1 };
    const typ: Record<string, string> = { m1: 'traktor_saat_klein', m2: 'maehdrescher_klein', m3: 'traktor_anhaenger' };
    for (const m of s.machines) Object.assign(m, { cargo: alt(0), type: typ[m.id] });
    const trailer = s.machines.find((m: { id: string }) => m.id === 'm3');
    Object.assign(trailer, {
      cargo: alt(12), status: 'anfahrt', x: 100, path: [1, 1, 0],
      job: { action: 'transport', fieldId: '', crop: null, reserved: 12, workTotal: 0, workDone: 0, target: 'nord', good: 'gras' },
    });
    s.verteilung = { gras: { nord: 100 }, mais: { nord: 100 } };
    s.guthaben = { gras: { nord: 3 } };
    s.ledger = { 1: { gras: 300 } };
    for (const fs of Object.values(s.fields) as { heu?: number }[]) delete fs.heu;
    delete s.tankstellen;
    delete s.tankwahl;

    const w2 = World.load(mapWithHoefe(), data, { speed: 4, now: 0 });
    const st = w2.byId(a.id)!.state;
    expect(w2.phase).toBe('laeuft');
    expect(st.storage).toEqual({ ...emptyStock(), mais: 1, heu: 16 });
    expect(st.verteilung).toEqual({ mais: { nord: 100 } });
    expect(st.guthaben).toEqual({});
    expect(st.ledger).toEqual({ 1: { heu: 300 } });
    const t = st.machines.find((m) => m.id === 'm3')!;
    expect(t).toMatchObject({ status: 'bereit', job: null, path: [], cargo: { heu: 0 } });
    expect(Math.hypot(t.x, t.y)).toBeLessThan(100);
    expect(Object.values(st.fields).every((fs) => fs.heu === 0)).toBe(true);
    expect([st.tankstellen, st.tankwahl]).toEqual([[], null]);
    expect(w2.serialize().version).toBe(11);
  });
});

describe('Speicherstand mit zwei Fahrzeuggrößen (Version 8)', () => {
  it('große Maschinen und Laster werden ersetzt, die Preisdifferenz gibt es zurück', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    start(w);
    const data = JSON.parse(JSON.stringify(w.serialize()));
    data.version = 8;
    const s = data.players[0].state;
    const typ: Record<string, string> = { m1: 'traktor_saat_gross', m2: 'maehdrescher_klein', m3: 'laster' };
    for (const m of s.machines) {
      Object.assign(m, { type: typ[m.id], fuel: 999, x: 5000 });
      delete m.cargo.kartoffel;
    }
    delete s.storage.kartoffel;
    delete s.seeds.kartoffel;
    const w2 = World.load(mapWithHoefe(), data, { speed: 4, now: 0 });
    const st = w2.byId(a.id)!.state;
    expect(st.machines.map((m) => m.type)).toEqual(['traktor_saat', 'maehdrescher', 'lieferwagen']);
    expect(st.machines.map((m) => m.fuel)).toEqual([80, 220, 120]);
    expect(st.machines.every((m) => Math.abs(m.x) < 100)).toBe(true); // stehen am Hof der aktuellen Karte
    expect(st.money - a.state.money).toBe(95000 + 35000);
    expect([st.storage.kartoffel, st.seeds.kartoffel, st.machines[2]!.cargo.kartoffel]).toEqual([0, 0, 0]);
    const w3 = World.load(mapWithHoefe(), JSON.parse(JSON.stringify(w2.serialize())), { speed: 4, now: 0 });
    expect(w3.byId(a.id)!.state.money).toBe(st.money); // nur einmal
  });
});

describe('Speicherstand ohne Obst und Fruchtsaft (Version 9)', () => {
  it('die laufende Runde geht weiter, der Obstverkauf ab Hof behält seine Einnahmen', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    start(w);
    const data = JSON.parse(JSON.stringify(w.serialize()));
    data.version = 9;
    const s = data.players[0].state;
    for (const stock of [s.storage, ...s.machines.map((m: { cargo: object }) => m.cargo)]) {
      delete stock.obst;
      delete stock.saft;
    }
    s.ledger = { 1: { obst: 640, brot: 100 } };
    s.gemeindeZuletzt = { gaststaette: 'gast1' };
    s.betriebe = { obst1: { stock: {}, open: true } };
    const w2 = World.load(mapWithHoefe(), data, { speed: 4, now: 0 });
    const st = w2.byId(a.id)!.state;
    expect(w2.phase).toBe('laeuft');
    expect(st.ledger).toEqual({ 1: { abhof: 640, brot: 100 } });
    expect([st.storage.saft, ...st.machines.map((m) => m.cargo.saft)]).toEqual([0, 0, 0, 0, 0]); // der Obsthof bekam einen Wagen dazu
    expect('obst' in st.storage).toBe(false);
    expect(st.gemeindeZuletzt).toEqual({});
    st.day = 150; // 1. Juni: Kirschzeit
    w2.byId(a.id)!.sim.update(0.1);
    expect(Number.isFinite(st.money)).toBe(true);
  });
});

describe('Speicherstand ohne Viehzucht und feste Lieferwagen (Version 10)', () => {
  it('Obst wird Saft, der Getränkemarkt wird erstattet, jeder Wagen bekommt seinen Platz; die Runde läuft weiter', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    start(w);
    const data = JSON.parse(JSON.stringify(w.serialize()));
    data.version = 10;
    const s = data.players[0].state;
    const van = s.machines.find((m: { id: string }) => m.id === 'm3');
    s.machines.push({ ...structuredClone(van), id: 'm4', parkSlot: 3 });
    s.nextMachineId = 5;
    for (const m of s.machines) delete m.betrieb;
    for (const stock of [s.storage, ...s.machines.map((m: { cargo: object }) => m.cargo)]) {
      delete stock.raps;
      delete stock.milch;
      delete stock.fleisch;
      stock.obst = 0;
    }
    const unterwegs = s.machines.at(-1);
    Object.assign(unterwegs, {
      status: 'anfahrt', x: 150, y: 20, path: [200, 50, 0], cargoFrom: 'obst1',
      job: { action: 'transport', fieldId: '', crop: null, reserved: 4, workTotal: 0, workDone: 0, target: 'saft1', good: 'obst' },
    });
    unterwegs.cargo.obst = 4;
    s.betriebe = { back1: { stock: {}, open: true }, obst1: { stock: { obst: 4 }, open: true }, saft1: { stock: { saft: 1 }, open: true } };
    s.ledger = { 1: { obst: 1000, saft: 500 } };
    s.verteilung = { obst: { saft1: 100 } };
    s.guthaben = { obst: { saft1: 2 } };
    s.fields.a1.anbau = 'mais';
    const posts = s.mail.length;
    const money = s.money;

    const w2 = World.load(mapWithHoefe(), data, { speed: 4, now: 0 });
    const st = w2.byId(a.id)!.state;
    expect(st.betriebe['obst1']!.stock).toEqual({ saft: 3 });
    expect(st.machines.find((m) => m.id === 'm4')).toMatchObject({ betrieb: 'obst1', cargo: { saft: 3 }, job: { good: 'saft', reserved: 3 } });
    expect(st.money - money).toBe(110000);
    expect(st.ledger).toEqual({ 1: { saft: 1500, betriebe: 110000 } });
    expect(st.verteilung).toEqual({ saft: { saft1: 100 } });
    expect(st.guthaben).toEqual({});
    expect(st.machines.filter((m) => m.type === 'lieferwagen').map((m) => m.betrieb ?? 'Hof').sort()).toEqual(['Hof', 'back1', 'obst1']);
    expect(st.fields['a1']!.anbau).toBeNull();
    expect(st.mail).toHaveLength(posts + 1);
    expect(st.mail[0]!.text).toContain('Maishäcksler');
    expect(st.mail[0]!.text).toContain('110.000');
    for (let i = 0; i < 610; i++) w2.tick(0.25); // gut 60 Tage
    expect(st.day).toBeGreaterThanOrEqual(120);
    expect(Number.isFinite(st.money)).toBe(true);
    expect(st.machines.every((m) => Number.isFinite(m.x) && Number.isFinite(m.y))).toBe(true);

    const w3 = World.load(mapWithHoefe(), JSON.parse(JSON.stringify(w2.serialize())), { speed: 4, now: 0 });
    const again = w3.byId(a.id)!.state;
    expect(again.money).toBe(st.money);
    expect(again.machines).toHaveLength(st.machines.length);
  });
});

describe('Lieferwagen zuordnen', () => {
  it('unbekannte Kennungen wie „__proto__“ werden abgelehnt', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    start(w);
    expect(w.act(a.id, 1, 'setStandort', ['m3', '__proto__'])).toEqual({ ok: false, reason: 'Ungültige Aktion' });
    expect(w.act(a.id, 2, 'setStandort', ['m3', null])).toEqual({ ok: true });
  });
});
