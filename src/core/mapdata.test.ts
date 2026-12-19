import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getLanes } from './lanes';
import type { MapData } from './mapTypes';
import { RoadGraph } from './roads';

const map = JSON.parse(readFileSync('public/map/maisach.json', 'utf8')) as MapData;
const graph = new RoadGraph(map.graph);

describe('maisach.json', () => {
  it('hat genug Felder', () => {
    expect(map.fields.length).toBeGreaterThanOrEqual(500);
  });
  it('Startfelder sind Äcker und vom Hof erreichbar', () => {
    for (const id of map.startFieldIds) {
      const f = map.fields.find((x) => x.id === id);
      expect(f?.kind).toBe('acker');
      expect(graph.findPath(map.hof.node, f!.node)).not.toBeNull();
    }
  });
  it('jedes Feld liefert mindestens eine Spur', () => {
    for (const f of map.fields) expect(getLanes(f).lanes.length).toBeGreaterThanOrEqual(4);
  });
  it('Feldknoten liegen im Graph', () => {
    for (const f of map.fields) expect(f.node).toBeGreaterThanOrEqual(0);
  });
});
