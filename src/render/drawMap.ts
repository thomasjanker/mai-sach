import rough from 'roughjs';
import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import { pointInPoly, ringBBox } from '../core/geom';
import { fieldStage } from '../core/fields';
import { laneAngle } from '../core/lanes';
import type { AreaKind, FieldDef, MapData, Ring } from '../core/mapTypes';
import type { GameStore } from '../core/store';
import type { FieldStage } from '../core/types';
import {
  AREA_COLOR, BUILDING_COLOR, BUILDING_SHADOW, FIELD_BASE, FONT, OWN_OUTLINE, PAPER, RAIL_COLOR, RIVAL_FILL, RIVAL_OUTLINE, ROAD_ORDER, ROAD_STYLE, TEXT_COLOR,
  TEXT_HALO, VEIL, WATERWAY_COLOR, WATERWAY_WIDTH, fieldColor, hatchColor, shade,
} from './palette';
import { SpatialIndex, type Rect } from './spatialIndex';

export type Level = 0 | 1 | 2;

interface BB { bb: [number, number, number, number] }
interface AreaItem extends BB { kind: AreaKind; ring: Ring; holes?: Ring[]; seed: number; size: number }
interface BuildingItem extends BB { kind: keyof typeof BUILDING_COLOR; ring: Ring; seed: number }
interface LineItem extends BB { cls: string; pts: Ring; name?: string }
interface FieldItem extends BB { def: FieldDef; seed: number; angleDeg: number }
interface LabelItem { text: string; x: number; y: number; angle: number; bb: [number, number, number, number] }

export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
}

