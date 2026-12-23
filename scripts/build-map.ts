// Erzeugt public/map/maisach.json aus OpenStreetMap-Daten (einmalig beim Entwickeln).
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import osmtogeojson from 'osmtogeojson';
import polygonClipping from 'polygon-clipping';
import { mergeAdjacent } from './merge-fields';
import { loadRaw } from './osm-source';
import { RoadGraph } from '../src/core/roads';
import type { AreaKind, FieldDef, FieldKind, HofDef, MapData, Ring } from '../src/core/mapTypes';

const args = process.argv.slice(2);
const raw = await loadRaw({ offline: args.includes('--offline'), geofabrik: args.includes('--geofabrik') });
const gj: any = (osmtogeojson as any)(raw, { flatProperties: true });
const features: any[] = gj.features;
console.log(`GeoJSON-Features: ${features.length}`);

// ---------- Projektion ----------
const boundaryFeature = features.find((f) => f.id === 'relation/933500');
if (!boundaryFeature) throw new Error('Gemeindegrenze (Relation 933500) fehlt');
type LL = [number, number];
const boundaryLL: LL[][] = (
  boundaryFeature.geometry.type === 'Polygon' ? [boundaryFeature.geometry.coordinates[0]] : boundaryFeature.geometry.coordinates.map((p: any) => p[0])
);
let bMinLat = Infinity, bMaxLat = -Infinity, bMinLon = Infinity, bMaxLon = -Infinity;
for (const ring of boundaryLL) {
  for (const [lon, lat] of ring) {
    bMinLat = Math.min(bMinLat, lat); bMaxLat = Math.max(bMaxLat, lat);
    bMinLon = Math.min(bMinLon, lon); bMaxLon = Math.max(bMaxLon, lon);
  }
}
const lat0 = (bMinLat + bMaxLat) / 2;
const lon0 = (bMinLon + bMaxLon) / 2;
const KX = 111320 * Math.cos((lat0 * Math.PI) / 180);
const KY = 110574;
const r1 = (v: number) => Math.round(v * 10) / 10;
const px = (lon: number) => (lon - lon0) * KX;
const py = (lat: number) => (lat0 - lat) * KY;

/** GeoJSON-Ring → flacher Ring in Metern, ohne Schlusspunkt. */
function projRing(coords: number[][]): Ring {
  const out: number[] = [];
  const n = coords.length;
  const closed = n > 1 && coords[0]![0] === coords[n - 1]![0] && coords[0]![1] === coords[n - 1]![1];
  const end = closed ? n - 1 : n;
  for (let i = 0; i < end; i++) out.push(r1(px(coords[i]![0]!)), r1(py(coords[i]![1]!)));
  return out;
}
function projLine(coords: number[][]): Ring {
  const out: number[] = [];
  for (const c of coords) out.push(r1(px(c[0]!)), r1(py(c[1]!)));
  return out;
}

interface Poly { ring: Ring; holes: Ring[] }
function polysOf(geom: any): Poly[] {
  if (geom.type === 'Polygon') return [{ ring: projRing(geom.coordinates[0]), holes: geom.coordinates.slice(1).map(projRing) }];
  if (geom.type === 'MultiPolygon')
    return geom.coordinates.map((p: any) => ({ ring: projRing(p[0]), holes: p.slice(1).map(projRing) }));
  return [];
}

// ---------- Geometrie ----------
function ringArea(r: Ring): number {
  let a = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += r[2 * i]! * r[2 * j + 1]! - r[2 * j]! * r[2 * i + 1]!;
  }
  return a / 2;
}
function polyAreaM2(p: Poly): number {
  let a = Math.abs(ringArea(p.ring));
  for (const h of p.holes) a -= Math.abs(ringArea(h));
  return a;
}
function centroid(r: Ring): [number, number] {
  const n = r.length / 2;
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const cr = r[2 * i]! * r[2 * j + 1]! - r[2 * j]! * r[2 * i + 1]!;
    a += cr;
    cx += (r[2 * i]! + r[2 * j]!) * cr;
    cy += (r[2 * i + 1]! + r[2 * j + 1]!) * cr;
  }
  if (Math.abs(a) < 1e-6) {
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += r[2 * i]!; sy += r[2 * i + 1]!; }
    return [sx / n, sy / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}
