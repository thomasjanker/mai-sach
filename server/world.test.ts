import { describe, expect, it } from 'vitest';
import { BRAUEREI, MP } from '../src/config/balance';
import type { MapData } from '../src/core/mapTypes';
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
});

describe('Besitz', () => {
  it('ein gepachtetes Feld kann kein Mitspieler pachten', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    a.state.money = 1e6;
    expect(w.act(a.id, 1, 'leaseField', ['w1'])).toEqual({ ok: true });
    expect(w.act(b.id, 1, 'leaseField', ['w1'])).toEqual({ ok: false, reason: 'Gepachtet von Anna' });
  });
  it('Brauerei und Kraftwerk gehören nur einem', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    a.state.money = BRAUEREI.price + 1e6;
    b.state.money = BRAUEREI.price + 1e6;
    expect(w.act(a.id, 1, 'buyBrauerei', [])).toEqual({ ok: true });
    expect(w.act(b.id, 1, 'buyBrauerei', [])).toEqual({ ok: false, reason: 'Die Brauerei gehört Anna' });
    expect(w.act(a.id, 2, 'buyKraftwerk', ['wind1'])).toEqual({ ok: true });
    expect(w.act(b.id, 2, 'buyKraftwerk', ['wind1'])).toEqual({ ok: false, reason: 'Das Kraftwerk gehört Anna' });
  });
  it('wer ausscheidet, gibt Hof und Felder frei', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    a.state.money = 1e6;
    w.act(a.id, 1, 'leaseField', ['w1']);
    w.remove(a.id);
    expect(w.act(b.id, 1, 'leaseField', ['w1'])).toEqual({ ok: true });
    expect(w.lobby(null).players.map((p) => p.hofId)).toEqual(['zweidorf']);
    expect(w.join('Carl', 'testdorf', 0).ok).toBe(true);
  });
  it('Startkraftwerk und Startfelder eines Mitspielers werden nicht doppelt vergeben', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    expect(Object.keys(a.state.energie.plants)).toEqual(['sol1']);
    expect(b.state.energie.plants['sol1']).toBeUndefined();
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
    expect(w.lobby(a.token).resume).toEqual({ name: 'Anna', hofId: 'testdorf' });
    expect(w.lobby('unbekannt').expired).toBe(true);
    expect(w.lobby(null).expired).toBe(false);
  });
});

describe('Uhr', () => {
  it('alle Spieler im Gleichschritt, Neue steigen am aktuellen Tag ein', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    const b = join(w, 'Bernd', 'zweidorf');
    for (let i = 0; i < 100; i++) w.tick(0.1);
    expect(b.state.day).toBe(a.state.day);
    expect(b.state.dayFrac).toBe(a.state.dayFrac);
    expect(a.state.dayFrac).toBeGreaterThan(0);
    const c = join(w, 'Carl', 'dreidorf');
    expect(c.state.day).toBe(w.day);
    expect(c.state.dayFrac).toBe(w.dayFrac);
  });
});

describe('Aktionen und Übertragung', () => {
  it('unbekannte Aktion wird abgelehnt', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.act(a.id, 1, 'setSpeed' as never, [1])).toEqual({ ok: false, reason: 'Unbekannte Aktion' });
    expect(a.state.speed).toBe(4);
  });
  it('kaputte Argumente werfen nicht', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf');
    expect(w.act(a.id, 1, 'buyMachine', ['gibtsnicht'])).toEqual({ ok: false, reason: 'Ungültige Aktion' });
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
    expect(JSON.parse(w.snapshotJson(b.id)).ack).toBe(7);
  });
});

describe('Speichern', () => {
  it('Roundtrip erhält Spieler, Geld und Tag; Abwesenheit beginnt neu', () => {
    const w = newWorld();
    const a = join(w, 'Anna', 'testdorf', 5);
    const b = join(w, 'Bernd', 'zweidorf', 5);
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
    expect(a2.state.speed).toBe(40);
    expect(a2.lastSeen).toBe(999);
    expect(a2.connected).toBe(false);
    expect(w2.act(a2.id, 1, 'leaseField', ['w1'])).toEqual({ ok: false, reason: 'Gepachtet von Bernd' });
  });
});
