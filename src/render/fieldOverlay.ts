import Phaser from 'phaser';
import { LANE_SPACING, MACHINES, type ActionId } from '../config/balance';
import type { Fahrten } from '../core/fahrten';
import { getLanes } from '../core/lanes';
import type { FieldDef } from '../core/mapTypes';
import type { GameStore } from '../core/store';
import { dropCanvasTexture, type ChunkManager } from './chunks';

const TARGET_COLOR: Record<ActionId, string> = {
  ernten: '#c9a97a', roden: '#a98a5c', haeckseln: '#b9a066', saeen: '#b8935f', maehen: '#c8d89a', abholzen: '#b59b72', transport: '#b8935f',
};
const MAX_PX = 1024;

interface Overlay {
  machineId: string;
  def: FieldDef;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  key: string;
  tex: Phaser.Textures.CanvasTexture;
  image: Phaser.GameObjects.Image;
  s: number; // Pixel pro Meter
  drawn: number;
  lanes: number[];
  cum: number[]; // kumulierte Längen am Ende jeder Spur
  lane: number;
  color: string;
  closing: boolean;
}

export class FieldOverlays {
  private overlays = new Map<string, Overlay>();
  private seq = 0;

  constructor(private scene: Phaser.Scene, private store: GameStore, private chunks: ChunkManager, private fahrten: Fahrten) {}

  private create(machineId: string, def: FieldDef, action: ActionId): Overlay {
    const [x0, y0, x1, y1] = def.bbox;
    const w = x1 - x0, h = y1 - y0;
    const s = Math.min(1, MAX_PX / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w * s));
    canvas.height = Math.max(1, Math.ceil(h * s));
    const ctx = canvas.getContext('2d')!;
    ctx.beginPath();
    for (const r of [def.ring, ...(def.holes ?? [])]) {
      ctx.moveTo((r[0]! - x0) * s, (r[1]! - y0) * s);
      for (let i = 2; i < r.length; i += 2) ctx.lineTo((r[i]! - x0) * s, (r[i + 1]! - y0) * s);
      ctx.closePath();
    }
    ctx.clip('evenodd');
    ctx.lineWidth = LANE_SPACING * s;
    ctx.lineCap = 'square';
    ctx.strokeStyle = TARGET_COLOR[action];
    const key = `overlay_${this.seq++}`;
    const tex = this.scene.textures.addCanvas(key, canvas)!;
    const image = this.scene.add.image(x0, y0, key).setOrigin(0, 0).setScale(1 / s).setDepth(20);
    const lanes = getLanes(def).lanes;
    const cum: number[] = [];
    let acc = 0;
    for (let i = 0; i < lanes.length; i += 4) {
      acc += Math.hypot(lanes[i + 2]! - lanes[i]!, lanes[i + 3]! - lanes[i + 1]!);
      cum.push(acc);
    }
    return { machineId, def, canvas, ctx, key, tex, image, s, drawn: 0, lanes, cum, lane: 0, color: TARGET_COLOR[action], closing: false };
  }

  private drawTo(o: Overlay, upTo: number): void {
    const { ctx, s, lanes, cum } = o;
    const [x0, y0] = o.def.bbox;
    if (upTo <= o.drawn) return;
    ctx.beginPath();
    while (o.lane < cum.length && o.drawn < upTo) {
      const k = o.lane;
      const start = k === 0 ? 0 : cum[k - 1]!;
      const len = cum[k]! - start;
      const from = Math.max(o.drawn, start) - start;
      const to = Math.min(upTo, cum[k]!) - start;
      if (to > from && len > 0) {
        const ax = lanes[4 * k]!, ay = lanes[4 * k + 1]!, bx = lanes[4 * k + 2]!, by = lanes[4 * k + 3]!;
        const t0 = from / len, t1 = to / len;
        ctx.moveTo((ax + (bx - ax) * t0 - x0) * s, (ay + (by - ay) * t0 - y0) * s);
        ctx.lineTo((ax + (bx - ax) * t1 - x0) * s, (ay + (by - ay) * t1 - y0) * s);
      }
      o.drawn = Math.min(upTo, cum[k]!);
      if (o.drawn >= cum[k]!) o.lane++;
      else break;
    }
    ctx.stroke();
    o.tex.refresh();
  }

  update(): void {
    const active = new Set<string>();
    for (const m of this.store.state.machines) {
      if (m.status !== 'arbeit' || !m.job) continue;
      const def = this.store.fieldById.get(m.job.fieldId);
      if (!def) continue;
      active.add(m.id);
      let o = this.overlays.get(m.id);
      if (o && o.def !== def) {
        this.close(o);
        o = undefined;
      }
      if (!o || o.closing) {
        o = this.create(m.id, def, m.job.action);
        this.overlays.set(m.id, o);
      }
      // nicht weiter zeichnen, als die angezeigte (etwas verzögerte) Maschine schon ist
      this.drawTo(o, Math.min(m.job.workDone, this.fahrten.lage.get(m.id)?.w ?? m.job.workDone));
    }
    for (const [id, o] of this.overlays) {
      if (!active.has(id) && !o.closing) this.close(o);
    }
  }

  private close(o: Overlay): void {
    o.closing = true;
    void this.chunks.invalidateRect({ minX: o.def.bbox[0], minY: o.def.bbox[1], maxX: o.def.bbox[2], maxY: o.def.bbox[3] }).then(() => {
      o.image.destroy();
      dropCanvasTexture(this.scene.textures, o.key);
      if (this.overlays.get(o.machineId) === o) this.overlays.delete(o.machineId);
    });
  }
}
