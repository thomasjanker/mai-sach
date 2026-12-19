import { LANE_SPACING } from '../config/balance';
import type { FieldDef, Ring } from './mapTypes';

export interface Lanes {
  lanes: number[]; // [ax,ay,bx,by, …] in Fahrreihenfolge
  total: number;
}

function rotate(r: Ring, cos: number, sin: number): Ring {
  const out = new Array<number>(r.length);
  for (let i = 0; i < r.length; i += 2) {
    out[i] = r[i]! * cos - r[i + 1]! * sin;
    out[i + 1] = r[i]! * sin + r[i + 1]! * cos;
  }
  return out;
}

/** Ausrichtungswinkel (rad) = Richtung der längsten Kante des äußeren Rings. */
export function laneAngle(def: Pick<FieldDef, 'ring'>): number {
  const r = def.ring;
  const n = r.length / 2;
  let best = -1, angle = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = r[2 * j]! - r[2 * i]!, dy = r[2 * j + 1]! - r[2 * i + 1]!;
    const l = dx * dx + dy * dy;
    if (l > best) { best = l; angle = Math.atan2(dy, dx); }
  }
  return angle;
}

export function computeLanes(def: Pick<FieldDef, 'ring' | 'holes' | 'cx' | 'cy'>): Lanes {
  const angle = laneAngle(def);
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  const rings = [def.ring, ...(def.holes ?? [])].map((r) => rotate(r, cos, sin));
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < rings[0]!.length; i += 2) {
    minY = Math.min(minY, rings[0]![i]!);
    maxY = Math.max(maxY, rings[0]![i]!);
  }
  const rows: [number, number, number][][] = []; // je Zeile: Segmente [x0, x1, y]
  for (let y = minY + LANE_SPACING / 2; y < maxY; y += LANE_SPACING) {
    const xs: number[] = [];
    for (const r of rings) {
      const n = r.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const y0 = r[2 * i + 1]!, y1 = r[2 * j + 1]!;
        if (y0 > y !== y1 > y) {
          const x0 = r[2 * i]!, x1 = r[2 * j]!;
          xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
        }
      }
    }
    xs.sort((a, b) => a - b);
    const segs: [number, number, number][] = [];
    for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1]! - xs[k]! >= 2) segs.push([xs[k]!, xs[k + 1]!, y]);
    if (segs.length) rows.push(segs);
  }
  const rot: number[] = [];
  let total = 0;
  rows.forEach((segs, idx) => {
    const ordered = idx % 2 === 1 ? segs.slice().reverse() : segs;
    for (const [x0, x1, y] of ordered) {
      total += x1 - x0;
      if (idx % 2 === 1) rot.push(x1, y, x0, y);
      else rot.push(x0, y, x1, y);
    }
  });
  if (rot.length === 0) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return { lanes: [def.cx - 5 * c, def.cy - 5 * s, def.cx + 5 * c, def.cy + 5 * s], total: 10 };
  }
  return { lanes: rotate(rot, Math.cos(angle), Math.sin(angle)), total };
}

const cache = new WeakMap<object, Lanes>();
export function getLanes(def: FieldDef): Lanes {
  let l = cache.get(def);
  if (!l) cache.set(def, (l = computeLanes(def)));
  return l;
}