function bboxOf(r: Ring): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < r.length; i += 2) {
    a = Math.min(a, r[i]!); c = Math.max(c, r[i]!);
    b = Math.min(b, r[i + 1]!); d = Math.max(d, r[i + 1]!);
  }
  return [a, b, c, d];
}
function pip(r: Ring, x: number, y: number): boolean {
  let inside = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function segDist2(px_: number, py_: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px_ - ax) * dx + (py_ - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx - px_, qy = ay + t * dy - py_;
  return qx * qx + qy * qy;
}

const boundary: Ring[] = boundaryLL.map(projRing);
const inBoundary = (x: number, y: number) => boundary.some((r) => pip(r, x, y));
let bbMinX = Infinity, bbMinY = Infinity, bbMaxX = -Infinity, bbMaxY = -Infinity;
for (const r of boundary) {
  const [a, b, c, d] = bboxOf(r);
  bbMinX = Math.min(bbMinX, a); bbMinY = Math.min(bbMinY, b); bbMaxX = Math.max(bbMaxX, c); bbMaxY = Math.max(bbMaxY, d);
}
const bounds = { minX: Math.floor(bbMinX - 300), minY: Math.floor(bbMinY - 300), maxX: Math.ceil(bbMaxX + 300), maxY: Math.ceil(bbMaxY + 300) };

// ---------- Straßengraph (aus Rohdaten, wegen OSM-Knoten-IDs) ----------
const EXCL_GRAPH = new Set(['motorway', 'motorway_link', 'footway', 'path', 'steps', 'cycleway', 'bridleway', 'pedestrian', 'corridor', 'proposed', 'construction', 'platform', 'elevator', 'bus_stop', 'raceway']);
const rawNodes = new Map<number, [number, number]>();
for (const e of raw.elements) if (e.type === 'node') rawNodes.set(e.id, [e.lat, e.lon]);
const gIndex = new Map<number, number>();
const gNodes: number[] = [];
const gEdgesRaw: number[] = [];
function gNode(id: number): number {
  let i = gIndex.get(id);
  if (i === undefined) {
    const ll = rawNodes.get(id);
    if (!ll) return -1;
    i = gNodes.length / 2;
    gIndex.set(id, i);
    gNodes.push(r1(px(ll[1])), r1(py(ll[0])));
  }
  return i;
}
for (const e of raw.elements) {
  if (e.type !== 'way' || !e.tags?.highway) continue;
  if (EXCL_GRAPH.has(e.tags.highway) || e.tags.area === 'yes') continue;
  let prev = -1;
  for (const id of e.nodes as number[]) {
    const cur = gNode(id);
    if (cur < 0) { prev = -1; continue; }
    if (prev >= 0 && prev !== cur) gEdgesRaw.push(prev, cur);
    prev = cur;
  }
}
// größte Zusammenhangskomponente
const nAll = gNodes.length / 2;
const uf = new Int32Array(nAll).map((_, i) => i);
const find = (a: number): number => { while (uf[a] !== a) { uf[a] = uf[uf[a]!]!; a = uf[a]!; } return a; };
for (let i = 0; i < gEdgesRaw.length; i += 2) uf[find(gEdgesRaw[i]!)] = find(gEdgesRaw[i + 1]!);
const compSize = new Map<number, number>();
for (let i = 0; i < nAll; i++) compSize.set(find(i), (compSize.get(find(i)) ?? 0) + 1);
let bigRoot = -1, bigSize = 0;
for (const [r, s] of compSize) if (s > bigSize) { bigSize = s; bigRoot = r; }
const remap = new Int32Array(nAll).fill(-1);
const graph = { nodes: [] as number[], edges: [] as number[] };
for (let i = 0; i < nAll; i++) {
  if (find(i) !== bigRoot) continue;
  remap[i] = graph.nodes.length / 2;
  graph.nodes.push(gNodes[2 * i]!, gNodes[2 * i + 1]!);
}
const edgeSeen = new Set<number>();
const NN = graph.nodes.length / 2;
for (let i = 0; i < gEdgesRaw.length; i += 2) {
  const a = remap[gEdgesRaw[i]!]!, b = remap[gEdgesRaw[i + 1]!]!;
  if (a < 0 || b < 0) continue;
  const key = Math.min(a, b) * NN + Math.max(a, b);
  if (edgeSeen.has(key)) continue;
  edgeSeen.add(key);
  graph.edges.push(a, b);
}
const rg = new RoadGraph(graph);
console.log(`Graph: ${NN} Knoten, ${graph.edges.length / 2} Kanten`);

// ---------- Linien ----------
const MAJOR = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link']);
const MINOR = new Set(['tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'road']);
const PATH = new Set(['footway', 'path', 'cycleway', 'bridleway', 'pedestrian', 'steps']);
const roads: MapData['roads'] = [];
const waterways: MapData['waterways'] = [];
const railways: MapData['railways'] = [];
for (const f of features) {
  const p = f.properties ?? {};
  if (f.geometry.type !== 'LineString') continue;
  if (p.highway) {
    const h = p.highway as string;
    const cls = MAJOR.has(h) ? 'major' : MINOR.has(h) ? 'minor' : h === 'service' ? 'service' : h === 'track' ? 'track' : PATH.has(h) ? 'path' : null;
    if (!cls) continue;
    const road: MapData['roads'][number] = { cls, pts: projLine(f.geometry.coordinates) };
    if (p.name) road.name = p.name;
    roads.push(road);
  } else if (p.waterway) {
    const w = p.waterway as string;
    const cls = w === 'river' ? 'river' : w === 'stream' || w === 'canal' ? 'stream' : w === 'ditch' ? 'ditch' : null;
    if (!cls) continue;
    const ww: MapData['waterways'][number] = { cls, pts: projLine(f.geometry.coordinates) };
    if (p.name) ww.name = p.name;
    waterways.push(ww);
  } else if (p.railway === 'rail') {
    railways.push({ pts: projLine(f.geometry.coordinates) });
  }
}
// Benannte Straßensegmente für street-Zuordnung
const namedSegs: { name: string; ax: number; ay: number; bx: number; by: number }[] = [];
for (const r of roads) {
  if (!r.name || r.cls === 'path') continue;
  for (let i = 0; i + 3 < r.pts.length; i += 2)
    namedSegs.push({ name: r.name, ax: r.pts[i]!, ay: r.pts[i + 1]!, bx: r.pts[i + 2]!, by: r.pts[i + 3]! });
}
function nearestStreet(x: number, y: number): string | undefined {
  let best = Infinity, name: string | undefined;
  for (const s of namedSegs) {
    const d = segDist2(x, y, s.ax, s.ay, s.bx, s.by);
    if (d < best) { best = d; name = s.name; }
  }
  return name;
}

// ---------- Flächen / Gebäude ----------
function areaKindOf(p: any): AreaKind | null {
  switch (p.landuse) {
    case 'residential': return 'residential';
    case 'commercial': case 'retail': return 'commercial';
    case 'industrial': return 'industrial';
    case 'farmyard': return 'farmyard';
    case 'farmland': return 'farmland';
    case 'meadow': return 'meadow';
    case 'grass': case 'village_green': case 'allotments': return 'grass';
    case 'forest': return 'forest';
    case 'orchard': return 'orchard';
    case 'cemetery': return 'cemetery';
    case 'basin': case 'reservoir': return 'water';
    case 'recreation_ground': return 'park';
  }
  switch (p.natural) {
    case 'wood': return 'forest';
    case 'water': return 'water';
    case 'wetland': return 'wetland';
    case 'scrub': return 'grass';
  }
  switch (p.leisure) {
    case 'park': return 'park';
    case 'pitch': case 'sports_centre': return 'sport';
  }
  return null;
}

const farmyards: Ring[] = features.filter((f) => f.properties?.landuse === 'farmyard').flatMap((f) => polysOf(f.geometry).map((poly) => poly.ring));
const villageNode = features.find((f) => f.properties?.place === 'village' && f.properties?.name === 'Maisach');
if (!villageNode) throw new Error('place=village Maisach nicht gefunden');
const vx = px(villageNode.geometry.coordinates[0]), vy = py(villageNode.geometry.coordinates[1]);

const farmyardBoxes = farmyards.map((ring) => ({ ring, bb: bboxOf(ring) }));
function inFarmyard(x: number, y: number): boolean {
  return farmyardBoxes.some((f) => x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && pip(f.ring, x, y));
}

const buildings: MapData['buildings'] = [];
const areas: MapData['areas'] = [];
const BLD_CHURCH = new Set(['church', 'chapel']);
const BLD_FARM = new Set(['farm', 'barn', 'farm_auxiliary', 'stable', 'cowshed']);
const BLD_IND = new Set(['industrial', 'commercial', 'retail', 'warehouse']);
const BLD_HOUSE = new Set(['house', 'detached', 'residential', 'apartments', 'semidetached_house', 'terrace']);

interface Cand { id: string; kind: FieldKind; poly: Poly; fromMulti: boolean }
const candidates: Cand[] = [];
const FIELD_OF = (p: any): FieldKind | null =>
  p.landuse === 'farmland' ? 'acker' : p.landuse === 'meadow' ? 'wiese' : p.landuse === 'forest' || p.natural === 'wood' ? 'wald' : null;

for (const f of features) {
  const p = f.properties ?? {};
  if (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon') continue;
  if (p.building && p.building !== 'no') {
    for (const poly of polysOf(f.geometry)) {
      if (poly.ring.length < 6) continue;
      const b = p.building as string;
      let kind: MapData['buildings'][number]['kind'] = 'other';
      const [cx, cy] = centroid(poly.ring);
      if (BLD_CHURCH.has(b)) kind = 'church';
      else if (BLD_FARM.has(b) || inFarmyard(cx, cy)) kind = 'farm';
      else if (BLD_IND.has(b)) kind = 'industrial';
      else if (BLD_HOUSE.has(b)) kind = 'house';
      buildings.push({ kind, ring: poly.ring });
    }
    continue;
  }
  if (p.highway) continue;
  const fk = FIELD_OF(p);
  const polys = polysOf(f.geometry);
  if (fk) {
    const prefix = String(f.id).startsWith('relation') ? 'r' : 'w';
    const osmId = String(f.id).split('/')[1];
    polys.forEach((poly) => {
      if (poly.ring.length < 6) return;
      candidates.push({ id: prefix + osmId, kind: fk, poly, fromMulti: polys.length > 1 });
    });
    continue;
  }
  const ak = areaKindOf(p);
  if (!ak) continue;
  for (const poly of polys) {
    if (poly.ring.length < 6) continue;
    const a: MapData['areas'][number] = { kind: ak, ring: poly.ring };
    if (poly.holes.length) a.holes = poly.holes;
    areas.push(a);
  }
}

// ---------- Felder ----------
const AREA_KIND_OF_FIELD: Record<FieldKind, AreaKind> = { acker: 'farmland', wiese: 'meadow', wald: 'forest' };
const CELL_M = 300;
const MAX_HA = 60; // einzelne OSM-Flächen darüber werden in Kacheln zerlegt
const MERGE_MAX_HA = 30; // so groß darf ein aus mehreren Flurstücken zusammengefasstes Feld höchstens werden
const MIN_HA = 0.3;

function toPC(poly: Poly): any {
  const close = (r: Ring) => {
    const out: [number, number][] = [];
    for (let i = 0; i < r.length; i += 2) out.push([r[i]!, r[i + 1]!]);
    out.push([r[0]!, r[1]!]);
    return out;
  };
  return [close(poly.ring), ...poly.holes.map(close)];
}
function fromPC(mp: any): Poly[] {
  const flat = (r: [number, number][]): Ring => {
    const out: number[] = [];
    for (let i = 0; i < r.length - 1; i++) out.push(r1(r[i]![0]), r1(r[i]![1]));
    return out;
  };
  return mp.map((p: any) => ({ ring: flat(p[0]), holes: p.slice(1).map(flat) }));
}
function slice(poly: Poly): Poly[] {
  const [minX, minY, maxX, maxY] = bboxOf(poly.ring);
  const out: Poly[] = [];
  const subject = toPC(poly);
  for (let gx = Math.floor(minX / CELL_M); gx * CELL_M < maxX; gx++) {
    for (let gy = Math.floor(minY / CELL_M); gy * CELL_M < maxY; gy++) {
      const x0 = gx * CELL_M, y0 = gy * CELL_M;
      try {
        const res = polygonClipping.intersection(subject, [[[x0, y0], [x0 + CELL_M, y0], [x0 + CELL_M, y0 + CELL_M], [x0, y0 + CELL_M], [x0, y0]]]);
        out.push(...fromPC(res));
      } catch {
        return [poly];
      }
    }
  }
  return out.length ? out : [poly];
}

interface Piece { id: string; kind: FieldKind; poly: Poly; ha: number; cx: number; cy: number }
const pieces: Piece[] = [];
const idCount = new Map<string, number>();
const multiCounter = new Map<string, number>();

// Benachbarte Flächen gleicher Art zu größeren Feldern zusammenfassen: Grenzen bleiben nur an Straßen und beim Wechsel der Art.
const mergeIn = candidates.filter((c) => inBoundary(...centroid(c.poly.ring)));
const outside = candidates.filter((c) => !inBoundary(...centroid(c.poly.ring)));
const merged = mergeAdjacent(
  mergeIn.map((c) => ({ id: c.id, kind: c.kind, poly: c.poly, ha: polyAreaM2(c.poly) / 10000, fromMulti: c.fromMulti })),
  {
    // Straßen, Gewässer und Bahn trennen Felder; Feldwege (track) und Pfade nicht
    barriers: [
      ...roads.filter((r) => r.cls === 'major' || r.cls === 'minor' || r.cls === 'service').map((r) => r.pts),
      ...waterways.filter((w) => w.cls === 'river').map((w) => w.pts),
      ...railways.map((r) => r.pts),
    ],
    maxHa: MERGE_MAX_HA,
  },
);
const meanHa = (l: { ha: number }[]) => (l.reduce((s, x) => s + x.ha, 0) / Math.max(1, l.length)).toFixed(1);
console.log(`Flächen vor dem Zusammenfassen: ${mergeIn.length} (Ø ${meanHa(mergeIn.map((c) => ({ ha: polyAreaM2(c.poly) / 10000 })))} ha), danach: ${merged.length} (Ø ${meanHa(merged)} ha)`);
const finalCands: Cand[] = [...outside];
for (const m of merged) for (const poly of m.poly) finalCands.push({ id: m.id, kind: m.kind as FieldKind, poly, fromMulti: m.fromMulti });

for (const c of finalCands) {
  const [cx, cy] = centroid(c.poly.ring);
  const addArea = (poly: Poly) => {
    const a: MapData['areas'][number] = { kind: AREA_KIND_OF_FIELD[c.kind], ring: poly.ring };
    if (poly.holes.length) a.holes = poly.holes;
    areas.push(a);
  };
  if (!inBoundary(cx, cy)) { addArea(c.poly); continue; }
  const ha0 = polyAreaM2(c.poly) / 10000;
  const parts = ha0 > MAX_HA ? slice(c.poly) : [c.poly];
  const needSuffix = c.fromMulti || parts.length > 1;
  for (const part of parts) {
    const ha = polyAreaM2(part) / 10000;
    if (part.ring.length < 6 || ha <= 0) continue;
    if (ha < MIN_HA) { addArea(part); continue; }
    let id = c.id;
    if (needSuffix) {
      const n = (multiCounter.get(c.id) ?? 0) + 1;
      multiCounter.set(c.id, n);
      id = `${c.id}-${n}`;
    }
    const dup = idCount.get(id) ?? 0;
    idCount.set(id, dup + 1);
    if (dup > 0) id = `${id}~${dup}`;
    const [pcx, pcy] = centroid(part.ring);
    pieces.push({ id, kind: c.kind, poly: part, ha, cx: pcx, cy: pcy });
  }
}

function accessNode(ring: Ring): number {
  let best = Infinity, bestNode = -1;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = ring[2 * i]!, ay = ring[2 * i + 1]!, bx = ring[2 * j]!, by = ring[2 * j + 1]!;
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(len / 25));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const nn = rg.nearestNode(x, y);
      const d = Math.hypot(rg.nodeX(nn) - x, rg.nodeY(nn) - y);
      if (d < best) { best = d; bestNode = nn; }
    }
  }
  return bestNode;
}

const fields: FieldDef[] = [];
for (const kind of ['acker', 'wiese', 'wald'] as FieldKind[]) {
  const label = kind === 'acker' ? 'Acker' : kind === 'wiese' ? 'Wiese' : 'Wald';
  const list = pieces.filter((p) => p.kind === kind).sort((a, b) => Math.hypot(a.cx - vx, a.cy - vy) - Math.hypot(b.cx - vx, b.cy - vy));
  list.forEach((p, i) => {
    const def: FieldDef = {
      id: p.id, kind, name: `${label} Nr. ${i + 1}`, ring: p.poly.ring,
      areaHa: Math.round(p.ha * 100) / 100, cx: r1(p.cx), cy: r1(p.cy), bbox: bboxOf(p.poly.ring), node: accessNode(p.poly.ring),
    };
    const street = nearestStreet(p.cx, p.cy);
    if (street) def.street = street;
    if (p.poly.holes.length) def.holes = p.poly.holes;
    fields.push(def);
  });
}

// ---------- Orte ----------
const places: MapData['places'] = [];
for (const f of features) {
  const p = f.properties ?? {};
  if (f.geometry.type !== 'Point' || !p.place || !p.name) continue;
  places.push({ name: p.name, kind: p.place, x: r1(px(f.geometry.coordinates[0])), y: r1(py(f.geometry.coordinates[1])) });
}

// ---------- Höfe ----------
// Pro Dorf und Weiler in der Gemeinde ein echter Bauernhof (OSM-Fläche der Hofstelle oder des Hofgebäudes).
// Durch Adresse belegt: Maisach (bio-hirschvogel.de), Frauenberg (biohof-leonbacher.de), Fußberg (hofladen-widmann.de), Malching (dinkelhof.de),
// Rottbach (pflueckspass.de), Germerswang (Betreiber in OSM). Sonst die Hofstelle (landuse=farmyard) am Ort; Deisenhofen und Diepoltshofen
// haben keine, dort das größte landwirtschaftliche Gebäude (building=farm_auxiliary). In Fußbergmoos gibt es keinen Hof, die nächste
// Hofstelle ohne eigenen Eintrag im Spiel liegt an der Neusiedlerstraße.
const HOF_SITES: Record<string, string> = {
  Maisach: 'way/786195936',
  Deisenhofen: 'way/222371271',
  Diepoltshofen: 'way/37593334',
  Frauenberg: 'way/37558736',
  Fußberg: 'way/89403523',
  Fußbergmoos: 'way/24701550',
  Galgen: 'way/24348371',
  Germerswang: 'way/1005896882',
  Gernlinden: 'way/75748573',
  Malching: 'way/389051716',
  Oberlappach: 'way/94807275',
  Obermalching: 'way/24348352',
  Prack: 'way/24538798',
  Rottbach: 'way/222738463',
  Stefansberg: 'way/30670277',
  Überacker: 'way/93704056',
  Weiherhaus: 'way/93704065',
  Zötzelhofen: 'way/24538794',
};
const slug = (n: string) => n.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ackerStart = fields.filter((f) => f.kind === 'acker' && f.areaHa >= 2 && f.areaHa <= 12);
const hoefe: HofDef[] = [];
const hofPlaces = places
  .filter((p) => (p.kind === 'village' || p.kind === 'hamlet') && boundary.some((r) => pip(r, p.x, p.y)))
  .sort((a, b) => (a.name === 'Maisach' ? -1 : b.name === 'Maisach' ? 1 : a.name.localeCompare(b.name, 'de')));
for (const p of hofPlaces) {
  const site = features.find((f) => String(f.id) === HOF_SITES[p.name]);
  if (!site) throw new Error(`Kein Bauernhof für ${p.name} (${HOF_SITES[p.name] ?? 'nicht in HOF_SITES'})`);
  const { ring } = polysOf(site.geometry)[0]!;
  const [x, y] = centroid(ring);
  const node = rg.nearestNode(x, y);
  const toRoad = Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y);
  if (toRoad > 150) throw new Error(`Hof ${p.name}: ${Math.round(toRoad)} m bis zur nächsten Straße`);
  hoefe.push({ id: slug(p.name), place: p.name, ring, x: r1(x), y: r1(y), node, startFieldIds: ['', ''] });
  console.log(`Hof ${p.name}: ${Math.round(Math.hypot(x - p.x, y - p.y))} m vom Ortskern, ${Math.round(toRoad)} m zur Straße`);
}
// Startäcker: jeder gehört nur zu einem Hof. Erst bekommt jeder Hof einen, dann jeder den zweiten; die kürzesten Wege zuerst.
const paare = hoefe
  .flatMap((h) => ackerStart.map((f) => ({ h, f, d: Math.hypot(f.cx - h.x, f.cy - h.y) })))
  .sort((a, b) => a.d - b.d);
