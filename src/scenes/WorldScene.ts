import Phaser from 'phaser';
import { AUDIO_FILES, AudioManager } from '../audio/audio';
import type { Fahrten } from '../core/fahrten';
import { actionsForKind } from '../core/fields';
import { pointInField } from '../core/geom';
import { MACHINES } from '../config/balance';
import type { FieldDef } from '../core/mapTypes';
import type { GameStore } from '../core/store';
import type { GameApi, SfxName } from '../game';
import { ChunkManager } from '../render/chunks';
import { MapRenderer } from '../render/drawMap';
import { FieldOverlays } from '../render/fieldOverlay';
import { FONT, HOVER_OUTLINE, TEXT_COLOR, TEXT_HALO } from '../render/palette';
import { badgeKey, beaconOffset, createSprites, spriteLength } from '../render/sprites';
import type { Rect } from '../render/spatialIndex';

const MAX_ZOOM = 3;
const PAN_SPEED = 800;
const CLICK_RADIUS_PX = 16;
const WHEEL_ZOOM_PER_PX = 0.0006; // Mausrad: ein Raster (≈100) ergibt ca. 6 % Zoom
const BADGE_PX = 34; // Feld-Symbole: konstante Bildschirmgröße
const BADGE_GAP_PX = 38;
const BADGE_MIN_ZOOM = 0.45;
const STATION_PX = 38;
const STATION_MIN_ZOOM = 0.3;
const STATION_LABEL_MIN_ZOOM = 0.9;

export class WorldScene extends Phaser.Scene {
  private rivalSprites = new Map<string, Phaser.GameObjects.Image>();
  private mapRenderer!: MapRenderer;
  private chunks!: ChunkManager;
  private overlays!: FieldOverlays;
  private audio!: AudioManager;
  private machineSprites = new Map<string, Phaser.GameObjects.Image>();
  private beacons = new Map<string, Phaser.GameObjects.Image>();
  private badges: { img: Phaser.GameObjects.Image; fx: number; fy: number; dx: number }[] = [];
  private badgeSig = '';
  private kraftwerkIcons: { img: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; x: number; y: number; id: string }[] = [];
  private abnehmerIcons: { img: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; x: number; y: number }[] = [];
  private townhallIcon: { img: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text } | null = null;
  private stationIcons: { img: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; x: number; y: number }[] = [];
  private selRing!: Phaser.GameObjects.Image;
  private hofFlag!: Phaser.GameObjects.Image;
  private labels: { text: Phaser.GameObjects.Text; minZoom: number }[] = [];
  private outline!: Phaser.GameObjects.Graphics;
  private outlineKey = '';
  private hoverId: string | null = null;
  private keys = new Set<string>();
  private lastScale = -1;
  private camSaveAcc = 0;
  private api!: GameApi;

  constructor(private store: GameStore, private fahrten: Fahrten, private onReady: (api: GameApi) => void, private persistPrefs: () => void) {
    super('world');
  }

  preload(): void {
    for (const [key, path] of Object.entries(AUDIO_FILES)) this.load.audio(key, import.meta.env.BASE_URL + path);
  }

