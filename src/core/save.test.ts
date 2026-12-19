import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame } from './newGame';
import { SAVE_KEY, load, save } from './save';
import { makeTestMap } from './testMap';

beforeEach(() => {
  const data = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
});

describe('save', () => {
  it('Roundtrip', () => {
    const state = createNewGame(makeTestMap());
    state.money = 1234.5;
    save(state);
    expect(load()).toEqual(state);
  });
  it('falsche Version → null', () => {
    const state = { ...createNewGame(makeTestMap()), version: 2 };
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    expect(load()).toBeNull();
  });
  it('Parse-Fehler / fehlend → null', () => {
    expect(load()).toBeNull();
    localStorage.setItem(SAVE_KEY, '{kaputt');
    expect(load()).toBeNull();
  });
  it('alter Spielstand ohne Automatik bekommt leere Zuordnungen', () => {
    const state = createNewGame(makeTestMap());
    for (const fs of Object.values(state.fields)) {
      delete (fs as Partial<typeof fs>).assigned;
      delete (fs as Partial<typeof fs>).plan;
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    const fs = load()!.fields['a1']!;
    expect(fs.assigned).toEqual({});
    expect(fs.plan).toEqual(Array(12).fill(null));
  });
  it('unbekannte Feld-IDs werden entfernt', () => {
    const map = makeTestMap();
    const state = createNewGame(map);
    state.fields['alt'] = state.fields['a1']!;
    save(state);
    expect(Object.keys(load(map)!.fields).sort()).toEqual(['a1', 'a2']);
  });
});