const vergeben = new Set<string>();
for (const i of [0, 1]) {
  for (const { h, f, d } of paare) {
    if (h.startFieldIds[i] || vergeben.has(f.id)) continue;
    h.startFieldIds[i] = f.id;
    vergeben.add(f.id);
    console.log(`Hof ${h.place}: Startacker ${i + 1} mit ${f.areaHa} ha in ${Math.round(d)} m`);
  }
}
if (hoefe[0]?.place !== 'Maisach') throw new Error('Kein Hof in Maisach gefunden');

// ---------- Tankstellen ----------
// Adresse fehlt in OSM bei der BK-Tankstelle; laut Betreiberseite (benzin-kontor.de/BK/maisach): Hauptstraße 9, 82216 Maisach.
const STATION_ADDRESS_FALLBACK: Record<string, string> = { 'node/339285325': 'Hauptstraße 9, 82216 Maisach' };
const stations: MapData['stations'] = [];
for (const f of features) {
  const p = f.properties ?? {};
  if (f.geometry.type !== 'Point' || p.amenity !== 'fuel') continue;
  const x = px(f.geometry.coordinates[0]), y = py(f.geometry.coordinates[1]);
  const street = p['addr:street'] ? `${p['addr:street']} ${p['addr:housenumber'] ?? ''}`.trim() + `, ${p['addr:postcode'] ?? ''} ${p['addr:city'] ?? ''}`.replace(/^, $/, '') : '';
  stations.push({
    id: String(f.id),
    name: p.brand ?? p.name ?? 'Tankstelle',
    address: STATION_ADDRESS_FALLBACK[String(f.id)] ?? street.trim(),
    x: r1(x), y: r1(y), node: rg.nearestNode(x, y),
  });
}
if (stations.length !== 3) throw new Error(`Erwartet 3 Tankstellen, gefunden: ${stations.length}`);
stations.forEach((s) => console.log(`Tankstelle ${s.name}: ${s.address} (${s.x}, ${s.y}), Knoten ${s.node}`));

