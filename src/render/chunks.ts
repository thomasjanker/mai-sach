import Phaser from 'phaser';
import { fieldStage } from '../core/fields';
import type { GameStore } from '../core/store';
import type { MapRenderer, Level } from './drawMap';
import { OWN_OUTLINE, RIVAL_OUTLINE } from './palette';
import type { Rect } from './spatialIndex';

interface Tile {
  key: string;
  level: 1 | 2;
  i: number;
  j: number;
  rect: Rect;
  image: Phaser.GameObjects.Image | null;
  texKey: string | null;
  stale: boolean;
  lastUsed: number;
  ver: number;
}

const L0_PPM = 0.25;
const TILE_PX = 512;
const TILE_M = { 1: 512, 2: 256 } as const;
const TILE_PPM = { 1: 1, 2: 2 } as const;
const LRU_LIMIT = { 1: 60, 2: 90 } as const;
const FRAME_BUDGET_MS = 8;

export const levelForZoom = (z: number): Level => (z < 0.3 ? 0 : z < 1.2 ? 1 : 2);

const overlaps = (a: Rect, b: Rect) => a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;

/** Entfernt eine Textur und gibt ihre Zeichenfläche sofort frei; Safari behält den Speicher sonst, bis er knapp wird. */
export function dropCanvasTexture(textures: Phaser.Textures.TextureManager, key: string): void {
  const canvas = textures.get(key).getSourceImage() as HTMLCanvasElement;
  textures.remove(key);
  canvas.width = canvas.height = 0;
}

export class ChunkManager {
  readonly l0Canvas: HTMLCanvasElement;
  private tiles = new Map<string, Tile>();
  private frame = 0;
  private level: Level = 0;
  private lastLevel: Level | -1 = -1;
  private outlines: Phaser.GameObjects.Graphics;
  private waiters: { rect: Rect; resolve: () => void }[] = [];
  /** Zuletzt gezeichnetes Aussehen je Feld; „lockedBy“ und Zuordnungen ändern daran nichts. */
  private looks = new Map<string, string>();

  constructor(private scene: Phaser.Scene, private store: GameStore, private renderer: MapRenderer) {
    const b = store.map.bounds;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((b.maxX - b.minX) * L0_PPM);
    canvas.height = Math.ceil((b.maxY - b.minY) * L0_PPM);
    renderer.drawRegion(canvas.getContext('2d')!, b, L0_PPM, 0);
    this.l0Canvas = canvas;
    scene.textures.addCanvas('l0', canvas);
    scene.add.image(b.minX, b.minY, 'l0').setOrigin(0, 0).setScale(1 / L0_PPM).setDepth(0);
    this.outlines = scene.add.graphics().setDepth(25);
    this.redrawOutlines();
    store.on('fields', (e: { ids: string[]; ownership: boolean }) => {
      if (e.ownership) this.redrawOutlines();
      this.invalidateIds(e.ids.filter((id) => this.lookChanged(id)));
    });
  }

  private lookChanged(id: string): boolean {
    const def = this.store.fieldById.get(id);
    if (!def) return false;
    const fs = this.store.state.fields[id];
    const owner = fs?.owned ? 'eigen' : this.store.world.fieldOwner(id) ? 'fremd' : 'frei';
    const look = `${fieldStage(def, fs, this.store.state.day)}|${fs?.crop}|${owner}`;
    if (this.looks.get(id) === look) return false;
    this.looks.set(id, look);
    return true;
  }

  private redrawOutlines(): void {
    const g = this.outlines;
    g.clear();
    g.lineStyle(12, Phaser.Display.Color.HexStringToColor(OWN_OUTLINE).color, 1);
    for (const [id, fs] of Object.entries(this.store.state.fields)) {
      if (!fs.owned) continue;
      const def = this.store.fieldById.get(id);
      if (!def) continue;
      for (const r of [def.ring, ...(def.holes ?? [])]) {
        g.beginPath();
        g.moveTo(r[0]!, r[1]!);
        for (let i = 2; i < r.length; i += 2) g.lineTo(r[i]!, r[i + 1]!);
        g.closePath();
        g.strokePath();
      }
    }
    // fremd gepachtete Felder: rot gefüllt und umrandet
    const rival = Phaser.Display.Color.HexStringToColor(RIVAL_OUTLINE).color;
    for (const r of this.store.world.rivals()) {
      for (const id of r.fields) {
        const def = this.store.fieldById.get(id);
        if (!def) continue;
        const ring = def.ring;
        g.fillStyle(rival, 0.28);
        g.lineStyle(12, rival, 1);
        g.beginPath();
        g.moveTo(ring[0]!, ring[1]!);
        for (let i = 2; i < ring.length; i += 2) g.lineTo(ring[i]!, ring[i + 1]!);
        g.closePath();
        g.fillPath();
        g.strokePath();
      }
    }
  }

  private markStale(rect: Rect): void {
    for (const t of this.tiles.values()) if (t.image && overlaps(t.rect, rect)) t.stale = true;
  }

