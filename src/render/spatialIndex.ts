export interface Rect { minX: number; minY: number; maxX: number; maxY: number }

/** Gleichmäßiges Raster; Objekte stehen in allen Zellen ihrer BBox. */
export class SpatialIndex<T> {
  private cells = new Map<number, T[]>();
  constructor(private cell = 256) {}

  private key(cx: number, cy: number): number {
    return (cx + 8192) * 16384 + (cy + 8192);
  }

  insert(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    const c = this.cell;
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c);
    const y0 = Math.floor(minY / c), y1 = Math.floor(maxY / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = this.key(cx, cy);
        let arr = this.cells.get(k);
        if (!arr) this.cells.set(k, (arr = []));
        arr.push(item);
      }
    }
  }

  /** Deduplizierte Treffer aller Zellen, die `rect` berühren (Obermenge: Aufrufer prüft BBox selbst). */
  query(rect: Rect): T[] {
    const c = this.cell;
    const x0 = Math.floor(rect.minX / c), x1 = Math.floor(rect.maxX / c);
    const y0 = Math.floor(rect.minY / c), y1 = Math.floor(rect.maxY / c);
    const seen = new Set<T>();
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = this.cells.get(this.key(cx, cy));
        if (arr) for (const it of arr) seen.add(it);
      }
    }
    return [...seen];
  }
}
