// Straßengraph: CSR-Adjazenz, Raster-Index für nearestNode, A*-Wegfindung.

const CELL = 100; // m

class MinHeap {
  private pri: number[] = [];
  private val: number[] = [];
  get size(): number {
    return this.val.length;
  }
  push(p: number, v: number): void {
    const pri = this.pri;
    const val = this.val;
    let i = val.length;
    pri.push(p);
    val.push(v);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (pri[parent]! <= p) break;
      pri[i] = pri[parent]!;
      val[i] = val[parent]!;
      i = parent;
    }
    pri[i] = p;
    val[i] = v;
  }
  /** Entfernt das kleinste Element und liefert dessen Wert. */
  pop(): number {
    const pri = this.pri;
    const val = this.val;
    const top = val[0]!;
    const lp = pri.pop()!;
    const lv = val.pop()!;
    const n = val.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && pri[c + 1]! < pri[c]!) c++;
        if (pri[c]! >= lp) break;
        pri[i] = pri[c]!;
        val[i] = val[c]!;
        i = c;
      }
      pri[i] = lp;
      val[i] = lv;
    }
    return top;
  }
}

export class RoadGraph {
  readonly n: number;
  readonly coords: Float64Array;
  readonly offsets: Int32Array;
  readonly targets: Int32Array;
  readonly lengths: Float32Array;
  private grid = new Map<number, number[]>();
  private minCx = 0;
  private minCy = 0;
  private w = 1;
  private h = 1;

  constructor(graph: { nodes: number[]; edges: number[] }) {
    const n = graph.nodes.length / 2;
    this.n = n;
    this.coords = Float64Array.from(graph.nodes);
    const m = graph.edges.length / 2;
    const deg = new Int32Array(n + 1);
    for (let i = 0; i < m; i++) {
      deg[graph.edges[2 * i]!]!++;
      deg[graph.edges[2 * i + 1]!]!++;
    }
    this.offsets = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.offsets[i + 1] = this.offsets[i]! + deg[i]!;
    this.targets = new Int32Array(2 * m);
    this.lengths = new Float32Array(2 * m);
    const fill = this.offsets.slice(0, n);
    for (let i = 0; i < m; i++) {
      const a = graph.edges[2 * i]!;
      const b = graph.edges[2 * i + 1]!;
      const len = Math.hypot(this.coords[2 * a]! - this.coords[2 * b]!, this.coords[2 * a + 1]! - this.coords[2 * b + 1]!);
      let p = fill[a]!++;
      this.targets[p] = b;
      this.lengths[p] = len;
      p = fill[b]!++;
      this.targets[p] = a;
      this.lengths[p] = len;
    }
    this.buildGrid();
  }

  private buildGrid(): void {
    if (this.n === 0) return;
    let minCx = Infinity, minCy = Infinity, maxCx = -Infinity, maxCy = -Infinity;
    for (let i = 0; i < this.n; i++) {
      const cx = Math.floor(this.coords[2 * i]! / CELL);
      const cy = Math.floor(this.coords[2 * i + 1]! / CELL);
      if (cx < minCx) minCx = cx;
      if (cy < minCy) minCy = cy;
      if (cx > maxCx) maxCx = cx;
      if (cy > maxCy) maxCy = cy;
    }
    this.minCx = minCx;
    this.minCy = minCy;
    this.w = maxCx - minCx + 1;
    this.h = maxCy - minCy + 1;
    for (let i = 0; i < this.n; i++) {
      const key = this.cellKey(Math.floor(this.coords[2 * i]! / CELL), Math.floor(this.coords[2 * i + 1]! / CELL));
      let arr = this.grid.get(key);
      if (!arr) this.grid.set(key, (arr = []));
      arr.push(i);
    }
  }

  private cellKey(cx: number, cy: number): number {
    return (cx - this.minCx) + (cy - this.minCy) * this.w;
  }

  nodeX(i: number): number {
    return this.coords[2 * i]!;
  }
  nodeY(i: number): number {
    return this.coords[2 * i + 1]!;
  }

  /** Nächster Graphknoten (−1 bei leerem Graph). */
  nearestNode(x: number, y: number): number {
    if (this.n === 0) return -1;
    const cx0 = Math.floor(x / CELL);
    const cy0 = Math.floor(y / CELL);
    let best = -1;
    let bestD = Infinity;
    const maxR = Math.max(this.w, this.h) + Math.max(Math.abs(cx0 - this.minCx), Math.abs(cy0 - this.minCy)) + 1;
    for (let r = 0; r <= maxR; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = cx0 + dx;
          const cy = cy0 + dy;
          if (cx < this.minCx || cy < this.minCy || cx >= this.minCx + this.w || cy >= this.minCy + this.h) continue;
          const arr = this.grid.get(this.cellKey(cx, cy));
          if (!arr) continue;
          for (const i of arr) {
            const d = Math.hypot(this.coords[2 * i]! - x, this.coords[2 * i + 1]! - y);
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
        }
      }
      if (best >= 0 && bestD <= r * CELL) break;
    }
    return best;
  }

  /** A*: flaches [x,y,…] von Knoten `from` nach `to` inkl. Start und Ziel, sonst null. */
  findPath(from: number, to: number): number[] | null {
    if (from < 0 || to < 0 || from >= this.n || to >= this.n) return null;
    if (from === to) return [this.nodeX(from), this.nodeY(from)];
    const g = new Float64Array(this.n).fill(Infinity);
    const prev = new Int32Array(this.n).fill(-1);
    const closed = new Uint8Array(this.n);
    const tx = this.nodeX(to);
    const ty = this.nodeY(to);
    const heap = new MinHeap();
    g[from] = 0;
    heap.push(Math.hypot(this.nodeX(from) - tx, this.nodeY(from) - ty), from);
    while (heap.size > 0) {
      const u = heap.pop();
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === to) break;
      for (let e = this.offsets[u]!; e < this.offsets[u + 1]!; e++) {
        const v = this.targets[e]!;
        if (closed[v]) continue;
        const ng = g[u]! + this.lengths[e]!;
        if (ng < g[v]!) {
          g[v] = ng;
          prev[v] = u;
          heap.push(ng + Math.hypot(this.nodeX(v) - tx, this.nodeY(v) - ty), v);
        }
      }
    }
    if (prev[to] === -1) return null;
    const out: number[] = [];
    for (let v = to; v !== -1; v = prev[v]!) out.push(this.nodeY(v), this.nodeX(v));
    out.reverse();
    return out;
  }
}