// ---------- Biogasanlagen ----------
// In OSM nicht erfasst. Standorte laut Marktstammdatenregister (Bundesnetzagentur, Datenlizenz Deutschland – Namensnennung 2.0):
// - „Schwarz Biogas GbR“, Zötzelhofen 5, 82216 Maisach, BHKW-Standort 48,2576 N / 11,2573 E
// - „Leonbacher Bioenergie“ in Frauenberg (Gemeinde Maisach), Standort 48,228699 N / 11,238017 E (Angabe des Spielers, Register: 48,2290 / 11,2385)
const BIOGAS_SITES = [
  { id: 'zoetzelhofen', label: 'Biogasanlage Zötzelhofen', name: 'Schwarz Biogas GbR', address: 'Zötzelhofen 5, 82216 Maisach', lat: 48.2576, lon: 11.2573 },
  { id: 'frauenberg', label: 'Biogasanlage Frauenberg', name: 'Leonbacher Bioenergie', address: 'Frauenberg, 82216 Maisach', lat: 48.228699, lon: 11.238017 },
];
const biogas: MapData['abnehmer'] = BIOGAS_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  console.log(`${s.label}: ${s.name}, ${s.address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: 'biogas' as const, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node };
});

// ---------- Brauerei und Bäckereien ----------
// Brauerei Maisach GmbH, Hauptstraße 24 (OSM way/218364722, craft=brewery; Lage deckt sich mit den Angaben auf brauerei-maisach.de).
// Bäckereien (shop=bakery) und Gaststätten (amenity=restaurant, ohne Bars): OSM-Knoten in der Gemeinde (Overpass-Abfrage, Dezember 2026);
// sie stehen im Abruf der Kartenebene nicht, deshalb fest hier. Fehlt in OSM die Adresse, steht der nächste Ortsname.
const SHOP_SITES = [
  { id: 'brauerei-maisach', kind: 'brauerei' as const, label: 'Brauerei Maisach', name: 'Brauerei Maisach GmbH', address: 'Hauptstraße 24, 82216 Maisach', lat: 48.216837, lon: 11.263121 },
  { id: 'wimmer', kind: 'baeckerei' as const, label: 'Bäckerei Wimmer', name: 'Wimmer', address: 'Estinger Straße 2, 82216 Maisach', lat: 48.2169444, lon: 11.2644528 },
  { id: 'dafner', kind: 'baeckerei' as const, label: 'Café Dafner', name: 'Café Dafner', lat: 48.2151586, lon: 11.2576038 },
  { id: 'fischer', kind: 'baeckerei' as const, label: 'Bäckerei Fischer', name: 'Fischer', lat: 48.242415, lon: 11.2749662 },
  { id: 'ihle', kind: 'baeckerei' as const, label: 'Bäckerei Ihle', name: 'Ihle', lat: 48.2143493, lon: 11.2692375 },
  { id: 'boemmel', kind: 'baeckerei' as const, label: 'Bäckerei Bömmel', name: 'Bäckerei Bömmel', address: 'Brucker Straße 3, 82216 Maisach', lat: 48.2114625, lon: 11.2972604 },
  { id: 'wuensche', kind: 'baeckerei' as const, label: 'Backstube Wünsche', name: 'Backstube Wünsche', address: 'Bahnhofstraße 10, 82216 Maisach', lat: 48.2159107, lon: 11.2584215 },
  { id: 'heinzinger', kind: 'gaststaette' as const, label: 'Gasthof Heinzinger', name: 'Gasthof Heinzinger', address: 'Weiherhauser Straße 1, 82216 Maisach', lat: 48.25095, lon: 11.24607 },
  { id: 'gruenblick', kind: 'gaststaette' as const, label: 'Grünblick', name: 'Grünblick', lat: 48.24767, lon: 11.26003 },
  { id: 'widmann', kind: 'gaststaette' as const, label: 'Landgasthof Widmann', name: 'Landgasthof Widmann', address: 'Bergstraße 4, 82216 Maisach', lat: 48.24234, lon: 11.27377 },
  { id: 'moesl', kind: 'gaststaette' as const, label: 'Mösl', name: 'Mösl', address: 'Luitpoldstraße 8, 82216 Maisach', lat: 48.22223, lon: 11.22211 },
  { id: 'triplico', kind: 'gaststaette' as const, label: 'Triplico', name: 'Triplico', address: 'Alte Brucker Straße 3, 82216 Maisach', lat: 48.21348, lon: 11.258 },
  { id: 'salerno', kind: 'gaststaette' as const, label: 'Salerno', name: 'Salerno', address: 'Graf-Toerring-Straße 18, 82216 Maisach', lat: 48.2123, lon: 11.29284 },
  { id: 'golden-india', kind: 'gaststaette' as const, label: 'Golden India', name: 'Golden India', lat: 48.21737, lon: 11.26152 },
  { id: 'olympia', kind: 'gaststaette' as const, label: 'Sportgaststätte Olympia', name: 'Sportgaststätte „Olympia“', address: 'Alte Brucker Straße 18, 82216 Maisach', lat: 48.21087, lon: 11.25656 },
  { id: 'angerwirt', kind: 'gaststaette' as const, label: 'Angerwirt', name: 'Angerwirt', lat: 48.21272, lon: 11.21745 },
  { id: 'braeustueberl', kind: 'gaststaette' as const, label: 'Bräustüberl Maisach', name: 'Bräustüberl Maisach', address: 'Hauptstraße 24, 82216 Maisach', lat: 48.21706, lon: 11.26351 },
  { id: 'pizza-fantasia', kind: 'gaststaette' as const, label: 'Pizza Fantasia', name: 'Pizza Fantasia', lat: 48.23661, lon: 11.27499 },
  { id: 'osteria-marianna', kind: 'gaststaette' as const, label: 'Osteria Marianna', name: 'Osteria Marianna', address: 'Kirchenstraße 5, 82216 Maisach', lat: 48.21769, lon: 11.2586 },
  { id: 'bei-loren', kind: 'gaststaette' as const, label: 'Bei Loren', name: 'Bei Loren', address: 'Sportstraße 1, 82216 Maisach', lat: 48.22072, lon: 11.30102 },
  { id: 'piazza-uno', kind: 'gaststaette' as const, label: 'Piazza uno', name: 'Pi[a]zza uno', lat: 48.21236, lon: 11.28251 },
  { id: 'pizza-2000', kind: 'gaststaette' as const, label: 'Pizza 2000', name: 'Pizza 2000', address: 'Aufkirchner Straße 24b, 82216 Maisach', lat: 48.21564, lon: 11.254 },
] satisfies { id: string; kind: 'brauerei' | 'baeckerei' | 'gaststaette'; label: string; name: string; address?: string; lat: number; lon: number }[];
const shops: MapData['abnehmer'] = SHOP_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  const near = places.filter((p) => p.kind === 'village' || p.kind === 'hamlet').sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  const address = ('address' in s ? s.address : undefined) ?? `82216 ${near?.name ?? 'Maisach'}`;
  console.log(`${s.label}: ${address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: s.kind, label: s.label, name: s.name, address, x: r1(x), y: r1(y), node };
});

