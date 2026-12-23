import { describe, expect, it } from 'vitest';
import { Fahrten } from './core/fahrten';
import { createNewGame } from './core/newGame';
import { makeTestMap } from './core/testMap';
import type { GameState } from './core/types';
import { Einzelspiel, FENSTER_KEY, STAND_KEY, ladeEinzel, uebernimm, type Speicher } from './einzel';

const map = makeTestMap();

const speicher = (inhalt = new Map<string, string>()): Speicher => ({
  getItem: (k) => inhalt.get(k) ?? null,
  setItem: (k, v) => void inhalt.set(k, v),
});

const neuesSpiel = (s: Speicher = speicher()): Einzelspiel =>
  new Einzelspiel(map, createNewGame(map), new Fahrten(), s, uebernimm(s));

describe('Einzelspiel', () => {
  it('lädt, was es gespeichert hat', () => {
    const s = speicher();
    const spiel = neuesSpiel(s);
    for (let i = 0; i < 5; i++) spiel.tick(10);
    expect(spiel.speichern()).toBe('ok');
    const stand = ladeEinzel(map, s) as GameState;
    expect(stand.day).toBeGreaterThan(createNewGame(map).day + 5);
    expect(stand.day).toBe(spiel.store.state.day);
    expect(stand.money).toBe(spiel.store.state.money);
    expect(stand.machines).toEqual(spiel.store.state.machines);
  });

  it('holt eine lange Pause des Takts in einem Aufruf nach, aber höchstens 70 s', () => {
    const am = (...dts: number[]): number => {
      const spiel = neuesSpiel();
      for (const dt of dts) spiel.tick(dt);
      return spiel.store.state.day;
    };
    expect(am(61)).toBe(am(...Array<number>(610).fill(0.1)));
    expect(am(3600)).toBe(am(70));
    expect(am(70)).toBeGreaterThan(am(61));
  });

  it('steht in der Pause und läuft danach weiter', () => {
    const spiel = neuesSpiel();
    const { state } = spiel.store;
    spiel.tick(3);
    const vorher = [state.day, state.dayFrac];
    spiel.store.setSpeed(0);
    spiel.tick(10);
    expect([state.day, state.dayFrac]).toEqual(vorher);
    spiel.store.setSpeed(8);
    spiel.tick(10);
    expect(state.day).toBeGreaterThan(vorher[0]!);
  });

  it('speichert nicht mehr, wenn ein anderes Fenster übernommen hat', () => {
    const s = speicher();
    const erstes = neuesSpiel(s);
    expect(erstes.speichern()).toBe('ok');
    const stand = s.getItem(STAND_KEY);
    uebernimm(s);
    erstes.tick(10);
    expect(erstes.speichern()).toBe('abgeloest');
    expect(s.getItem(STAND_KEY)).toBe(stand);
  });

  it('speichert weiter, wenn die Websitedaten gelöscht wurden', () => {
    const inhalt = new Map<string, string>();
    const spiel = neuesSpiel(speicher(inhalt));
    inhalt.clear();
    expect(spiel.speichern()).toBe('ok');
    expect(inhalt.has(FENSTER_KEY) && inhalt.has(STAND_KEY)).toBe(true);
  });

  it('meldet, wenn sich nicht speichern lässt', () => {
    const spiel = neuesSpiel({ getItem: () => null, setItem: () => { throw new Error('voll'); } });
    expect(spiel.speichern()).toBe('fehler');
  });
});

describe('ladeEinzel', () => {
  const mit = (text: string): Speicher => speicher(new Map([[STAND_KEY, text]]));

  it('unterscheidet leeren, gesperrten und unlesbaren Speicher', () => {
    expect(ladeEinzel(map, speicher())).toBe('leer');
    expect(ladeEinzel(map, { getItem: () => { throw new Error('gesperrt'); }, setItem: () => {} })).toBe('leer');
    expect(ladeEinzel(map, mit('{kaputt'))).toBe('unlesbar');
    expect(ladeEinzel(map, mit(JSON.stringify({ version: 99, state: createNewGame(map) })))).toBe('unlesbar');
    expect(ladeEinzel(map, mit('{"version":11}'))).toBe('unlesbar');
  });

  it('stellt einen alten Spielstand um', () => {
    const alt = createNewGame(map);
    const storage = alt.storage as unknown as Record<string, number>;
    storage.obst = 4;
    const stand = ladeEinzel(map, mit(JSON.stringify({ version: 10, state: alt }))) as GameState;
    expect(stand.storage.saft).toBe(3);
    expect(stand.storage).not.toHaveProperty('obst');
  });
});
