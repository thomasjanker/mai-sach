// Kleine synthetische Karte für Tests.
import type { FieldDef, MapData } from './mapTypes';

function rect(x: number, y: number, w: number, h: number): number[] {
  return [x, y, x + w, y, x + w, y + h, x, y + h];
}

function field(id: string, kind: FieldDef['kind'], name: string, x: number, y: number): FieldDef {
  return { id, kind, name, ring: rect(x, y, 100, 100), areaHa: 1, cx: x + 50, cy: y + 50, bbox: [x, y, x + 100, y + 100], node: 2 };
}

export function makeTestMap(): MapData {
  return {
    version: 1,
    origin: { lat: 48, lon: 11 },
    bounds: { minX: -500, minY: -500, maxX: 1000, maxY: 500 },
    boundary: [rect(-400, -400, 1300, 800)],
    areas: [], buildings: [], roads: [], waterways: [], railways: [], places: [],
    fields: [
      field('a1', 'acker', 'Acker Nr. 1', 200, -50),
      field('a2', 'acker', 'Acker Nr. 2', 200, 100),
      field('w1', 'wald', 'Wald Nr. 1', 200, -200),
    ],
    graph: { nodes: [0, 0, 150, 0, 200, 0], edges: [0, 1, 1, 2] },
    stations: [{ name: 'Teststation', address: 'Testweg 1', x: 150, y: 20, node: 1 }],
    hof: { ring: rect(-20, -20, 40, 40), x: 0, y: 0, node: 0 },
    startFieldIds: ['a1', 'a2'],
  };
}