// ---------- Holzbetriebe ----------
// Adressen laut Firmenseiten und Branchenverzeichnissen (unternehmensauskunft.com, goettler-holzhandlung.de, holzwerk-maedler.de),
// Positionen aus OpenStreetMap: way/222630691 (Deisenhofen 12), node/1700548712 (Weiler Prack), way/8111078 (Merianstraße; die Hausnummer fehlt
// in OSM). Die Schreinerei Schedlbauer liegt laut Nutzer in der Sonnenstraße (Adresse: nächste Hausnummer in OSM, 6 m entfernt);
// node/8014748410 in der Aufkirchner Straße ist ihr Ladengeschäft.
const HOLZ_SITES = [
  { id: 'walch', label: 'Holzwerk Walch', name: 'Holzwerk Walch', address: 'Deisenhofen 12, 82216 Maisach', produkt: 'brennholz' as const, lat: 48.2525219, lon: 11.2279514 },
  { id: 'goettler', label: 'Holzhandlung Göttler', name: 'Göttler Holzhandlung – Holzmontage', address: 'Prack 2, 82216 Maisach', produkt: 'brennholz' as const, lat: 48.2683434, lon: 11.2394682 },
  { id: 'schedlbauer', label: 'Schreinerei Schedlbauer', name: 'Schreinerei Erwin Schedlbauer', address: 'Sonnenstraße 1, 82216 Maisach', produkt: 'moebel' as const, lat: 48.213724906078376, lon: 11.259417757079872 },
  { id: 'maedler', label: 'Holzwerk Maedler', name: 'Holzwerk Thomas Maedler', address: 'Merianstraße 7b, 82216 Gernlinden', produkt: 'moebel' as const, lat: 48.2115073, lon: 11.2994987 },
];
const holz: MapData['abnehmer'] = HOLZ_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  console.log(`${s.label}: ${s.name}, ${s.address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: 'holzbetrieb' as const, produkt: s.produkt, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node };
});

// ---------- Gemüsehöfe ----------
// Adressen laut den Websites der Höfe und dem Einkaufsführer des Landkreises (hofladen-ffb.de, schlammerl-hof.de),
// Positionen aus OpenStreetMap: node/2285721432 (Überackerstraße 3), node/7140257453 (Schlammerl Hof).
const GEMUESE_SITES = [
  { id: 'bichi', label: 'Bichis Hofladen', name: 'Bichis Hofladen', address: 'Überackerstraße 3, 82216 Maisach', lat: 48.2180196, lon: 11.2645134 },
  { id: 'schlammerl', label: 'Schlammerlhof', name: 'Schlammerlhof', address: 'Estinger Straße 25, 82216 Maisach', lat: 48.2168533, lon: 11.2716488 },
];
const gemuese: MapData['abnehmer'] = GEMUESE_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  console.log(`${s.label}: ${s.address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: 'gemuesehof' as const, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node };
});

