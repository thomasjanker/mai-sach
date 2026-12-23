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
    stations: [{ id: 'station1', name: 'Teststation', address: 'Testweg 1', x: 150, y: 20, node: 1 }],
    abnehmer: [
      { id: 'nord', kind: 'biogas', label: 'Biogasanlage Nord', name: 'Testgas Nord', address: 'Gasweg 2', x: 200, y: 30, node: 2 },
      { id: 'sued', kind: 'biogas', label: 'Biogasanlage Süd', name: 'Testgas Süd', address: 'Gasweg 9', x: 150, y: 25, node: 1 },
      { id: 'brau', kind: 'brauerei', label: 'Brauerei Test', name: 'Testbräu', address: 'Bierweg 1', x: 150, y: -20, node: 1 },
      { id: 'back1', kind: 'baeckerei', label: 'Bäckerei Eins', name: 'Eins', address: 'Brotweg 1', x: 200, y: -25, node: 2 },
      { id: 'back2', kind: 'baeckerei', label: 'Bäckerei Zwei', name: 'Zwei', address: 'Brotweg 2', x: 150, y: -30, node: 1 },
      { id: 'gast1', kind: 'gaststaette', label: 'Gaststätte Eins', name: 'Eins', address: 'Wirtsweg 1', x: 200, y: 25, node: 2 },
      { id: 'gast2', kind: 'gaststaette', label: 'Gaststätte Zwei', name: 'Zwei', address: 'Wirtsweg 2', x: 150, y: 30, node: 1 },
      { id: 'holz1', kind: 'holzbetrieb', produkt: 'brennholz', label: 'Holzwerk Eins', name: 'Eins', address: 'Holzweg 1', x: 200, y: -30, node: 2 },
      { id: 'holz2', kind: 'holzbetrieb', produkt: 'moebel', label: 'Schreinerei Zwei', name: 'Zwei', address: 'Holzweg 2', x: 150, y: -35, node: 1 },
      { id: 'pferd1', kind: 'pferdehof', label: 'Pferdehof Eins', name: 'Eins', address: 'Reitweg 1', x: 200, y: 40, node: 2 },
      { id: 'pferd2', kind: 'pferdehof', label: 'Pferdehof Zwei', name: 'Zwei', address: 'Reitweg 2', x: 150, y: 40, node: 1 },
      { id: 'gem1', kind: 'gemuesehof', label: 'Gemüsehof Eins', name: 'Eins', address: 'Ackerweg 1', x: 200, y: 45, node: 2 },
      { id: 'obst1', kind: 'obsthof', obst: 'kirschen', label: 'Kirschgarten Eins', name: 'Eins', address: 'Obstweg 1', x: 150, y: 45, node: 1 },
      { id: 'saft1', kind: 'getraenkemarkt', label: 'Getränkemarkt Eins', name: 'Eins', address: 'Saftweg 1', x: 200, y: 50, node: 2 },
      { id: 'super1', kind: 'supermarkt', label: 'Supermarkt Eins', name: 'Eins', address: 'Marktweg 1', x: 150, y: 50, node: 1 },
      { id: 'vieh1', kind: 'viehzucht', label: 'Viehzucht Eins', name: 'Eins', address: 'Stallweg 1', x: 150, y: 55, node: 1 },
      { id: 'metz1', kind: 'metzger', label: 'Metzger Eins', name: 'Eins', address: 'Wurstweg 1', x: 200, y: 55, node: 2 },
    ],
    kraftwerke: [
      { id: 'sol1', kind: 'solar', label: 'Solarfeld Eins', name: 'Solar Eins', kw: 10, x: 60, y: 60 },
      { id: 'sol2', kind: 'solar', label: 'Solarfeld Zwei', name: 'Solar Zwei', kw: 20, x: 300, y: 60 },
      { id: 'wind1', kind: 'wind', label: 'Windkraftwerk Eins', name: 'Wind Eins', kw: 20, x: 320, y: -60 },
    ],
    townhall: { name: 'Rathaus Testdorf', address: 'Rathausweg 1', x: -40, y: 30 },
    hoefe: [{ id: 'testdorf', place: 'Testdorf', ring: rect(-20, -20, 40, 40), x: 0, y: 0, node: 0, startFieldIds: ['a1', 'a2'] }],
  };
}
