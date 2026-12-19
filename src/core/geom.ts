import type { FieldDef, Ring } from './mapTypes';

export function pointInRing(r: Ring, x: number, y: number): boolean {
  let inside = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPoly(ring: Ring, holes: Ring[] | undefined, x: number, y: number): boolean {
  if (!pointInRing(ring, x, y)) return false;
  if (holes) for (const h of holes) if (pointInRing(h, x, y)) return false;
  return true;
}

export function pointInField(def: FieldDef, x: number, y: number): boolean {
  const b = def.bbox;
  if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
  return pointInPoly(def.ring, def.holes, x, y);
}

export function ringBBox(r: Ring): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < r.length; i += 2) {
    if (r[i]! < a) a = r[i]!;
    if (r[i]! > c) c = r[i]!;
    if (r[i + 1]! < b) b = r[i + 1]!;
    if (r[i + 1]! > d) d = r[i + 1]!;
  }
  return [a, b, c, d];
}