// ---------- Obsthöfe ----------
// Obstflächen aus OpenStreetMap (landuse=orchard, Mittelpunkte): way/30688219, way/114283358, way/114283351;
// Adressen laut erdbeeren-wolf.de und pflueckspass.de (Kontaktadresse beider Gärten).
const OBST_SITES = [
  { id: 'apfelfeld', label: 'Apfelfeld Frauenberg', name: 'Familie Wolf – Spargel, Erdbeeren, Äpfel', address: 'Weinbergstraße, 82216 Maisach', obst: 'aepfel' as const, lat: 48.22472, lon: 11.23533 },
  { id: 'kirschgarten', label: 'Kirschgarten Rottbach', name: 'Pflückspass', address: 'Lappacher Straße 8, 82216 Rottbach', obst: 'kirschen' as const, lat: 48.24768, lon: 11.25575 },
  { id: 'blaubeergarten', label: 'Blaubeergarten Rottbach', name: 'Pflückspass', address: 'Lappacher Straße 8, 82216 Rottbach', obst: 'blaubeeren' as const, lat: 48.24674, lon: 11.2587 },
];
const obst: MapData['abnehmer'] = OBST_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  console.log(`${s.label}: ${s.name}, ${s.address} (${r1(x)}, ${r1(y)})`);
  return { id: s.id, kind: 'obsthof' as const, obst: s.obst, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node: rg.nearestNode(x, y) };
});

