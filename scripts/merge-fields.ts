// Fasst benachbarte Flurstücke gleicher Art (Acker, Wiese, Wald) zu größeren Feldern zusammen.
// Zusammengefasst wird nur, wenn sich die Ränder über eine gewisse Länge berühren und nicht entlang einer Straße verlaufen.
import polygonClipping from 'polygon-clipping';

type Ring = number[]; // [x0,y0,x1,y1,…] in Metern
export interface Poly { ring: Ring; holes: Ring[] }
export interface Item { id: string; kind: string; poly: Poly; ha: number; fromMulti: boolean }
export interface Merged { id: string; kind: string; poly: Poly[]; ha: number; fromMulti: boolean; members: number }

const EPS_ADJ = 16; // so schmal darf der Streifen (Feldweg, Graben, Zeichenungenauigkeit) zwischen zwei Flächen höchstens sein, damit sie zusammengefasst werden
const SAMPLE_STEP = 4; // m Abstand der Stichproben entlang des Randes
const MIN_SHARED_M = 8; // so lang muss die gemeinsame Grenze mindestens sein
const ROAD_NEAR_M = 7; // so nah an einer Straße zählt ein Randpunkt als „an der Straße“
const MIN_HOLE_M2 = 400;
const r1 = (v: number) => Math.round(v * 10) / 10;

type Seg = [number, number, number, number];
const ringSegs = (r: Ring, out: Seg[]): void => {
  const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    out.push([r[2 * i]!, r[2 * i + 1]!, r[2 * j]!, r[2 * j + 1]!]);
  }
};
const polySegs = (p: Poly): Seg[] => {
  const out: Seg[] = [];
  ringSegs(p.ring, out);
  for (const h of p.holes) ringSegs(h, out);
  return out;
};
function segDist2(px: number, py: number, s: Seg): number {
  const [ax, ay, bx, by] = s;
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  const qx = ax + t * dx - px, qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}
function bboxOf(r: Ring): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < r.length; i += 2) {
    a = Math.min(a, r[i]!); c = Math.max(c, r[i]!);
    b = Math.min(b, r[i + 1]!); d = Math.max(d, r[i + 1]!);
  }
  return [a, b, c, d];
}
function inRing(r: Ring, x: number, y: number): boolean {
  let inside = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Stichproben entlang aller Ränder eines Polygons. */
function samples(p: Poly): [number, number][] {
  const out: [number, number][] = [];
  for (const s of polySegs(p)) {
    const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
    const n = Math.max(1, Math.ceil(len / SAMPLE_STEP));
    for (let k = 0; k < n; k++) out.push([s[0] + ((s[2] - s[0]) * k) / n, s[1] + ((s[3] - s[1]) * k) / n]);
  }
  return out;
}

class SegGrid {
  private cells = new Map<number, Seg[]>();
  constructor(private cell: number) {}
  private key(cx: number, cy: number): number { return cx * 100003 + cy; }
  add(s: Seg): void {
    const x0 = Math.floor(Math.min(s[0], s[2]) / this.cell), x1 = Math.floor(Math.max(s[0], s[2]) / this.cell);
    const y0 = Math.floor(Math.min(s[1], s[3]) / this.cell), y1 = Math.floor(Math.max(s[1], s[3]) / this.cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = this.key(x, y);
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(s);
    }
  }
  near(x: number, y: number, d: number): boolean {
    const d2 = d * d;
    const x0 = Math.floor((x - d) / this.cell), x1 = Math.floor((x + d) / this.cell);
    const y0 = Math.floor((y - d) / this.cell), y1 = Math.floor((y + d) / this.cell);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const c = this.cells.get(this.key(cx, cy));
      if (c) for (const s of c) if (segDist2(x, y, s) <= d2) return true;
    }
    return false;
  }
}

const toPC = (p: Poly): any => {
  const close = (r: Ring) => {
    const out: [number, number][] = [];
    for (let i = 0; i < r.length; i += 2) out.push([r[i]!, r[i + 1]!]);
    out.push([r[0]!, r[1]!]);
    return out;
  };
  return [close(p.ring), ...p.holes.map(close)];
};
const fromPC = (mp: any): Poly[] => {
  const flat = (r: [number, number][]): Ring => {
    const out: number[] = [];
    for (let i = 0; i < r.length - 1; i++) out.push(r1(r[i]![0]), r1(r[i]![1]));
    return out;
  };
  return mp.map((p: any) => ({ ring: flat(p[0]), holes: p.slice(1).map(flat) }));
};
const ringArea2 = (r: Ring): number => {
  let a = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += r[2 * i]! * r[2 * j + 1]! - r[2 * j]! * r[2 * i + 1]!;
  }
  return Math.abs(a) / 2;
};

