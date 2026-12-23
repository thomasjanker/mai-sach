import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getLanes } from './lanes';
import type { MapData } from './mapTypes';
import { RoadGraph } from './roads';

const map = JSON.parse(readFileSync('public/map/maisach.json', 'utf8')) as MapData;
const graph = new RoadGraph(map.graph);

describe('maisach.json', () => {
  it('hat Höfe, Maisach zuerst', () => {
    expect(map.hoefe.length).toBeGreaterThanOrEqual(10);
    expect(map.hoefe[0]!.place).toBe('Maisach');
    expect(new Set(map.hoefe.map((h) => h.id)).size).toBe(map.hoefe.length);
  });
  it('hat genug Felder', () => {
    expect(map.fields.length).toBeGreaterThanOrEqual(300);
  });
  it('Startfelder sind Äcker und vom Hof erreichbar', () => {
    for (const hof of map.hoefe) {
      for (const id of hof.startFieldIds) {
        const f = map.fields.find((x) => x.id === id);
        expect(f?.kind).toBe('acker');
        expect(graph.findPath(hof.node, f!.node)).not.toBeNull();
      }
    }
  });
  it('jedes Feld liefert mindestens eine Spur', () => {
    for (const f of map.fields) expect(getLanes(f).lanes.length).toBeGreaterThanOrEqual(4);
  });
  it('jeder Abnehmer ist vom ersten Hof erreichbar', () => {
    for (const b of map.abnehmer) expect(graph.findPath(map.hoefe[0]!.node, b.node), b.id).not.toBeNull();
  });
  it('hat fünf Viehzuchtbetriebe und drei Metzger', () => {
    expect(map.abnehmer.filter((b) => b.kind === 'viehzucht')).toHaveLength(5);
    expect(map.abnehmer.filter((b) => b.kind === 'metzger')).toHaveLength(3);
  });
  it('Feldknoten liegen im Graph', () => {
    for (const f of map.fields) expect(f.node).toBeGreaterThanOrEqual(0);
  });
});