// ---------- Getränkemarkt und Supermärkte ----------
// Adressen laut rewe.de, orterer.de und Filialverzeichnissen (kaufda.de, meinprospekt.de), Positionen aus OpenStreetMap: node/339339188 (Orterer),
// node/5603583021 (Edeka, 45 m nach Norden gerückt: Im selben Haus ist die Backstube Wünsche), node/1864351474 (Rewe), node/8695317570 (Aldi Süd),
// way/113819006 (Lidl), node/2520365854 (Netto City).
const MARKT_SITES = [
  { id: 'orterer', kind: 'getraenkemarkt' as const, label: 'Getränkemarkt Orterer', name: 'Orterer Getränkemarkt', address: 'Estinger Straße 1, 82216 Maisach', lat: 48.2173188, lon: 11.2651998 },
  { id: 'edeka', kind: 'supermarkt' as const, label: 'Edeka', name: 'Edeka', address: 'Bahnhofstraße 10, 82216 Maisach', lat: 48.216355, lon: 11.258531 },
  { id: 'rewe', kind: 'supermarkt' as const, label: 'Rewe', name: 'Rewe', address: 'Am Straßerwinkel 4, 82216 Maisach', lat: 48.2142176, lon: 11.2697607 },
  { id: 'aldi', kind: 'supermarkt' as const, label: 'Aldi Süd', name: 'Aldi Süd', address: 'Am Straßerwinkel 4, 82216 Maisach', lat: 48.2147516, lon: 11.2702386 },
  { id: 'lidl', kind: 'supermarkt' as const, label: 'Lidl', name: 'Lidl', address: 'Maisacher Straße 61, 82216 Gernlinden', lat: 48.2122965, lon: 11.2831852 },
  { id: 'netto', kind: 'supermarkt' as const, label: 'Netto City', name: 'Netto City', address: 'Brucker Straße 2c, 82216 Gernlinden', lat: 48.2115042, lon: 11.2967606 },
];
const maerkte: MapData['abnehmer'] = MARKT_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  console.log(`${s.label}: ${s.address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: s.kind, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node };
});

// ---------- Pferdehöfe ----------
// Adressen laut den Websites der Betriebe (psv-gut-gernlinden.de, walleshauser.com, reitstall-maisach.de, reitstall-reil.de, reitschule-lederer.de),
// Positionen aus OpenStreetMap: way/172062705 (Gut Gernlinden 1), way/614481896 (Islandpferdehof), node/2294758651 (Mühlfeldstraße 45;
// 45b fehlt in OSM), node/2156386936 (Palsweiser Straße 53), node/10984484154 (Reitschule Lederer).
const PFERDE_SITES = [
  { id: 'gut-gernlinden', label: 'Reitanlage Gut Gernlinden', name: 'Pferdesportverein Gut Gernlinden e. V.', address: 'Gut Gernlinden 1, 82216 Gernlinden', lat: 48.2153028, lon: 11.3016135 },
  { id: 'walleshauser', label: 'Islandpferdehof Walleshauser', name: 'Islandpferdehof Walleshauser', address: 'Pfarrer-Dippel-Straße 1, 82216 Malching', lat: 48.2103097, lon: 11.223754 },
  { id: 'reitstall-maisach', label: 'Reitstall Maisach', name: 'Reitstall Maisach', address: 'Mühlfeldstraße 45b, 82216 Maisach', lat: 48.2235432, lon: 11.2616731 },
  { id: 'reil', label: 'Reitstall Reil', name: 'Reitstall Reil', address: 'Palsweiser Straße 53, 82216 Gernlinden', lat: 48.2299884, lon: 11.3220091 },
  { id: 'lederer', label: 'Reitschule Lederer', name: 'Reitschule Lederer', address: 'Kirchbergstraße 2, 82216 Stefansberg', lat: 48.233208, lon: 11.2218449 },
];
const pferde: MapData['abnehmer'] = PFERDE_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  console.log(`${s.label}: ${s.name}, ${s.address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: 'pferdehof' as const, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node };
});
// ---------- Viehzucht und Metzger ----------
// Belege je Eintrag:
// leonbacher: biohof-leonbacher.de; die Hausnummer fehlt in OSM, daher der Stall way/1186326881 neben der Biogasanlage Leonbacher.
// widmann-vieh, widmann-metzgerei: hofladen-widmann.de; way/222381163 und way/222381142.
// hartl: kreisbote.de, 15.01.2016 (119 Milchkühe, neuer Stall 2014), firmenwissen.de (Adresse); way/222381146.
// strauss: Erlebnisbauernhof-Verzeichnis des StMELF (Schwerpunkt Milchvieh); Stall way/228504776, 49 m nach Norden gerückt (dort liegt
// schon der wählbare Hof Germerswang).
// muellerhof: regionales-bayern.de (Schweinezucht: 25 Mutterschweine, rund 500 Ferkel und Mastschweine); Lage laut hofladen-karte.de.
// braumiller: braumiller-hof.de; node/2506071936 (heißt dort noch Metzgerei Dunkel).
// haeuserer: da-häuserer.de; node/7177209474, 38 m nach Norden gerückt (im selben Haus ist die Bäckerei Bömmel).
const FLEISCH_SITES = [
  { id: 'leonbacher', kind: 'viehzucht' as const, label: 'Biohof Leonbacher', name: 'Biohof Leonbacher', address: 'Kirchfeldstraße 18, 82216 Maisach', lat: 48.2283232, lon: 11.2389607 },
  { id: 'widmann-vieh', kind: 'viehzucht' as const, label: 'Viehhof Widmann', name: 'Familie Widmann – Mutterkuhhaltung', address: 'Fußberg 4, 82216 Maisach', lat: 48.2470947, lon: 11.2898542 },
  { id: 'hartl', kind: 'viehzucht' as const, label: 'Milchhof Hartl', name: 'Andreas Hartl Landwirtschaft', address: 'Thal 1, 82216 Maisach', lat: 48.2501384, lon: 11.299069 },
  { id: 'strauss', kind: 'viehzucht' as const, label: 'Bauernhof Strauß', name: 'Erlebnisbauernhof beim Strauß', address: 'Kohlstattstraße 1, 82216 Germerswang', lat: 48.22425, lon: 11.2192406 },
  { id: 'muellerhof', kind: 'viehzucht' as const, label: 'Müllerhof', name: 'Müllerhof – Johannes Müller', address: 'Mammendorfer Straße 4, 82216 Malching', lat: 48.21052, lon: 11.21255 },
  { id: 'braumiller', kind: 'metzger' as const, label: 'Hofmetzgerei Braumiller', name: 'Hofmetzgerei Braumiller', address: 'Hauptstraße 12, 82216 Maisach', lat: 48.2171591, lon: 11.260567 },
  { id: 'haeuserer', kind: 'metzger' as const, label: 'Metzgerei Häuserer', name: 'Metzgerei Häuserer', address: 'Brucker Straße 3, 82216 Gernlinden', lat: 48.2119, lon: 11.2973402 },
  { id: 'widmann-metzgerei', kind: 'metzger' as const, label: 'Metzgerei Widmann', name: 'Hofladen & Metzgerei Widmann', address: 'Fußberg 4, 82216 Maisach', lat: 48.2464364, lon: 11.2895017 },
];
const fleischer: MapData['abnehmer'] = FLEISCH_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const node = rg.nearestNode(x, y);
  console.log(`${s.label}: ${s.address} (${r1(x)}, ${r1(y)}), Knoten ${node}, Abstand zum Knoten ${Math.round(Math.hypot(rg.nodeX(node) - x, rg.nodeY(node) - y))} m`);
  return { id: s.id, kind: s.kind, label: s.label, name: s.name, address: s.address, x: r1(x), y: r1(y), node };
});

