import { describe, expect, it } from 'vitest';
import { ackerStage, checkAction, fieldStage, newFieldState, yieldFactor } from './fields';
import { createNewGame } from './newGame';
import { makeTestMap } from './testMap';
import { emptyStock } from './stock';

const map = makeTestMap();
const acker = map.fields[0]!;
const wald = map.fields[2]!;
const wiese = { ...acker, kind: 'wiese' as const };

describe('Feldzustände', () => {
  const fs = { ...newFieldState(60), crop: 'weizen' as const, sownAt: -120 };
  it('Weizen reift an Tag 180 und wird überreif an Tag 241', () => {
    expect(ackerStage(fs, 179)).toBe('wachsend');
    expect(ackerStage(fs, 180)).toBe('reif');
    expect(ackerStage(fs, 240)).toBe('reif');
    expect(ackerStage(fs, 241)).toBe('ueberreif');
  });
  it('Ertragsfaktor', () => {
    expect(yieldFactor(fs, 240)).toBe(1);
    expect(yieldFactor(fs, 270)).toBeCloseTo(0.65, 10);
    expect(yieldFactor(fs, 300)).toBeCloseTo(0.3, 10);
    expect(yieldFactor(fs, 400)).toBeCloseTo(0.3, 10);
  });
  it('Wiese', () => {
    const w = { ...newFieldState(0), lastCut: 100 };
    expect(fieldStage(wiese, w, 150)).toBe('wachsend');
    expect(fieldStage(wiese, w, 160)).toBe('reif');
    expect(fieldStage(wiese, w, 340)).not.toBe('reif');
  });
  it('nicht gepachteter Wald behält Kahlschlag', () => {
    const w = { ...newFieldState(0), owned: false, clearedAt: 100 };
    expect(fieldStage(wald, w, 200)).toBe('kahl');
    expect(fieldStage(wald, undefined, 200)).toBe('reif');
  });
  it('fremder Acker', () => {
    expect(fieldStage(acker, undefined, 100)).toBe('fremd');
  });
});

describe('checkAction', () => {
  const machines = createNewGame(makeTestMap()).machines;
  const state = { day: 60, seeds: { weizen: 5, gerste: 0.5, raps: 0, mais: 0, kartoffel: 0 }, storage: emptyStock(), machines };
  const fs = newFieldState(60);
  it('Aussaatzeit', () => {
    expect(checkAction(acker, fs, 'traktor_saat', 'saeen', 'weizen', state)).toEqual({
      ok: false, reason: 'Nicht in der Aussaatzeit (Sep–Okt)',
    });
  });
  it('Saatgut', () => {
    expect(checkAction(acker, fs, 'traktor_saat', 'saeen', 'gerste', state)).toEqual({
      ok: false, reason: 'Zu wenig Saatgut (0,50 von 1,00 ha)',
    });
  });
  it('Reihenfolge der Gründe', () => {
    expect(checkAction(acker, undefined, 'traktor_saat', 'saeen', 'gerste', state)).toEqual({ ok: false, reason: 'Feld gehört dir nicht' });
    expect(checkAction(acker, fs, 'maehdrescher', 'saeen', 'gerste', state)).toEqual({ ok: false, reason: 'Maschine kann das nicht' });
    expect(checkAction(wald, fs, 'traktor_saat', 'saeen', 'gerste', state)).toEqual({ ok: false, reason: 'Maschine kann das nicht' });
    expect(checkAction(acker, { ...fs, lockedBy: 'm1' }, 'maehdrescher', 'ernten', null, state)).toEqual({
      ok: false, reason: 'Feld wird bereits bearbeitet',
    });
    expect(checkAction(acker, fs, 'maehdrescher', 'ernten', null, state)).toEqual({ ok: false, reason: 'Noch nicht erntereif' });
  });
});