/** Deterministischer Zufall 0..1 aus Gitterzelle + Salz. */
export function rand2(i: number, j: number, s: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const PAD = 20;
const TREE_CELL = 12;
const STUMP_CELL = 20;

export class MapRenderer {
  private areas = new SpatialIndex<AreaItem>();
  private buildings = new SpatialIndex<BuildingItem>();
  private roads = new SpatialIndex<LineItem>();
  private waterways = new SpatialIndex<LineItem>();
  private railways = new SpatialIndex<LineItem>();
  readonly fields = new SpatialIndex<FieldItem>();
  private labels = new SpatialIndex<LabelItem>();
  readonly fieldItems = new Map<string, FieldItem>();
  private roughCache = new WeakMap<HTMLCanvasElement, RoughCanvas>();

  constructor(private map: MapData, private store: GameStore) {
    const ins = <T extends BB>(idx: SpatialIndex<T>, it: T) => idx.insert(it, it.bb[0], it.bb[1], it.bb[2], it.bb[3]);
    const areas: AreaItem[] = map.areas.map((a, i) => {
      const bb = ringBBox(a.ring);
      return { ...a, bb, seed: fnv1a('a' + i), size: (bb[2] - bb[0]) * (bb[3] - bb[1]) };
    });
    areas.sort((a, b) => b.size - a.size); // große zuerst, kleine obenauf
    for (const a of areas) ins(this.areas, a);
    map.buildings.forEach((b, i) => ins(this.buildings, { ...b, bb: ringBBox(b.ring), seed: fnv1a('b' + i) }));
    for (const r of map.roads) ins(this.roads, { ...r, bb: ringBBox(r.pts) });
    for (const r of map.waterways) ins(this.waterways, { ...r, bb: ringBBox(r.pts) });
    for (const r of map.railways) ins(this.railways, { cls: 'rail', pts: r.pts, bb: ringBBox(r.pts) });
    for (const def of map.fields) {
      const it: FieldItem = { def, bb: def.bbox, seed: fnv1a(def.id), angleDeg: (laneAngle(def) * 180) / Math.PI };
      this.fieldItems.set(def.id, it);
      ins(this.fields, it);
    }
    this.buildLabels();
  }

  private buildLabels(): void {
    const c = document.createElement('canvas').getContext('2d')!;
    c.font = `22px ${FONT}`;
    for (const r of this.map.roads) {
      if (!r.name || r.cls === 'path') continue;
      let best = -1, bi = -1;
      for (let i = 0; i + 3 < r.pts.length; i += 2) {
        const l = Math.hypot(r.pts[i + 2]! - r.pts[i]!, r.pts[i + 3]! - r.pts[i + 1]!);
        if (l > best) { best = l; bi = i; }
      }
      if (bi < 0) continue;
      const tw = c.measureText(r.name).width;
      if (best * 2 < tw + 20) continue;
      const ax = r.pts[bi]!, ay = r.pts[bi + 1]!, bx = r.pts[bi + 2]!, by = r.pts[bi + 3]!;
      let angle = Math.atan2(by - ay, bx - ax);
      if (angle > Math.PI / 2) angle -= Math.PI;
      else if (angle < -Math.PI / 2) angle += Math.PI;
      const x = (ax + bx) / 2, y = (ay + by) / 2;
      this.labels.insert({ text: r.name, x, y, angle, bb: [x - 150, y - 150, x + 150, y + 150] }, x - 150, y - 150, x + 150, y + 150);
    }
  }

  private rc(ctx: CanvasRenderingContext2D): RoughCanvas {
    let rc = this.roughCache.get(ctx.canvas);
    if (!rc) this.roughCache.set(ctx.canvas, (rc = rough.canvas(ctx.canvas)));
    return rc;
  }

  drawRegion(ctx: CanvasRenderingContext2D, rect: Rect, ppm: number, level: Level): void {
    const W = Math.ceil((rect.maxX - rect.minX) * ppm);
    const H = Math.ceil((rect.maxY - rect.minY) * ppm);
    const q: Rect = { minX: rect.minX - PAD, minY: rect.minY - PAD, maxX: rect.maxX + PAD, maxY: rect.maxY + PAD };
    const hit = (bb: [number, number, number, number]) => bb[2] >= q.minX && bb[0] <= q.maxX && bb[3] >= q.minY && bb[1] <= q.maxY;
    const X = (x: number) => (x - rect.minX) * ppm;
    const Y = (y: number) => (y - rect.minY) * ppm;
    const st = this.store.state;
    const day = st.day;
    const useRough = level === 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const ringPath = (r: Ring, close = true) => {
      ctx.moveTo(X(r[0]!), Y(r[1]!));
      for (let i = 2; i < r.length; i += 2) ctx.lineTo(X(r[i]!), Y(r[i + 1]!));
      if (close) ctx.closePath();
    };
    const polyPath = (ring: Ring, holes?: Ring[]) => {
      ctx.beginPath();
      ringPath(ring);
      if (holes) for (const h of holes) ringPath(h);
    };
    const pts = (r: Ring): [number, number][] => {
      const out: [number, number][] = [];
      for (let i = 0; i < r.length; i += 2) out.push([X(r[i]!), Y(r[i + 1]!)]);
      return out;
    };
    const roughPoly = (ring: Ring, holes: Ring[] | undefined, opts: Options) => {
      const rc = this.rc(ctx);
      if (!holes || holes.length === 0) {
        rc.polygon(pts(ring), opts);
      } else {
        let d = '';
        for (const r of [ring, ...holes]) {
          for (let i = 0; i < r.length; i += 2) d += `${i === 0 ? 'M' : 'L'}${X(r[i]!).toFixed(1)} ${Y(r[i + 1]!).toFixed(1)} `;
          d += 'Z ';
        }
        rc.path(d, opts);
      }
    };

    // ---- Flächen ----
    for (const a of this.areas.query(q)) {
      if (!hit(a.bb)) continue;
      const color = AREA_COLOR[a.kind];
      polyPath(a.ring, a.holes);
      ctx.fillStyle = color;
      ctx.fill('evenodd');
      if (level === 1) {
        ctx.strokeStyle = shade(color, 0.85);
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (level === 2) {
        roughPoly(a.ring, a.holes, {
          seed: a.seed, roughness: 1.4, bowing: 1.2, fill: hatchColor(color), fillStyle: 'hachure', hachureGap: 6, fillWeight: 1.2,
          stroke: shade(color, 0.8), strokeWidth: 1.2, disableMultiStroke: true,
        });
        if (a.kind === 'forest') this.drawTrees(ctx, rect, ppm, a, 'reif', a.seed);
      }
    }

    // ---- Felder ----
    for (const f of this.fields.query(q)) {
      if (!hit(f.bb)) continue;
      const def = f.def;
      if (level === 0) {
        polyPath(def.ring, def.holes);
        ctx.fillStyle = FIELD_BASE[def.kind];
        ctx.fill('evenodd');
        continue;
      }
      const fs = st.fields[def.id];
      const stage = fieldStage(def, fs, day);
      const base = fieldColor(def, stage, fs);
      polyPath(def.ring, def.holes);
      ctx.fillStyle = base;
      ctx.fill('evenodd');
      if (level === 1) {
        roughPoly(def.ring, def.holes, {
          seed: f.seed, roughness: 1, fill: hatchColor(base), fillStyle: 'hachure', hachureGap: 5, hachureAngle: f.angleDeg,
          stroke: 'none', disableMultiStroke: true,
        });
        ctx.strokeStyle = shade(base, 0.8);
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        roughPoly(def.ring, def.holes, {
          seed: f.seed, roughness: 1.4, fill: hatchColor(base), fillStyle: 'hachure', hachureGap: 6, hachureAngle: f.angleDeg,
          stroke: shade(base, 0.75), strokeWidth: 1.4, disableMultiStroke: true,
        });
        if (def.kind === 'wald') this.drawTrees(ctx, rect, ppm, { ring: def.ring, holes: def.holes, bb: def.bbox }, stage, f.seed);
      }
    }

    // ---- Wasserläufe, Bahn ----
    for (const w of this.waterways.query(q)) {
      if (!hit(w.bb)) continue;
      ctx.beginPath();
      ringPath(w.pts, false);
      ctx.strokeStyle = WATERWAY_COLOR;
      ctx.lineWidth = Math.max(WATERWAY_WIDTH[w.cls as keyof typeof WATERWAY_WIDTH] * ppm, level === 0 ? 1 : 0.8);
      ctx.stroke();
    }
    ctx.strokeStyle = RAIL_COLOR;
    ctx.lineWidth = Math.max(2 * ppm, 1);
    ctx.setLineDash([6 * ppm * 2, 4 * ppm * 2]);
    for (const r of this.railways.query(q)) {
      if (!hit(r.bb)) continue;
      ctx.beginPath();
      ringPath(r.pts, false);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // ---- Straßen ----
    const byCls = new Map<string, LineItem[]>();
    for (const r of this.roads.query(q)) {
      if (!hit(r.bb)) continue;
      if (level === 0 && r.cls === 'path') continue;
      let arr = byCls.get(r.cls);
      if (!arr) byCls.set(r.cls, (arr = []));
      arr.push(r);
    }
    const strokeClass = (list: LineItem[], color: string, width: number, dash: readonly number[] | null) => {
      ctx.beginPath();
      for (const r of list) ringPath(r.pts, false);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash ? dash.map((d) => d * ppm) : []);
      ctx.stroke();
    };
    const minW = level === 0 ? 1 : 0.8;
    for (const cls of ROAD_ORDER) {
      const list = byCls.get(cls);
      const s = ROAD_STYLE[cls];
      if (!list || !s.border) continue;
      strokeClass(list, s.border, Math.max(s.width * ppm + 2 * Math.max(ppm * 1.2, 1), minW), null);
    }
    for (const cls of ROAD_ORDER) {
      const list = byCls.get(cls);
      if (!list) continue;
      const s = ROAD_STYLE[cls];
      strokeClass(list, s.fill, Math.max(s.width * ppm, minW), s.dash);
    }
    ctx.setLineDash([]);

    // ---- Gebäude ----
    const blds = this.buildings.query(q).filter((b) => hit(b.bb));
    if (level > 0) {
      ctx.fillStyle = BUILDING_SHADOW;
      for (const b of blds) {
        ctx.beginPath();
        const o = 1.5;
        ctx.moveTo(X(b.ring[0]! + o), Y(b.ring[1]! + o));
        for (let i = 2; i < b.ring.length; i += 2) ctx.lineTo(X(b.ring[i]! + o), Y(b.ring[i + 1]! + o));
        ctx.closePath();
        ctx.fill();
      }
    }
    for (const b of blds) {
      const color = BUILDING_COLOR[b.kind];
      polyPath(b.ring);
      ctx.fillStyle = color;
      ctx.fill();
      if (level === 1) {
        ctx.strokeStyle = shade(color, 0.7);
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (level === 2) {
        roughPoly(b.ring, undefined, { seed: b.seed, roughness: 0.8, fill: color, fillStyle: 'solid', stroke: shade(color, 0.6), strokeWidth: 1.2 });
      }
    }

    // ---- Umrisse eigener Felder (L0 separat per Graphics); fremd gepachtete rot ----
    if (level > 0) {
      ctx.lineWidth = 3 * ppm;
      for (const f of this.fields.query(q)) {
        if (!hit(f.bb)) continue;
        if (st.fields[f.def.id]?.owned) {
          ctx.strokeStyle = OWN_OUTLINE;
        } else if (this.store.world.fieldOwner(f.def.id)) {
          polyPath(f.def.ring, f.def.holes);
          ctx.fillStyle = RIVAL_FILL;
          ctx.fill('evenodd');
          ctx.strokeStyle = RIVAL_OUTLINE;
        } else continue;
        polyPath(f.def.ring, f.def.holes);
        ctx.stroke();
      }
    }

    // ---- Straßennamen ----
    if (level === 2) {
      ctx.font = `22px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const l of this.labels.query(q)) {
        if (l.x < rect.minX - 150 || l.x > rect.maxX + 150 || l.y < rect.minY - 150 || l.y > rect.maxY + 150) continue;
        ctx.save();
        ctx.translate(X(l.x), Y(l.y));
        ctx.rotate(l.angle);
        ctx.lineWidth = 4;
        ctx.strokeStyle = TEXT_HALO;
        ctx.strokeText(l.text, 0, 0);
        ctx.fillStyle = TEXT_COLOR;
        ctx.fillText(l.text, 0, 0);
        ctx.restore();
      }
    }

    // ---- Schleier außerhalb der Gemeinde ----
    ctx.beginPath();
    ctx.rect(-2, -2, W + 4, H + 4);
    for (const r of this.map.boundary) ringPath(r);
    ctx.fillStyle = VEIL;
    ctx.fill('evenodd');
    ctx.beginPath();
    for (const r of this.map.boundary) ringPath(r);
    ctx.strokeStyle = '#8a7550';
    ctx.lineWidth = Math.max(1.5, 2 * ppm);
    ctx.setLineDash([10 * ppm + 4, 6 * ppm + 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  private drawTrees(
    ctx: CanvasRenderingContext2D, rect: Rect, ppm: number,
    poly: { ring: Ring; holes?: Ring[]; bb: [number, number, number, number] }, stage: FieldStage, seed: number,
  ): void {
    const cell = stage === 'kahl' ? STUMP_CELL : TREE_CELL;
    const minX = Math.max(poly.bb[0], rect.minX - 8), maxX = Math.min(poly.bb[2], rect.maxX + 8);
    const minY = Math.max(poly.bb[1], rect.minY - 8), maxY = Math.min(poly.bb[3], rect.maxY + 8);
    if (minX > maxX || minY > maxY) return;
    const s = seed & 0xffff;
    for (let j = Math.floor(minY / cell) - 1; j <= Math.floor(maxY / cell) + 1; j++) {
      for (let i = Math.floor(minX / cell) - 1; i <= Math.floor(maxX / cell) + 1; i++) {
        const x = (i + rand2(i, j, 1)) * cell, y = (j + rand2(i, j, 2)) * cell;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        if (!pointInPoly(poly.ring, poly.holes, x, y)) continue;
        const px = (x - rect.minX) * ppm, py = (y - rect.minY) * ppm;
        ctx.beginPath();
        if (stage === 'kahl') {
          ctx.arc(px, py, 1 * ppm, 0, Math.PI * 2);
          ctx.fillStyle = '#7a5a3a';
          ctx.fill();
        } else {
          const r = (stage === 'jung' ? 2 : 4 + 2 * rand2(i, j, 3 + s)) * ppm;
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = '#2f6a34';
          ctx.fill();
          ctx.strokeStyle = '#1f4a25';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }
  }
}