/** Dreiecke, die den schmalen Streifen zwischen dem Rand von `a` und dem Rand von `b` füllen. */
function bridgeTriangles(a: Poly, b: Seg[]): Poly[] {
  const out: Poly[] = [];
  const nearest = (x: number, y: number): [number, number] | null => {
    let best = EPS_ADJ * EPS_ADJ, bx = 0, by = 0, found = false;
    for (const [ax, ay, cx, cy] of b) {
      const dx = cx - ax, dy = cy - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const qx = ax + t * dx, qy = ay + t * dy;
      const d2 = (qx - x) ** 2 + (qy - y) ** 2;
      if (d2 <= best) { best = d2; bx = qx; by = qy; found = true; }
    }
    return found ? [bx, by] : null;
  };
  const tri = (p: [number, number], q: [number, number], r: [number, number]) => {
    const area = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
    if (area > 0.05) out.push({ ring: [r1(p[0]), r1(p[1]), r1(q[0]), r1(q[1]), r1(r[0]), r1(r[1])], holes: [] });
  };
  for (const ring of [a.ring, ...a.holes]) {
    let prev: { a: [number, number]; b: [number, number] } | null = null;
    const n = ring.length / 2;
    for (let e = 0; e < n; e++) {
      const f = (e + 1) % n;
      const ax = ring[2 * e]!, ay = ring[2 * e + 1]!, cx = ring[2 * f]!, cy = ring[2 * f + 1]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(cx - ax, cy - ay) / SAMPLE_STEP));
      for (let k = 0; k <= steps; k++) {
        const x = ax + ((cx - ax) * k) / steps, y = ay + ((cy - ay) * k) / steps;
        const q = nearest(x, y);
        const cur: { a: [number, number]; b: [number, number] } | null = q ? { a: [x, y], b: q } : null;
        if (prev && cur && Math.hypot(prev.b[0] - cur.b[0], prev.b[1] - cur.b[1]) <= 3 * SAMPLE_STEP + EPS_ADJ) {
          tri(prev.a, prev.b, cur.b);
          tri(prev.a, cur.b, cur.a);
        }
        prev = cur;
      }
    }
  }
  return out;
}

/** Mehrere Polygone samt Brücken über schmale Streifen zu einem Feld vereinigen. */
function unionBridged(members: Poly[], bridges: Poly[]): Poly[] | null {
  try {
    const all = [...members, ...bridges];
    const res = polygonClipping.union(toPC(all[0]!), ...all.slice(1).map(toPC));
    let out = fromPC(res).map((p) => ({ ring: p.ring, holes: p.holes.filter((h) => ringArea2(h) >= MIN_HOLE_M2) }));
    // Splitter neben dem Hauptteil verwerfen
    const biggest = Math.max(...out.map((p) => ringArea2(p.ring)));
    out = out.filter((p) => ringArea2(p.ring) >= Math.min(biggest, 800));
    return out.length ? out : null;
  } catch {
    return null;
  }
}

export interface MergeOptions {
  /** Straßenlinien, an denen nie zusammengefasst wird. */
  barriers: Ring[];
  /** größte Fläche eines zusammengefassten Feldes in ha */
  maxHa: number;
}