  invalidateIds(ids: string[]): void {
    for (const id of ids) {
      const def = this.store.fieldById.get(id);
      if (def) this.markStale(this.rectOf(def.bbox));
    }
  }

  private rectOf(bb: [number, number, number, number]): Rect {
    return { minX: bb[0] - 4, minY: bb[1] - 4, maxX: bb[2] + 4, maxY: bb[3] + 4 };
  }

  /** Markiert Kacheln als veraltet; erfüllt, sobald keine sichtbare veraltete Kachel der aktiven Ebene das Rechteck überlappt. */
  invalidateRect(rect: Rect): Promise<void> {
    this.markStale(rect);
    return new Promise((resolve) => {
      this.waiters.push({ rect, resolve });
    });
  }

  private tileRect(level: 1 | 2, i: number, j: number): Rect {
    const m = TILE_M[level];
    return { minX: i * m, minY: j * m, maxX: (i + 1) * m, maxY: (j + 1) * m };
  }

  private renderTile(t: Tile): void {
    const canvas = document.createElement('canvas');
    canvas.width = TILE_PX;
    canvas.height = TILE_PX;
    this.renderer.drawRegion(canvas.getContext('2d')!, t.rect, TILE_PPM[t.level], t.level);
    const oldKey = t.texKey;
    const newKey = `c${t.level}_${t.i}_${t.j}_${t.ver++}`;
    this.scene.textures.addCanvas(newKey, canvas);
    if (t.image) t.image.setTexture(newKey);
    else {
      t.image = this.scene.add
        .image(t.rect.minX, t.rect.minY, newKey)
        .setOrigin(0, 0)
        .setScale(1 / TILE_PPM[t.level])
        .setDepth(10)
        .setVisible(t.level === this.level);
    }
    t.texKey = newKey;
    t.stale = false;
    if (oldKey) dropCanvasTexture(this.scene.textures, oldKey);
  }

  private evict(level: 1 | 2): void {
    const list = [...this.tiles.values()].filter((t) => t.level === level && t.image);
    let excess = list.length - LRU_LIMIT[level];
    if (excess <= 0) return;
    list.sort((a, b) => a.lastUsed - b.lastUsed);
    for (const t of list) {
      if (excess <= 0 || t.lastUsed === this.frame) break;
      t.image!.destroy();
      if (t.texKey) dropCanvasTexture(this.scene.textures, t.texKey);
      this.tiles.delete(t.key);
      excess--;
    }
  }

  update(): void {
    this.frame++;
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const level = levelForZoom(cam.zoom);
    this.level = level;
    if (level !== this.lastLevel) {
      this.lastLevel = level;
      for (const t of this.tiles.values()) t.image?.setVisible(t.level === level);
      this.outlines.setVisible(level === 0);
    }
    const viewRect: Rect = { minX: view.x, minY: view.y, maxX: view.x + view.width, maxY: view.y + view.height };

    if (level > 0) {
      const lv = level as 1 | 2;
      const m = TILE_M[lv];
      const b = this.store.map.bounds;
      const i0 = Math.max(Math.floor(b.minX / m), Math.floor(viewRect.minX / m) - 1);
      const i1 = Math.min(Math.floor(b.maxX / m), Math.floor(viewRect.maxX / m) + 1);
      const j0 = Math.max(Math.floor(b.minY / m), Math.floor(viewRect.minY / m) - 1);
      const j1 = Math.min(Math.floor(b.maxY / m), Math.floor(viewRect.maxY / m) + 1);
      const cx = (viewRect.minX + viewRect.maxX) / 2, cy = (viewRect.minY + viewRect.maxY) / 2;
      const pending: { t: Tile; d: number }[] = [];
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const key = `${lv}_${i}_${j}`;
          let t = this.tiles.get(key);
          if (!t) {
            t = { key, level: lv, i, j, rect: this.tileRect(lv, i, j), image: null, texKey: null, stale: false, lastUsed: 0, ver: 0 };
            this.tiles.set(key, t);
          }
          t.lastUsed = this.frame;
          if (!t.image || t.stale) {
            const d = Math.hypot((t.rect.minX + t.rect.maxX) / 2 - cx, (t.rect.minY + t.rect.maxY) / 2 - cy);
            pending.push({ t, d });
          }
        }
      }
      pending.sort((a, b) => a.d - b.d);
      const start = performance.now();
      for (let n = 0; n < pending.length; n++) {
        if (n > 0 && performance.now() - start >= FRAME_BUDGET_MS) break;
        this.renderTile(pending[n]!.t);
      }
      this.evict(lv);
    }

    if (this.waiters.length) {
      this.waiters = this.waiters.filter((w) => {
        if (level > 0) {
          for (const t of this.tiles.values()) {
            if (t.level === level && t.image && t.stale && overlaps(t.rect, viewRect) && overlaps(t.rect, w.rect)) return true;
          }
        }
        w.resolve();
        return false;
      });
    }
  }
}
