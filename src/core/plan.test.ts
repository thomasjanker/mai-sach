import { beforeEach, describe, expect, it } from 'vitest';
import { yearOf } from './clock';
import { runDailyTick } from './daily';
import { createNewGame } from './newGame';
import { checkPlan, emptyPlan, occupancy, planIndex, plannedCrop } from './plan';
import { GameStore } from './store';
import { makeTestMap } from './testMap';

let store: GameStore;
beforeEach(() => {
  const map = makeTestMap();
  store = new GameStore(createNewGame(map), map);
});
const fs = () => store.state.fields['a2']!;
const year = (y: number) => 360 * y; // Tag 0 eines Spieljahres (Jahr 1 = 0…359)

describe('Fruchtfolge über mehrere Jahre', () => {
  it('Anbau läuft über den Jahreswechsel in das nächste Planjahr hinein', () => {
    const plan = emptyPlan(3);
    plan[8] = 'weizen'; // Sep Planjahr 1 → Ernte Jul Planjahr 2 (Position 18)
    const occ = occupancy(plan);
    expect(occ[8]?.crop).toBe('weizen');
    expect(occ[18]).toMatchObject({ crop: 'weizen', harvest: true });
    expect(occ[19]).toBeNull();
    expect(checkPlan(plan, 14, 'gerste').ok).toBe(false); // März Jahr 2: Weizen steht noch
    expect(checkPlan(plan, 26, 'gerste').ok).toBe(true); // März Jahr 3: frei
  });

  it('einjähriger Plan: Anbau läuft in sich selbst weiter wie bisher', () => {
    const plan = emptyPlan();
    plan[8] = 'weizen';
    expect(occupancy(plan)[6]).toMatchObject({ crop: 'weizen', harvest: true });
    expect(checkPlan(plan, 2, 'gerste').ok).toBe(false);
  });

  it('jedes Planjahr kann etwas anderes anbauen, die Folge wiederholt sich', () => {
    expect(store.setPlanYears('a2', 3)).toEqual({ ok: true });
    const start = yearOf(store.state.day);
    expect(fs().planStart).toBe(start);
    expect(fs().plan).toHaveLength(36);
    // Jahr 1: leer, Jahr 2: Gerste im März, Jahr 3: Mais im April
    store.setPlanMonth('a2', 12 + 2, 'gerste');
    store.setPlanMonth('a2', 24 + 3, 'mais');
    const march = (y: number) => year(start - 2 + y) + 60 + 5; // 5. März im y-ten Jahr der Folge
    const april = (y: number) => year(start - 2 + y) + 90 + 5;
    expect(plannedCrop(fs(), march(1))).toBeNull();
    expect(plannedCrop(fs(), march(2))).toBe('gerste');
    expect(plannedCrop(fs(), april(3))).toBe('mais');
    // danach wieder von vorn
    expect(plannedCrop(fs(), march(4))).toBeNull();
    expect(plannedCrop(fs(), march(5))).toBe('gerste');
    expect(planIndex(fs(), april(6))).toBe(24 + 3);
  });

  it('Automatik sät im jeweiligen Planjahr die dort geplante Frucht', () => {
    store.setPlanYears('a2', 3);
    const start = yearOf(store.state.day);
    store.setPlanMonth('a2', 12 + 2, 'gerste');
    store.setPlanMonth('a2', 24 + 3, 'mais');
    store.state.seeds.mais = 5;
    store.state.day = year(start - 2 + 3) + 90 + 5; // Planjahr 3, April
    store.assignMachine('a2', 'saeen', 'm1');
    expect(store.state.machines.find((m) => m.id === 'm1')!.job?.crop).toBe('mais');
    store.cancelJob('m1');
    store.assignMachine('a2', 'saeen', null);
    store.state.day = year(start - 2 + 2) + 60 + 5; // Planjahr 2, März
    store.assignMachine('a2', 'saeen', 'm1');
    runDailyTick(store, store.state.day);
    expect(store.state.machines.find((m) => m.id === 'm1')!.job?.crop).toBe('gerste');
  });

  it('Umstellen: Verlängern kopiert das laufende Jahr, Kürzen behält das laufende Planjahr', () => {
    store.setPlanMonth('a2', 2, 'gerste');
    store.setPlanYears('a2', 3);
    expect(fs().plan.slice(0, 12)).toEqual(fs().plan.slice(12, 24));
    expect(fs().plan[2]).toBe('gerste');
    expect(fs().plan[14]).toBe('gerste');
    store.setPlanMonth('a2', 14, null);
    store.setPlanMonth('a2', 12 + 3, 'mais'); // Planjahr 2: Mais im April statt Gerste im März
    store.state.day += 360; // Planjahr 2 läuft
    store.setPlanYears('a2', 1);
    expect(fs().plan).toHaveLength(12);
    expect(fs().plan[3]).toBe('mais');
    expect(fs().plan[2]).toBeNull();
    expect(store.setPlanYears('a2', 2).ok).toBe(false);
    expect(store.setPlanYears('w1', 3).ok).toBe(false);
  });
});