export function mergeAdjacent(items: Item[], opt: MergeOptions): Merged[] {
  const roadGrid = new SegGrid(60);
  for (const line of opt.barriers) for (let i = 0; i + 3 < line.length; i += 2) roadGrid.add([line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!]);

  const segs = items.map((it) => polySegs(it.poly));
  const bbs = items.map((it) => bboxOf(it.poly.ring));
  const smp = items.map((it) => samples(it.poly));
  // Raster zur Suche überlappender Boxen, getrennt nach Art
  const cell = 400;
  const grid = new Map<string, number[]>();
  const keyOf = (kind: string, cx: number, cy: number) => `${kind}:${cx}:${cy}`;
  items.forEach((it, i) => {
    const [x0, y0, x1, y1] = bbs[i]!;
    for (let cx = Math.floor((x0 - EPS_ADJ) / cell); cx <= Math.floor((x1 + EPS_ADJ) / cell); cx++)
      for (let cy = Math.floor((y0 - EPS_ADJ) / cell); cy <= Math.floor((y1 + EPS_ADJ) / cell); cy++) {
        const k = keyOf(it.kind, cx, cy);
        let l = grid.get(k);
        if (!l) grid.set(k, (l = []));
        l.push(i);
      }
  });

  /** Länge des gemeinsamen Randes von i und j in m (nur der Teil, der nicht an einer Straße liegt), -1 wenn sie an einer Straße zusammenstoßen. */
  const sharedLength = (i: number, j: number): number => {
    const nearBoundary = (from: number, to: number): { n: number; road: number } => {
      const [x0, y0, x1, y1] = bbs[to]!;
      let n = 0, road = 0;
      for (const [x, y] of smp[from]!) {
        if (x < x0 - EPS_ADJ || x > x1 + EPS_ADJ || y < y0 - EPS_ADJ || y > y1 + EPS_ADJ) continue;
        let near = false;
        for (const s of segs[to]!) if (segDist2(x, y, s) <= EPS_ADJ * EPS_ADJ) { near = true; break; }
        // Überlappende Flächen (ein Polygon liegt teilweise im anderen) zählen ebenfalls als benachbart
        if (!near && inRing(items[to]!.poly.ring, x, y)) near = true;
        if (!near) continue;
        n++;
        if (roadGrid.near(x, y, ROAD_NEAR_M)) road++;
      }
      return { n, road };
    };
    const a = nearBoundary(i, j), b = nearBoundary(j, i);
    const len = Math.min(a.n, b.n) * SAMPLE_STEP;
    if (len < MIN_SHARED_M) return 0;
    const roadShare = (a.road + b.road) / Math.max(1, a.n + b.n);
    return roadShare >= 0.5 ? -1 : len;
  };

  const pairs: { i: number; j: number; len: number }[] = [];
  const seen = new Set<number>();
  const N = items.length;
  for (const list of grid.values()) {
    for (const i of list) {
      for (const j of list) {
        if (j <= i) continue;
        const key = i * N + j;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = bbs[i]!, b = bbs[j]!;
        if (a[0] > b[2] + EPS_ADJ || b[0] > a[2] + EPS_ADJ || a[1] > b[3] + EPS_ADJ || b[1] > a[3] + EPS_ADJ) continue;
        const len = sharedLength(i, j);
        if (len > 0) pairs.push({ i, j, len });
      }
    }
  }
  pairs.sort((p, q) => q.len - p.len);

  // Zusammenfassen: längste gemeinsame Grenzen zuerst, nie über die Höchstgröße hinaus
  const parent = items.map((_, i) => i);
  const area = items.map((it) => it.ha);
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]!]!; a = parent[a]!; } return a; };
  const joined: { i: number; j: number }[] = [];
  for (const p of pairs) {
    const a = find(p.i), b = find(p.j);
    if (a === b) { joined.push(p); continue; }
    if (area[a]! + area[b]! > opt.maxHa) continue;
    parent[b] = a;
    area[a]! += area[b]!;
    joined.push(p);
  }
  const groups = new Map<number, number[]>();
  items.forEach((_, i) => {
    const r = find(i);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = []));
    g.push(i);
  });

  const out: Merged[] = [];
  for (const members of groups.values()) {
    const biggest = members.reduce((m, i) => (items[i]!.ha > items[m]!.ha ? i : m), members[0]!);
    const head = items[biggest]!;
    if (members.length === 1) {
      out.push({ id: head.id, kind: head.kind, poly: [head.poly], ha: head.ha, fromMulti: head.fromMulti, members: 1 });
      continue;
    }
    const inGroup = new Set(members);
    const bridges: Poly[] = [];
    for (const p of joined) if (inGroup.has(p.i) && inGroup.has(p.j)) bridges.push(...bridgeTriangles(items[p.i]!.poly, segs[p.j]!));
    const u = unionBridged(members.map((i) => items[i]!.poly), bridges);
    if (!u) {
      for (const i of members) out.push({ id: items[i]!.id, kind: items[i]!.kind, poly: [items[i]!.poly], ha: items[i]!.ha, fromMulti: items[i]!.fromMulti, members: 1 });
      continue;
    }
    out.push({ id: head.id, kind: head.kind, poly: u, ha: members.reduce((s, i) => s + items[i]!.ha, 0), fromMulti: head.fromMulti || u.length > 1, members: members.length });
  }
  return out;
}