  create(): void {
    const store = this.store;
    const map = store.map;
    const cam = this.cameras.main;
    createSprites(this);
    this.mapRenderer = new MapRenderer(map, store);
    this.chunks = new ChunkManager(this, store, this.mapRenderer);
    this.overlays = new FieldOverlays(this, store, this.chunks, this.fahrten);
    this.audio = new AudioManager(this, store);

    const b = map.bounds;
    cam.setBounds(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    cam.setZoom(Phaser.Math.Clamp(store.state.camera.zoom, this.minZoom(), MAX_ZOOM));
    cam.centerOn(store.state.camera.x, store.state.camera.y);

    this.outline = this.add.graphics().setDepth(30);
    this.selRing = this.add.image(0, 0, 'sel_ring').setDepth(39).setVisible(false);
    this.hofFlag = this.add.image(this.store.hof.x, this.store.hof.y, 'hof_flagge').setOrigin(0.2, 1).setDepth(45);
    this.createLabels();
    this.syncMachines();
    store.on('machines', () => this.syncMachines());
    this.syncRivals();
    store.on('rivals', () => { this.syncRivals(); this.syncKraftwerke(); });
    this.syncBadges();
    store.on('fields', () => this.syncBadges());
    store.on('energy', () => this.syncKraftwerke());

    this.setupInput();
    this.api = this.makeApi();
    this.onReady(this.api);

    // Nicht `this.time`: Die Phaser-Uhr steht im Hintergrund-Tab, dort würde nicht gespeichert.
    window.setInterval(() => this.persist(), 30000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.persist());
    window.addEventListener('pagehide', () => this.persist());
    this.scale.on('resize', () => this.clampZoom());
  }

  persist(): void {
    this.saveCamera();
    this.persistPrefs();
  }

  private saveCamera(): void {
    const cam = this.cameras.main;
    const c = this.store.state.camera;
    c.x = cam.scrollX + cam.width / 2;
    c.y = cam.scrollY + cam.height / 2;
    c.zoom = cam.zoom;
  }

  minZoom(): number {
    const b = this.store.map.bounds;
    return Math.min(this.scale.width / (b.maxX - b.minX), this.scale.height / (b.maxY - b.minY));
  }

  private clampZoom(): void {
    const cam = this.cameras.main;
    cam.setZoom(Phaser.Math.Clamp(cam.zoom, this.minZoom(), MAX_ZOOM));
  }

  private makeApi(): GameApi {
    const cam = this.cameras.main;
    return {
      l0Canvas: this.chunks.l0Canvas,
      minZoom: () => this.minZoom(),
      maxZoom: MAX_ZOOM,
      centerOn: (x, y, zoom) => {
        if (zoom !== undefined) cam.setZoom(Phaser.Math.Clamp(zoom, this.minZoom(), MAX_ZOOM));
        cam.centerOn(x, y);
      },
      zoomBy: (f) => this.zoomAt(cam.width / 2, cam.height / 2, f),
      showField: (id) => {
        const def = this.store.fieldById.get(id);
        if (!def) return;
        const size = Math.max(def.bbox[2] - def.bbox[0], def.bbox[3] - def.bbox[1]);
        const z = Phaser.Math.Clamp(Math.min(cam.width, cam.height) / (size * 1.8), 1.3, 2.5);
        cam.setZoom(Phaser.Math.Clamp(z, this.minZoom(), MAX_ZOOM));
        cam.centerOn(def.cx, def.cy);
        this.store.select({ type: 'field', id });
      },
      getView: (): Rect => {
        const v = cam.worldView;
        return { minX: v.x, minY: v.y, maxX: v.x + v.width, maxY: v.y + v.height };
      },
      playSfx: (n: SfxName) => this.audio.sfx(n),
      onActionRequest: null,
      openTownhall: null,
    };
  }

  // ---------- Eingabe ----------
  private zoomAt(px: number, py: number, factor: number): void {
    const cam = this.cameras.main;
    const z0 = cam.zoom;
    const z1 = Phaser.Math.Clamp(z0 * factor, this.minZoom(), MAX_ZOOM);
    if (z1 === z0) return;
    const wx = cam.scrollX + cam.width / 2 + (px - cam.width / 2) / z0;
    const wy = cam.scrollY + cam.height / 2 + (py - cam.height / 2) / z0;
    cam.setZoom(z1);
    cam.scrollX = wx - cam.width / 2 - (px - cam.width / 2) / z1;
    cam.scrollY = wy - cam.height / 2 - (py - cam.height / 2) / z1;
  }

  private toWorld(px: number, py: number): [number, number] {
    const cam = this.cameras.main;
    return [cam.scrollX + cam.width / 2 + (px - cam.width / 2) / cam.zoom, cam.scrollY + cam.height / 2 + (py - cam.height / 2) / cam.zoom];
  }

  private fieldAt(x: number, y: number): FieldDef | null {
    for (const f of this.mapRenderer.fields.query({ minX: x, minY: y, maxX: x, maxY: y })) {
      if (pointInField(f.def, x, y)) return f.def;
    }
    return null;
  }

  private setupInput(): void {
    const cam = this.cameras.main;
    const input = this.input;
    input.mouse?.disableContextMenu();
    let down: { x: number; y: number; sx: number; sy: number; moved: boolean } | null = null;
    // Zwei Finger (iPad): Abstand zoomt, die Mitte verschiebt. Ohne zweiten Zeiger kennt Phaser nur einen Finger.
    input.addPointer(1);
    // Phaser zählt sonst auch Finger auf Fenstern und Knöpfen mit. Wird das berührte Element neu gezeichnet, bevor der Finger
    // abhebt, erfährt Phaser davon nichts: Der Finger bliebe für immer liegen, und Verschieben würde zum Zoomen.
    const touch = input.manager.touch;
    if (touch) (touch.isTop ? window.top! : window).removeEventListener('touchstart', touch.onTouchStartWindow as EventListener);
    let pinch: { d: number; x: number; y: number } | null = null;
    const fingers = (): typeof pinch => {
      const a = input.pointer1, b = input.pointer2;
      return a.isDown && b.isDown ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
    };
    const release = () => (pinch = null);

    input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.button !== 0) return;
      pinch = fingers();
      // der zweite Finger macht aus dem Ziehen ein Zoomen: weder verschieben noch klicken
      down = pinch ? null : { x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY, moved: false };
    });
    input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (pinch) {
        const now = fingers();
        if (now && pinch.d > 0) {
          cam.scrollX -= (now.x - pinch.x) / cam.zoom;
          cam.scrollY -= (now.y - pinch.y) / cam.zoom;
          this.zoomAt(now.x, now.y, now.d / pinch.d);
        }
        pinch = now;
        return;
      }
      if (down && p.isDown) {
        const dx = p.x - down.x, dy = p.y - down.y;
        if (!down.moved && Math.hypot(dx, dy) >= 5) down.moved = true;
        if (down.moved) {
          cam.scrollX = down.sx - dx / cam.zoom;
          cam.scrollY = down.sy - dy / cam.zoom;
        }
        return;
      }
      const [wx, wy] = this.toWorld(p.x, p.y);
      this.hoverId = this.fieldAt(wx, wy)?.id ?? null;
    });
    input.on('pointerup', (p: Phaser.Input.Pointer) => {
      release();
      if (p.button !== 0 || !down) return;
      const wasClick = !down.moved;
      down = null;
      if (wasClick) this.handleClick(p);
    });
    input.on('pointerupoutside', release);
    input.on('gameout', () => (this.hoverId = null));
    input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      this.zoomAt(p.x, p.y, Math.exp(-Phaser.Math.Clamp(dy, -150, 150) * WHEEL_ZOOM_PER_PX));
    });

    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    };
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      const k = e.key.toLowerCase();
      if (k === '+' || k === '=') this.zoomAt(cam.width / 2, cam.height / 2, 1.15);
      else if (k === '-') this.zoomAt(cam.width / 2, cam.height / 2, 1 / 1.15);
      else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) {
        if (k.startsWith('arrow')) e.preventDefault();
        this.keys.add(k);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private handleClick(p: Phaser.Input.Pointer): void {
    const store = this.store;
    const [wx, wy] = this.toWorld(p.x, p.y);
    const radius = CLICK_RADIUS_PX / this.cameras.main.zoom;
    let best: string | null = null;
    let bestD = radius;
    for (const m of store.state.machines) {
      const lage = this.fahrten.lage.get(m.id) ?? m;
      const d = Math.hypot(lage.x - wx, lage.y - wy);
      if (d <= bestD) { bestD = d; best = m.id; }
    }
    if (best) {
      store.select({ type: 'machine', id: best });
      this.audio.sfx('select');
      return;
    }
    const th = store.map.townhall;
    if (store.selection?.type !== 'machine' && Math.hypot(th.x - wx, th.y - wy) <= (STATION_PX / 2) / this.cameras.main.zoom) {
      this.api.openTownhall?.();
      this.audio.sfx('select');
      return;
    }
    const plant = store.map.kraftwerke.find((k) => Math.hypot(k.x - wx, k.y - wy) <= (STATION_PX / 2) / this.cameras.main.zoom);
    if (plant) {
      store.select({ type: 'kraftwerk', id: plant.id });
      this.audio.sfx('select');
      return;
    }
    const station = store.map.stations.find((s) => Math.hypot(s.x - wx, s.y - wy) <= (STATION_PX / 2) / this.cameras.main.zoom);
    if (station) {
      store.select({ type: 'tankstelle', id: station.id });
      this.audio.sfx('select');
      return;
    }
    // Manche Betriebe liegen dicht beieinander (Edeka und Bäckerei im selben Haus): Der nächste zählt
    let buyer: (typeof store.map.abnehmer)[number] | null = null;
    let nearest = (STATION_PX / 2) / this.cameras.main.zoom;
    for (const b of store.map.abnehmer) {
      const d = Math.hypot(b.x - wx, b.y - wy);
      if (d <= nearest) [buyer, nearest] = [b, d];
    }
    if (buyer) {
      store.select({ type: 'abnehmer', id: buyer.id });
      this.audio.sfx('select');
      return;
    }
    const field = this.fieldAt(wx, wy);
    if (field) {
      const sel = store.selection;
      if (sel?.type === 'machine') {
        const ev = p.event as MouseEvent;
        this.api.onActionRequest?.(sel.id, field.id, ev.clientX, ev.clientY);
      } else {
        store.select({ type: 'field', id: field.id });
        this.audio.sfx('select');
      }
      return;
    }
    store.select(null);
  }

  // ---------- Darstellung ----------
  private createLabels(): void {
    const style = (px: number): Phaser.Types.GameObjects.Text.TextStyle => ({
      fontFamily: FONT.replace(/"/g, ''), fontSize: `${px}px`, color: TEXT_COLOR, stroke: TEXT_HALO, strokeThickness: 5,
    });
    for (const p of this.store.map.places) {
      const village = p.kind === 'village';
      const t = this.add.text(p.x, p.y, p.name, style(village ? 28 : 18)).setOrigin(0.5).setDepth(50);
      this.labels.push({ text: t, minZoom: village ? 0 : 0.3 });
    }
    for (const s of this.store.map.stations) {
      const img = this.add.image(s.x, s.y, 'tankstelle').setDepth(37);
      const label = this.add.text(s.x, s.y, `Tankstelle ${s.name}`, style(16)).setOrigin(0.5, 0).setDepth(50);
      this.stationIcons.push({ img, label, x: s.x, y: s.y });
    }
    const th = this.store.map.townhall;
    this.townhallIcon = {
      img: this.add.image(th.x, th.y, 'rathaus').setDepth(37),
      label: this.add.text(th.x, th.y, th.name, style(16)).setOrigin(0.5, 0).setDepth(50),
    };
    for (const b of this.store.map.abnehmer) {
      const img = this.add.image(b.x, b.y, b.kind).setDepth(37);
      const label = this.add.text(b.x, b.y, b.label, style(16)).setOrigin(0.5, 0).setDepth(50);
      this.abnehmerIcons.push({ img, label, x: b.x, y: b.y });
    }
    for (const k of this.store.map.kraftwerke) {
      const img = this.add.image(k.x, k.y, k.kind).setDepth(37);
      const label = this.add.text(k.x, k.y, k.label, style(16)).setOrigin(0.5, 0).setDepth(50);
      this.kraftwerkIcons.push({ img, label, x: k.x, y: k.y, id: k.id });
    }
    this.syncKraftwerke();
    const hof = this.store.hof;
    const t = this.add.text(hof.x, hof.y + 8, 'Dein Hof', style(18)).setOrigin(0.5, 0).setDepth(50);
    this.labels.push({ text: t, minZoom: 0.3 });
  }

  private syncMachines(): void {
    const machines = this.store.state.machines;
    const ids = new Set(machines.map((m) => m.id));
    for (const [id, img] of this.machineSprites) {
      if (!ids.has(id)) {
        img.destroy();
        this.machineSprites.delete(id);
        this.beacons.get(id)?.destroy();
        this.beacons.delete(id);
      }
    }
    for (const m of machines) {
      if (this.machineSprites.has(m.id)) continue;
      const img = this.add.image(m.x, m.y, MACHINES[m.type].sprite).setDepth(40);
      this.machineSprites.set(m.id, img);
      this.beacons.set(m.id, this.add.image(m.x, m.y, 'beacon').setDepth(41).setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
    }
  }

  /** Maschinen der Mitspieler: blass, nicht anklickbar. */
  private syncRivals(): void {
    const want = new Map<string, { type: keyof typeof MACHINES; x: number; y: number }>();
    for (const r of this.store.world.rivals()) for (const m of r.machines) want.set(`${r.id}/${m.id}`, m);
    for (const [key, img] of this.rivalSprites) {
      if (!want.has(key)) {
        img.destroy();
        this.rivalSprites.delete(key);
      }
    }
    for (const [key, m] of want) {
      if (this.rivalSprites.has(key)) continue;
      this.rivalSprites.set(key, this.add.image(m.x, m.y, MACHINES[m.type].sprite).setAlpha(0.45).setDepth(39));
    }
  }

  /** Symbole auf zugeordneten Feldern: welche Maschine übernimmt dort die Arbeit. */
  /** Gekaufte Kraftwerke voll sichtbar, die zum Kauf stehenden blasser. */
  private syncKraftwerke(): void {
    for (const k of this.kraftwerkIcons) {
      const owned = this.store.state.energie.plants.includes(k.id);
      k.img.setAlpha(owned ? 1 : 0.6);
      k.label.setAlpha(owned ? 1 : 0.75);
    }
  }

  private syncBadges(): void {
    const st = this.store.state;
    const items: { id: string; cx: number; cy: number; keys: string[] }[] = [];
    for (const [id, fs] of Object.entries(st.fields)) {
      if (!fs.owned) continue;
      const def = this.store.fieldById.get(id);
      if (!def) continue;
      const keys: string[] = [];
      for (const action of actionsForKind(def.kind)) {
        const m = st.machines.find((x) => x.id === fs.assigned[action]);
        if (m) keys.push(badgeKey(MACHINES[m.type].sprite));
      }
      if (keys.length) items.push({ id, cx: def.cx, cy: def.cy, keys });
    }
    const sig = items.map((i) => `${i.id}:${i.keys.join(',')}`).join('|');
    if (sig === this.badgeSig) return;
    this.badgeSig = sig;
    for (const b of this.badges) b.img.destroy();
    this.badges = [];
    for (const it of items) {
      it.keys.forEach((key, k) => {
        const img = this.add.image(it.cx, it.cy, key).setDepth(38);
        this.badges.push({ img, fx: it.cx, fy: it.cy, dx: (k - (it.keys.length - 1) / 2) * BADGE_GAP_PX });
      });
    }
    this.lastScale = -1; // Größe/Sichtbarkeit im nächsten Frame setzen
  }

  private drawOutline(): void {
    const sel = this.store.selection;
    const ids: string[] = [];
    if (sel?.type === 'field') ids.push(sel.id);
    if (this.hoverId && !ids.includes(this.hoverId)) ids.push(this.hoverId);
    const zoom = this.cameras.main.zoom;
    const key = ids.join('|') + '@' + zoom.toFixed(3);
    if (key === this.outlineKey) return;
    this.outlineKey = key;
    const g = this.outline;
    g.clear();
    g.lineStyle(3 / zoom, Phaser.Display.Color.HexStringToColor(HOVER_OUTLINE).color, 1);
    for (const id of ids) {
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
  }

  update(): void {
    // rawDelta: Phaser glättet `delta` bei < 5 fps auf 16 ms, das würde die Simulation verlangsamen
    const dt = this.game.loop.rawDelta / 1000;
    if (this.store.state.speed > 0) this.fahrten.update(dt); // in der Pause liefe die Anzeige ihrem Puffer voraus
    const cam = this.cameras.main;
    const store = this.store;

    // Tastatur-Verschieben
    if (this.keys.size) {
      const v = (PAN_SPEED * dt) / cam.zoom;
      if (this.keys.has('arrowleft') || this.keys.has('a')) cam.scrollX -= v;
      if (this.keys.has('arrowright') || this.keys.has('d')) cam.scrollX += v;
      if (this.keys.has('arrowup') || this.keys.has('w')) cam.scrollY -= v;
      if (this.keys.has('arrowdown') || this.keys.has('s')) cam.scrollY += v;
    }

    this.chunks.update();
    this.overlays.update();
    this.audio.update();
    this.drawOutline();

    // Sprites
    const zoom = cam.zoom;
    const extra = Phaser.Math.Clamp(1 / zoom, 1, 3);
    const sel = store.selection;
    this.selRing.setVisible(false);
    const t = this.time.now / 1000;
    const running = store.state.speed > 0;
    for (const m of store.state.machines) {
      const img = this.machineSprites.get(m.id);
      if (!img) continue;
      const lage = this.fahrten.lage.get(m.id);
      const x = lage?.x ?? m.x, y = lage?.y ?? m.y, h = lage?.h ?? m.heading;
      const length = spriteLength(MACHINES[m.type].sprite);
      const s = (length / img.width) * extra;
      const active = m.status !== 'bereit' && running;
      // leichtes Rütteln bei der Fahrt, stärker bei der Feldarbeit
      const shake = active ? Math.sin(t * (m.status === 'arbeit' ? 26 : 16) + m.parkSlot) * (m.status === 'arbeit' ? 0.022 : 0.01) : 0;
      img.setPosition(x, y).setRotation(h + shake).setScale(s);
      if (sel?.type === 'machine' && sel.id === m.id) {
        this.selRing.setVisible(true).setPosition(x, y).setRotation(h).setScale((length / img.width) * extra * 1.25);
      }
      const beacon = this.beacons.get(m.id);
      const off = beaconOffset(MACHINES[m.type].sprite);
      if (beacon && off) {
        beacon.setVisible(m.status !== 'bereit');
        if (m.status !== 'bereit') {
          const k = s;
          const c = Math.cos(h), sn = Math.sin(h);
          beacon.setPosition(x + (off[0] * c - off[1] * sn) * k, y + (off[0] * sn + off[1] * c) * k);
          beacon.setScale((18 / beacon.width) * extra);
          beacon.setAlpha(running ? 0.35 + 0.65 * Math.max(0, Math.sin(t * 7)) : 0.6);
        }
      }
    }
    for (const r of store.world.rivals()) {
      for (const m of r.machines) {
        const key = `${r.id}/${m.id}`;
        const img = this.rivalSprites.get(key);
        if (!img) continue;
        const lage = this.fahrten.lage.get(key);
        img.setPosition(lage?.x ?? m.x, lage?.y ?? m.y).setRotation(lage?.h ?? m.heading).setScale((spriteLength(MACHINES[m.type].sprite) / img.width) * extra);
      }
    }
    this.hofFlag.setScale((24 / this.hofFlag.height) * extra);

    // Beschriftungen konstant groß
    if (zoom !== this.lastScale) {
      this.lastScale = zoom;
      for (const l of this.labels) {
        l.text.setScale(1 / zoom);
        l.text.setVisible(zoom >= l.minZoom);
      }
      for (const b of this.abnehmerIcons) {
        b.img.setScale(STATION_PX / b.img.width / zoom).setVisible(zoom >= STATION_MIN_ZOOM);
        b.label.setScale(1 / zoom).setPosition(b.x, b.y + (STATION_PX / 2 + 2) / zoom).setVisible(zoom >= STATION_LABEL_MIN_ZOOM);
      }
      for (const k of this.kraftwerkIcons) {
        k.img.setScale(STATION_PX / k.img.width / zoom).setVisible(zoom >= STATION_MIN_ZOOM);
        k.label.setScale(1 / zoom).setPosition(k.x, k.y + (STATION_PX / 2 + 2) / zoom).setVisible(zoom >= STATION_LABEL_MIN_ZOOM);
      }
      if (this.townhallIcon) {
        const th = this.store.map.townhall;
        this.townhallIcon.img.setScale(STATION_PX / this.townhallIcon.img.width / zoom).setVisible(zoom >= STATION_MIN_ZOOM);
        this.townhallIcon.label.setScale(1 / zoom).setPosition(th.x, th.y + (STATION_PX / 2 + 2) / zoom).setVisible(zoom >= STATION_LABEL_MIN_ZOOM);
      }
      for (const s of this.stationIcons) {
        s.img.setScale(STATION_PX / s.img.width / zoom).setVisible(zoom >= STATION_MIN_ZOOM);
        s.label.setScale(1 / zoom).setPosition(s.x, s.y + (STATION_PX / 2 + 2) / zoom).setVisible(zoom >= STATION_LABEL_MIN_ZOOM);
      }
      for (const b of this.badges) {
        b.img.setScale(BADGE_PX / b.img.width / zoom).setPosition(b.fx + b.dx / zoom, b.fy).setVisible(zoom >= BADGE_MIN_ZOOM);
      }
    }

    this.camSaveAcc += dt;
    if (this.camSaveAcc >= 1) {
      this.camSaveAcc = 0;
      this.saveCamera();
    }
  }
}