const abnehmer: MapData['abnehmer'] = [...biogas, ...shops, ...holz, ...pferde, ...gemuese, ...obst, ...maerkte, ...fleischer];

// ---------- Kraftwerke ----------
// Solarparks und Windkraftanlage laut OpenStreetMap (power=plant / power=generator, Overpass-Abfrage Dezember 2026); das Marktstammdatenregister
// der Bundesnetzagentur veröffentlicht keine Koordinaten. Die Leistung der Solarparks schätzt die Fläche (ca. 0,9 MWp je ha), Solarpark Malching
// und die Windkraftanlage Malching haben in OSM eine Leistungsangabe (4733 kWp, 3050 kW). Im Spiel sind die Anlagen auf 1/150 verkleinert.
const ENERGIE_SCALE = 150;
const KRAFTWERK_SITES = [
  { id: 'solar-west-1', kind: 'solar' as const, label: 'Solarfeld Maisach West I', name: 'Solarpark Maisach-West (OSM way/1576318413)', realKw: 1710, lat: 48.21795, lon: 11.24221 },
  { id: 'solar-west-3', kind: 'solar' as const, label: 'Solarfeld Maisach West II', name: 'Solarpark Maisach-West (OSM way/1576318415)', realKw: 1520, lat: 48.21565, lon: 11.23886 },
  { id: 'solar-west-2', kind: 'solar' as const, label: 'Solarpark Maisach West', name: 'Solarpark Maisach-West (OSM way/1576318425)', realKw: 4980, lat: 48.21767, lon: 11.23949 },
  { id: 'solar-malching', kind: 'solar' as const, label: 'Solarpark Malching', name: 'Solarpark Malching (OSM way/39538623)', realKw: 4733, lat: 48.20692, lon: 11.21696 },
  { id: 'wind-malching', kind: 'wind' as const, label: 'Windkraftwerk Malching', name: 'Windkraftanlage Malching (OSM node/4716315752)', realKw: 3050, lat: 48.1979784, lon: 11.190056 },
];
const kraftwerke: MapData['kraftwerke'] = KRAFTWERK_SITES.map((s) => {
  const x = px(s.lon), y = py(s.lat);
  const kw = Math.max(1, Math.round(s.realKw / ENERGIE_SCALE));
  console.log(`${s.label}: ${kw} kW (${r1(x)}, ${r1(y)})`);
  return { id: s.id, kind: s.kind, label: s.label, name: s.name, kw, x: r1(x), y: r1(y) };
});

// ---------- Rathaus ----------
// OSM-Knoten 339339768 (amenity=townhall, „Rathaus Maisach“), Gebäude Way 77182688; liegt nicht im Overpass-Abruf und steht deshalb fest hier.
const townhall: MapData['townhall'] = {
  name: 'Rathaus Maisach', address: 'Schulstraße 1, 82216 Maisach',
  x: r1(px(11.2577712)), y: r1(py(48.21705)),
};
console.log(`${townhall.name}: ${townhall.address} (${townhall.x}, ${townhall.y})`);

const map: MapData = {
  version: 1, origin: { lat: lat0, lon: lon0 }, bounds, boundary, areas, buildings, roads, waterways, railways, places, stations, abnehmer, kraftwerke, townhall,
  fields, graph, hoefe,
};

const count = (k: FieldKind) => fields.filter((f) => f.kind === k).length;
if (fields.length < 250) throw new Error(`Nur ${fields.length} Felder (<250)`);
mkdirSync('public/map', { recursive: true });
writeFileSync('public/map/maisach.json', JSON.stringify(map));
const size = statSync('public/map/maisach.json').size;
console.log(`Felder: ${fields.length} (Acker ${count('acker')}, Wiese ${count('wiese')}, Wald ${count('wald')})`);
console.log(`Areas ${areas.length}, Gebäude ${buildings.length}, Straßen ${roads.length}, Gewässer ${waterways.length}, Orte ${places.length}`);
console.log(`Graph: ${NN} Knoten, ${graph.edges.length / 2} Kanten; Datei ${(size / 1e6).toFixed(2)} MB`);
console.log(`Höfe: ${hoefe.length}`);
