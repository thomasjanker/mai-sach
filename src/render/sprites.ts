import Phaser from 'phaser';
import rough from 'roughjs';
import type { RoughCanvas } from 'roughjs/bin/canvas';

export const SPRITE_LENGTH_M = 28;

function paintSprite(key: string): HTMLCanvasElement {
  const p = SPRITES[key]!;
  const canvas = document.createElement('canvas');
  canvas.width = p.w;
  canvas.height = p.h;
  p.paint(rough.canvas(canvas), p.w, p.h, canvas.getContext('2d')!);
  return canvas;
}

const urls = new Map<string, string>();

/**
 * Bild einer Maschine für die Oberfläche, auch ohne laufendes Spiel (Anleitung auf der Startseite).
 * Gemerkt wird die Bilddatei, nicht die Zeichenfläche: Safari auf dem iPad verwirft bei knappem Speicher den Inhalt von Zeichenflächen.
 */
export function spriteImage(key: string): { url: string; w: number; h: number } {
  let url = urls.get(key);
  if (!url) urls.set(key, (url = paintSprite(key).toDataURL()));
  const { w, h } = SPRITES[key]!;
  return { url, w, h };
}

const INK = '#2b2b2b';
const GLASS = '#a9dcf2';
const ROOF = '#f8f4e6';
const BEACON = '#ffb300';

type Ctx = CanvasRenderingContext2D;
type Painter = (rc: RoughCanvas, w: number, h: number, ctx: Ctx) => void;

interface SpriteSpec {
  w: number;
  h: number;
  paint: Painter;
  /** Position der Rundumleuchte in Sprite-Pixeln (leuchtet, solange die Maschine unterwegs ist). */
  beacon?: [number, number];
  /** Hintergrundfarbe des Feld-Symbols. */
  badge?: string;
  /** Länge auf der Karte relativ zu SPRITE_LENGTH_M (Standard 1). */
  scale?: number;
}

function box(rc: RoughCanvas, x: number, y: number, w: number, h: number, fill: string, seed: number, rough_ = 0.7, stroke = 1.5): void {
  rc.rectangle(x, y, w, h, { fill, fillStyle: 'solid', stroke: INK, strokeWidth: stroke, roughness: rough_, seed });
}

/** Weicher Schatten rund um den Rumpf. */
function halo(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(40, 30, 10, 0.2)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(w, h) / 2.5);
  ctx.fill();
  ctx.restore();
}

/** Reifen in der Draufsicht: dunkles Profil, Stollen und bunte Felge am Außenrand. */
function tire(rc: RoughCanvas, ctx: Ctx, x: number, y: number, w: number, h: number, rim: string, outer: 'top' | 'bottom', seed: number): void {
  box(rc, x, y, w, h, '#2e2e2e', seed, 0.5);
  ctx.save();
  ctx.strokeStyle = '#6a6a6a';
  ctx.lineWidth = 1.2;
  for (let tx = x + 3; tx < x + w - 1; tx += 4) {
    ctx.beginPath();
    ctx.moveTo(tx, y + 2);
    ctx.lineTo(tx, y + h - 2);
    ctx.stroke();
  }
  ctx.fillStyle = rim;
  const rh = Math.max(2.5, h * 0.18);
  ctx.fillRect(x + 2, outer === 'top' ? y + 1 : y + h - 1 - rh, w - 4, rh);
  ctx.restore();
}

function glassRoof(rc: RoughCanvas, x: number, y: number, w: number, h: number, seed: number): void {
  box(rc, x, y, w, h, GLASS, seed);
  box(rc, x + w * 0.12, y + h * 0.14, w * 0.76, h * 0.72, ROOF, seed + 1, 0.5, 1.2);
}

function headlight(rc: RoughCanvas, x: number, y: number, seed: number): void {
  rc.circle(x, y, 5, { fill: '#fff3a0', fillStyle: 'solid', stroke: INK, strokeWidth: 1, roughness: 0.3, seed });
}

function beaconDot(rc: RoughCanvas, x: number, y: number, seed: number): void {
  rc.circle(x, y, 7, { fill: BEACON, fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.3, seed });
}

interface TractorLook {
  body: string;
  stripe: string;
  rim: string;
  rear: 'saat' | 'maeh';
  rearWide: number;
}

function tractor(look: TractorLook): Painter {
  return (rc, w, h, ctx) => {
    const cy = h / 2;
    halo(ctx, 2, 3, w - 4, h - 6);
    // Heckgerät unter dem Rumpf
    if (look.rear === 'saat') {
      const rw = look.rearWide;
      box(rc, 1, cy - rw / 2, w * 0.16, rw, '#6f7f8c', 7);
      box(rc, 4, cy - rw / 2 + 3, w * 0.07, rw - 6, '#e0a526', 8, 0.5, 1.2); // Saatkasten
      ctx.save();
      ctx.strokeStyle = '#b8322a';
      ctx.lineWidth = 2;
      for (let y = cy - rw / 2 + 4; y < cy + rw / 2 - 2; y += 6) {
        ctx.beginPath();
        ctx.moveTo(w * 0.16, y);
        ctx.lineTo(w * 0.22, y);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      rc.line(w * 0.42, cy + h * 0.2, w * 0.4, h - 11, { stroke: INK, strokeWidth: 2.5, roughness: 0.5, seed: 9 });
      box(rc, w * 0.1, h - 12, w * 0.6, 10, '#ee5a24', 10);
      ctx.save();
      ctx.fillStyle = '#ffd23f';
      for (let x = w * 0.1 + 4; x < w * 0.7 - 6; x += 12) ctx.fillRect(x, h - 10, 5, 6);
      ctx.restore();
    }
    // Reifen
    tire(rc, ctx, w * 0.16, 1, w * 0.3, h * 0.26, look.rim, 'top', 1);
    tire(rc, ctx, w * 0.16, h - 1 - h * 0.26, w * 0.3, h * 0.26, look.rim, 'bottom', 2);
    tire(rc, ctx, w * 0.7, h * 0.09, w * 0.16, h * 0.2, look.rim, 'top', 3);
    tire(rc, ctx, w * 0.7, h - h * 0.09 - h * 0.2, w * 0.16, h * 0.2, look.rim, 'bottom', 4);
    // Motorhaube mit Streifen, Kühlergrill, Scheinwerfern
    box(rc, w * 0.4, cy - h * 0.19, w * 0.55, h * 0.38, look.body, 5);
    ctx.save();
    ctx.fillStyle = look.stripe;
    ctx.fillRect(w * 0.43, cy - 2.5, w * 0.44, 5);
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(w * 0.9, cy - h * 0.15, w * 0.04, h * 0.3);
    ctx.strokeStyle = '#9a9a9a';
    ctx.lineWidth = 1;
    for (let y = cy - h * 0.12; y <= cy + h * 0.12; y += 4) {
      ctx.beginPath();
      ctx.moveTo(w * 0.9, y);
      ctx.lineTo(w * 0.94, y);
      ctx.stroke();
    }
    ctx.restore();
    headlight(rc, w * 0.93, cy - h * 0.13, 6);
    headlight(rc, w * 0.93, cy + h * 0.13, 7);
    rc.circle(w * 0.6, cy - h * 0.12, 5, { fill: '#555', fillStyle: 'solid', stroke: INK, strokeWidth: 1, roughness: 0.3, seed: 8 }); // Auspuff
    // Kabine
    glassRoof(rc, w * 0.2, cy - h * 0.3, w * 0.3, h * 0.6, 11);
    beaconDot(rc, w * 0.27, cy, 13);
  };
}

interface CombineLook {
  body: string;
  trim: string;
  headerW: number;
  headerH: number;
}

function combine(look: CombineLook): Painter {
  return (rc, w, h, ctx) => {
    const cy = h / 2;
    halo(ctx, 2, 3, w - 4, h - 6);
    // Entladeschnecke
    rc.line(w * 0.34, cy - h * 0.16, w * 0.1, 3, { stroke: INK, strokeWidth: 6, roughness: 0.4, seed: 20 });
    rc.line(w * 0.34, cy - h * 0.16, w * 0.1, 3, { stroke: look.trim, strokeWidth: 3.5, roughness: 0.4, seed: 21 });
    // Räder: groß vorn, klein hinten
    tire(rc, ctx, w * 0.5, 1, w * 0.28, h * 0.2, look.trim, 'top', 1);
    tire(rc, ctx, w * 0.5, h - 1 - h * 0.2, w * 0.28, h * 0.2, look.trim, 'bottom', 2);
    tire(rc, ctx, w * 0.04, h * 0.1, w * 0.14, h * 0.15, look.trim, 'top', 3);
    tire(rc, ctx, w * 0.04, h - h * 0.1 - h * 0.15, w * 0.14, h * 0.15, look.trim, 'bottom', 4);
    // Motorblock hinten und Rumpf
    box(rc, w * 0.04, cy - h * 0.22, w * 0.2, h * 0.44, look.trim, 5);
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    for (let y = cy - h * 0.16; y <= cy + h * 0.16; y += 5) {
      ctx.beginPath();
      ctx.moveTo(w * 0.07, y);
      ctx.lineTo(w * 0.21, y);
      ctx.stroke();
    }
    ctx.restore();
    box(rc, w * 0.2, cy - h * 0.3, w * 0.6, h * 0.6, look.body, 6);
    // Korntank mit goldenem Getreide
    box(rc, w * 0.26, cy - h * 0.22, w * 0.34, h * 0.44, '#f0cd5c', 7, 0.9);
    ctx.save();
    ctx.strokeStyle = '#c9a032';
    ctx.lineWidth = 1.2;
    for (let x = w * 0.29; x < w * 0.58; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, cy - h * 0.17);
      ctx.lineTo(x + 2, cy + h * 0.17);
      ctx.stroke();
    }
    ctx.restore();
    // Kabine vorn
    glassRoof(rc, w * 0.62, cy - h * 0.2, w * 0.2, h * 0.4, 8);
    beaconDot(rc, w * 0.72, cy, 9);
    // Schneidwerk mit Haspel
    const hx = w - look.headerW;
    box(rc, hx, cy - look.headerH / 2, look.headerW, look.headerH, '#f4c20d', 10);
    ctx.save();
    ctx.strokeStyle = '#b98a00';
    ctx.lineWidth = 1.6;
    for (let y = cy - look.headerH / 2 + 4; y < cy + look.headerH / 2 - 1; y += 6) {
      ctx.beginPath();
      ctx.moveTo(hx + 2, y);
      ctx.lineTo(w - 2, y);
      ctx.stroke();
    }
    ctx.fillStyle = look.trim;
    ctx.fillRect(hx, cy - look.headerH / 2, look.headerW, 3);
    ctx.fillRect(hx, cy + look.headerH / 2 - 3, look.headerW, 3);
    ctx.restore();
  };
}

interface HarvesterLook {
  body: string;
  crane: string;
  rim: string;
}

/** Kartoffelroder: vorn das Rodeaggregat mit Scharen, dahinter Kabine und ein Bunker voller Kartoffeln. */
const potatoHarvester: Painter = (rc, w, h, ctx) => {
  const cy = h / 2;
  halo(ctx, 2, 3, w - 4, h - 6);
  for (const [x, o, seed] of [[0.1, 'top', 60], [0.1, 'bottom', 61], [0.52, 'top', 62], [0.52, 'bottom', 63]] as const)
    tire(rc, ctx, w * x, o === 'top' ? 1 : h - 1 - h * 0.2, w * 0.24, h * 0.2, '#f4f1e8', o, seed);
  // Rodeaggregat: breiter Rahmen mit vier Scharen
  box(rc, w * 0.8, cy - h * 0.42, w * 0.1, h * 0.84, '#6f7f8c', 64);
  for (const y of [-0.32, -0.11, 0.11, 0.32]) {
    rc.polygon([[w * 0.9, cy + h * y - 5], [w * 0.99, cy + h * y], [w * 0.9, cy + h * y + 5]], { fill: '#c9ced3', fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.4, seed: 65 });
  }
  box(rc, w * 0.04, cy - h * 0.32, w * 0.76, h * 0.64, '#c8452f', 66);
  box(rc, w * 0.09, cy - h * 0.24, w * 0.42, h * 0.48, '#7a5a3a', 67); // Bunker
  for (let i = 0; i < 15; i++) {
    rc.ellipse(w * (0.14 + 0.08 * (i % 5)), cy + h * (0.15 * (Math.floor(i / 5) - 1)) + (i % 2) * 2, 9, 7, { fill: '#d9b36c', fillStyle: 'solid', stroke: '#6b4721', strokeWidth: 1, roughness: 0.5, seed: 68 + i });
  }
  glassRoof(rc, w * 0.57, cy - h * 0.22, w * 0.2, h * 0.44, 90);
  beaconDot(rc, w * 0.67, cy, 92);
};

/** Maishäcksler: vorn das Maisgebiss, hinter der Kabine das lange Auswurfrohr. */
const forageHarvester: Painter = (rc, w, h, ctx) => {
  const cy = h / 2;
  halo(ctx, 2, 3, w - 4, h - 6);
  // Räder: groß vorn, klein hinten
  tire(rc, ctx, w * 0.5, 1, w * 0.26, h * 0.24, '#ffd60a', 'top', 200);
  tire(rc, ctx, w * 0.5, h - 1 - h * 0.24, w * 0.26, h * 0.24, '#ffd60a', 'bottom', 201);
  tire(rc, ctx, w * 0.08, h * 0.1, w * 0.14, h * 0.17, '#ffd60a', 'top', 202);
  tire(rc, ctx, w * 0.08, h - h * 0.1 - h * 0.17, w * 0.14, h * 0.17, '#ffd60a', 'bottom', 203);
  box(rc, w * 0.06, cy - h * 0.28, w * 0.72, h * 0.56, '#2b8f5a', 204); // Rumpf
  box(rc, w * 0.76, cy - h * 0.2, w * 0.12, h * 0.4, '#6f7f8c', 205); // Einzug
  glassRoof(rc, w * 0.56, cy - h * 0.22, w * 0.2, h * 0.44, 206);
  // Auswurfrohr nach hinten
  rc.line(w * 0.5, cy, w * 0.2, h * 0.12, { stroke: INK, strokeWidth: 9, roughness: 0.4, seed: 208 });
  rc.line(w * 0.5, cy, w * 0.2, h * 0.12, { stroke: '#f08a1c', strokeWidth: 6, roughness: 0.4, seed: 209 });
  rc.circle(w * 0.2, h * 0.12, 9, { fill: '#f08a1c', fillStyle: 'solid', stroke: INK, strokeWidth: 1.5, roughness: 0.3, seed: 210 });
  // Maisgebiss über die volle Höhe mit Spitzen
  box(rc, w * 0.86, 2, w * 0.07, h - 4, '#c8452f', 211);
  for (let i = 0; i < 5; i++) {
    const y = h * (0.1 + 0.2 * i);
    rc.polygon([[w * 0.93, y - 5], [w * 0.995, y], [w * 0.93, y + 5]], { fill: '#f4c20d', fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.4, seed: 212 + i });
  }
  beaconDot(rc, w * 0.66, cy, 217);
};

/** Lieferwagen: weißer Kasten mit blauem Streifen, Windschutzscheibe und kurze Haube vorn. */
const van: Painter = (rc, w, h, ctx) => {
  const cy = h / 2;
  halo(ctx, 2, 3, w - 4, h - 6);
  for (const [x, o, seed] of [[0.14, 'top', 70], [0.14, 'bottom', 71], [0.7, 'top', 72], [0.7, 'bottom', 73]] as const)
    tire(rc, ctx, w * x, o === 'top' ? 2 : h - 2 - h * 0.18, w * 0.17, h * 0.18, '#d8d8d8', o, seed);
  box(rc, w * 0.78, cy - h * 0.32, w * 0.19, h * 0.64, '#eef5f9', 74); // Haube
  box(rc, w * 0.03, cy - h * 0.38, w * 0.78, h * 0.76, '#eef5f9', 75); // Kasten
  ctx.save();
  ctx.fillStyle = '#2b8fd9';
  ctx.fillRect(w * 0.05, cy - 4, w * 0.6, 8); // Streifen
  ctx.strokeStyle = '#b9ccd6';
  ctx.lineWidth = 1.2;
  for (const x of [0.2, 0.36, 0.52]) {
    ctx.beginPath();
    ctx.moveTo(w * x, cy - h * 0.32);
    ctx.lineTo(w * x, cy - 6);
    ctx.moveTo(w * x, cy + 6);
    ctx.lineTo(w * x, cy + h * 0.32);
    ctx.stroke();
  }
  ctx.restore();
  box(rc, w * 0.7, cy - h * 0.3, w * 0.1, h * 0.6, GLASS, 76); // Windschutzscheibe
  headlight(rc, w * 0.95, cy - h * 0.22, 77);
  headlight(rc, w * 0.95, cy + h * 0.22, 78);
};

const harvester = (look: HarvesterLook): Painter => (rc, w, h, ctx) => {
  const cy = h / 2;
  halo(ctx, 2, 3, w - 4, h - 6);
  // Stammstapel hinten
  for (const [x, y] of [[0.05, -0.18], [0.05, 0.0], [0.05, 0.18]] as const) {
    rc.circle(w * x + 6, cy + h * y, 9, { fill: '#a8743a', fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.4, seed: 30 });
    rc.circle(w * x + 6, cy + h * y, 4, { fill: '#d9ab6a', fillStyle: 'solid', stroke: '#6b4721', strokeWidth: 0.8, roughness: 0.3, seed: 31 });
  }
  for (const [x, y, o] of [[0.2, 0.02, 'top'], [0.2, 0.74, 'bottom'], [0.56, 0.02, 'top'], [0.56, 0.74, 'bottom']] as const)
    tire(rc, ctx, w * x, h * y, w * 0.22, h * 0.24, look.rim, o, 1);
  box(rc, w * 0.14, cy - h * 0.28, w * 0.6, h * 0.56, look.body, 2);
  ctx.save();
  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(w * 0.16, cy - 2.5, w * 0.34, 5);
  ctx.restore();
  glassRoof(rc, w * 0.5, cy - h * 0.22, w * 0.22, h * 0.44, 3);
  beaconDot(rc, w * 0.58, cy, 4);
  // Kranarm mit Greifer
  rc.line(w * 0.72, cy, w * 0.9, h * 0.16, { stroke: INK, strokeWidth: 7, roughness: 0.4, seed: 5 });
  rc.line(w * 0.72, cy, w * 0.9, h * 0.16, { stroke: look.crane, strokeWidth: 4, roughness: 0.4, seed: 6 });
  rc.line(w * 0.9, h * 0.16, w * 0.97, h * 0.34, { stroke: INK, strokeWidth: 6, roughness: 0.4, seed: 7 });
  rc.line(w * 0.9, h * 0.16, w * 0.97, h * 0.34, { stroke: look.crane, strokeWidth: 3, roughness: 0.4, seed: 8 });
  rc.circle(w * 0.97, h * 0.36, 9, { fill: '#555', fillStyle: 'solid', stroke: INK, strokeWidth: 1.5, roughness: 0.4, seed: 9 });
};

const SPRITES: Record<string, SpriteSpec> = {
  traktor_saat: {
    w: 96, h: 56, beacon: [96 * 0.27, 28], badge: '#e6d3a3',
    paint: tractor({ body: '#33b24a', stripe: '#ffd60a', rim: '#ffd60a', rear: 'saat', rearWide: 44 }),
  },
  maehdrescher: {
    w: 112, h: 72, beacon: [112 * 0.72, 36], badge: '#f3dc8a',
    paint: combine({ body: '#33b24a', trim: '#f08a1c', headerW: 14, headerH: 66 }),
  },
  roder: { w: 112, h: 64, beacon: [112 * 0.67, 32], badge: '#d9c3a0', paint: potatoHarvester },
  haecksler: { w: 112, h: 68, beacon: [112 * 0.66, 34], badge: '#c9dfa0', paint: forageHarvester },
  traktor_maehwerk: {
    w: 96, h: 64, beacon: [96 * 0.27, 32], badge: '#cfe3a1',
    paint: tractor({ body: '#ee7d1a', stripe: '#f8f4e6', rim: '#2b8fd9', rear: 'maeh', rearWide: 0 }),
  },
  harvester: { w: 112, h: 64, beacon: [112 * 0.58, 32], badge: '#d7bf93', paint: harvester({ body: '#f2b81c', crane: '#ee6a1f', rim: '#d93a2b' }) },
  lieferwagen: { w: 112, h: 54, beacon: [112 * 0.75, 27], badge: '#cfe6f2', paint: van },
  hof_flagge: {
    w: 48, h: 64,
    paint: (rc) => {
      rc.line(10, 60, 10, 4, { stroke: '#5a3b1e', strokeWidth: 4, roughness: 0.6, seed: 1 });
      rc.polygon([[12, 6], [44, 16], [12, 28]], { fill: '#2f5fa8', fillStyle: 'solid', stroke: INK, strokeWidth: 1.5, roughness: 0.8, seed: 2 });
    },
  },
};

/** Länge des Sprites auf der Karte in Metern. */
export const spriteLength = (key: string): number => SPRITE_LENGTH_M * (SPRITES[key]?.scale ?? 1);

/** Versatz der Rundumleuchte vom Spritemittelpunkt in Sprite-Pixeln. */
export function beaconOffset(key: string): [number, number] | null {
  const s = SPRITES[key];
  if (!s?.beacon) return null;
  return [s.beacon[0] - s.w / 2, s.beacon[1] - s.h / 2];
}

export const badgeKey = (spriteKey: string): string => `badge_${spriteKey}`;
export const BADGE_TEXTURE_PX = 64;

export function createSprites(scene: Phaser.Scene): void {
  createSelectionRing(scene);
  for (const [key, p] of Object.entries(SPRITES)) {
    const canvas = paintSprite(key);
    scene.textures.addCanvas(key, canvas);
    if (p.badge) scene.textures.addCanvas(badgeKey(key), makeBadge(canvas, p.badge));
  }
  scene.textures.addCanvas('beacon', makeBeaconGlow());
  scene.textures.addCanvas('tankstelle', makeStationIcon());
  scene.textures.addCanvas('biogas', makeBiogasIcon());
  scene.textures.addCanvas('brauerei', makeBreweryIcon());
  scene.textures.addCanvas('baeckerei', makeBakeryIcon());
  scene.textures.addCanvas('gaststaette', makeRestaurantIcon());
  scene.textures.addCanvas('holzbetrieb', makeWoodIcon());
  scene.textures.addCanvas('pferdehof', makeHorseFarmIcon());
  scene.textures.addCanvas('gemuesehof', makeVegetableFarmIcon());
  scene.textures.addCanvas('obsthof', makeOrchardIcon());
  scene.textures.addCanvas('getraenkemarkt', makeDrinksIcon());
  scene.textures.addCanvas('supermarkt', makeSupermarketIcon());
  scene.textures.addCanvas('viehzucht', makeCattleIcon());
  scene.textures.addCanvas('metzger', makeButcherIcon());
  scene.textures.addCanvas('rathaus', makeTownhallIcon());
  scene.textures.addCanvas('solar', makeSolarIcon());
  scene.textures.addCanvas('wind', makeWindIcon());
}

/** Kartensymbol des Gemüsehofs: Kiste voller Kartoffeln im runden Schild. */
function makeVegetableFarmIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 230 });
  for (const [x, y] of [[24, 22], [38, 21], [18, 30], [31, 28], [45, 30]] as const) {
    rc.ellipse(x, y, 16, 12, { fill: '#d9b36c', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.5, seed: 231 + x });
    rc.circle(x - 2, y - 1, 1.5, { fill: '#8a6430', fillStyle: 'solid', stroke: 'none', roughness: 0.2, seed: 232 + x });
  }
  for (const y of [34, 43]) box(rc, 12, y, 40, 8, '#b5834a', 280 + y, 0.5, 2); // Kistenbretter
  return canvas;
}

/** Kartensymbol des Obsthofs: Apfel mit Blatt und Kirschen im runden Schild. */
function makeOrchardIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 240 });
  rc.line(26, 26, 29, 14, { stroke: '#5a3b1e', strokeWidth: 3, roughness: 0.4, seed: 241 }); // Stiel
  rc.ellipse(36, 16, 14, 8, { fill: '#62b830', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.5, seed: 242 }); // Blatt
  rc.circle(26, 36, 26, { fill: '#d9382b', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.6, seed: 243 }); // Apfel
  rc.circle(21, 31, 5, { fill: '#f4a79f', fillStyle: 'solid', stroke: 'none', roughness: 0.3, seed: 244 });
  for (const [x, y] of [[44, 38], [49, 30]] as const) {
    rc.circle(x, y, 10, { fill: '#3f4f9e', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.4, seed: 245 + x }); // Beeren
  }
  return canvas;
}

/** Kartensymbol des Getränkemarkts: Saftflasche und volles Glas im runden Schild. */
function makeDrinksIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 250 });
  box(rc, 21, 9, 8, 5, '#3f8f3a', 251, 0.3, 1.6); // Verschluss
  rc.polygon([[21, 14], [29, 14], [29, 21], [34, 28], [34, 52], [16, 52], [16, 28], [21, 21]], { fill: '#f08a1c', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.4, seed: 252 }); // Flasche
  box(rc, 16, 33, 18, 11, '#fbf6ea', 253, 0.3, 1.6); // Etikett
  rc.circle(25, 38.5, 7, { fill: '#d9382b', fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.4, seed: 254 });
  rc.polygon([[38, 31], [53, 31], [51, 52], [40, 52]], { fill: '#eef5f9', fillStyle: 'solid', stroke: INK, strokeWidth: 2, roughness: 0.4, seed: 255 }); // Glas
  rc.polygon([[39, 37], [52, 37], [50.5, 51], [40.5, 51]], { fill: '#f7a83a', fillStyle: 'solid', stroke: 'none', roughness: 0.3, seed: 256 });
  rc.line(46, 40, 50, 22, { stroke: '#2b8fd9', strokeWidth: 2.4, roughness: 0.3, seed: 257 }); // Strohhalm
  return canvas;
}

/** Kartensymbol des Supermarkts: voller Einkaufswagen im runden Schild. */
function makeSupermarketIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 260 });
  rc.ellipse(40, 21, 9, 20, { fill: '#d9a45a', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.4, seed: 261 }); // Brot
  rc.circle(30, 23, 12, { fill: '#d9382b', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.4, seed: 262 }); // Apfel
  rc.line(8, 20, 16, 20, { stroke: INK, strokeWidth: 3, roughness: 0.3, seed: 263 }); // Griff
  rc.line(16, 20, 23, 45, { stroke: INK, strokeWidth: 3, roughness: 0.3, seed: 264 });
  rc.polygon([[18, 26], [54, 26], [48, 41], [22, 41]], { fill: '#2b8fd9', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.4, seed: 265 }); // Korb
  for (const x of [28, 36, 44]) rc.line(x, 27, x - 1, 40, { stroke: '#cfe3f7', strokeWidth: 1.6, roughness: 0.2, seed: 266 + x });
  rc.line(23, 45, 49, 45, { stroke: INK, strokeWidth: 3, roughness: 0.3, seed: 267 });
  for (const x of [27, 45]) rc.circle(x, 51, 7, { fill: '#555', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.3, seed: 268 + x });
  return canvas;
}

/** Kartensymbol der Viehzucht: Kuhkopf von vorn im runden Schild. */
function makeCattleIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 300 });
  rc.polygon([[24, 20], [17, 9], [28, 16]], { fill: '#e8dcb5', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.4, seed: 301 }); // Hörner
  rc.polygon([[40, 20], [47, 9], [36, 16]], { fill: '#e8dcb5', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.4, seed: 302 });
  for (const x of [15, 49]) rc.ellipse(x, 24, 15, 9, { fill: '#8a5a2b', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.4, seed: 303 + x }); // Ohren
  rc.ellipse(32, 31, 30, 36, { fill: '#ffffff', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.4, seed: 304 }); // Kopf
  rc.ellipse(39, 24, 12, 13, { fill: '#8a5a2b', fillStyle: 'solid', stroke: 'none', roughness: 0.6, seed: 305 }); // Fleck
  for (const x of [25, 39]) rc.circle(x, 28, 4, { fill: INK, fillStyle: 'solid', stroke: 'none', roughness: 0.2, seed: 306 + x }); // Augen
  rc.ellipse(32, 45, 30, 18, { fill: '#f4a79f', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.4, seed: 307 }); // Maul
  for (const x of [26, 38]) rc.ellipse(x, 45, 4, 6, { fill: '#7a3b36', fillStyle: 'solid', stroke: 'none', roughness: 0.2, seed: 308 + x }); // Nüstern
  return canvas;
}

/** Kartensymbol des Metzgers: Hackbeil und Wurst im runden Schild. */
function makeButcherIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 320 });
  rc.polygon([[13, 13], [40, 13], [40, 31], [16, 31]], { fill: '#cfd6db', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.4, seed: 321 }); // Klinge
  rc.circle(19, 18, 4, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.3, seed: 322 }); // Loch zum Aufhängen
  box(rc, 40, 16, 15, 7, '#8a5a2b', 323, 0.3, 2); // Griff
  rc.path('M 13 38 Q 32 50 51 38 Q 57 43 50 49 Q 32 61 14 49 Q 7 43 13 38 Z', { fill: '#c4473a', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.4, seed: 324 }); // Wurst
  return canvas;
}

/** Kartensymbol des Rathauses: Giebelhaus mit Säulen und Fahne im runden Schild. */
function makeTownhallIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 80 });
  rc.line(32, 7, 32, 20, { stroke: INK, strokeWidth: 2, roughness: 0.4, seed: 81 }); // Fahnenmast
  rc.polygon([[32, 7], [43, 10.5], [32, 14]], { fill: '#2f5fa8', fillStyle: 'solid', stroke: INK, strokeWidth: 1.2, roughness: 0.4, seed: 82 });
  rc.polygon([[11, 28], [32, 17], [53, 28]], { fill: '#b8322a', fillStyle: 'solid', stroke: INK, strokeWidth: 2, roughness: 0.5, seed: 83 }); // Giebel
  box(rc, 14, 28, 36, 20, '#f0e4c4', 84, 0.5, 2); // Hauswand
  for (const x of [17, 26, 38, 46]) box(rc, x - 1.5, 30, 3.5, 16, '#d9cba5', 85 + x, 0.3, 1.2); // Säulen
  box(rc, 28.5, 36, 7, 12, '#7a5a3a', 90, 0.3, 1.5); // Tür
  box(rc, 11, 48, 42, 4, '#9c9c9c', 91, 0.4, 1.5); // Stufen
  return canvas;
}

/** Kartensymbol der Biogasanlage: Fermenter-Kuppel mit Flamme im runden Schild. */
function makeBiogasIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 70 });
  rc.arc(32, 44, 34, 30, Math.PI, 2 * Math.PI, true, { fill: '#8bbf4a', fillStyle: 'solid', stroke: INK, strokeWidth: 2, roughness: 0.5, seed: 71 });
  box(rc, 15, 43, 34, 8, '#8bbf4a', 72, 0.4, 2);
  rc.polygon([[32, 10], [39, 22], [36, 30], [28, 30], [25, 22]], { fill: '#f08a1c', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.5, seed: 73 });
  rc.polygon([[32, 18], [35, 24], [33, 29], [30, 29], [29, 24]], { fill: '#ffd23f', fillStyle: 'solid', stroke: 'none', roughness: 0.3, seed: 74 });
  return canvas;
}

/** Kartensymbol eines Solarfelds: schräge Modulreihe mit Sonne im runden Schild. */
function makeSolarIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 140 });
  rc.circle(44, 18, 12, { fill: '#ffd23f', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.5, seed: 141 }); // Sonne
  rc.polygon([[12, 46], [22, 26], [54, 26], [48, 46]], { fill: '#3a6ea5', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.5, seed: 142 }); // Modul
  rc.line(17, 36, 51, 36, { stroke: '#cfe3f7', strokeWidth: 1.6, roughness: 0.3, seed: 143 });
  for (const x of [28, 38, 47]) rc.line(x - 5, 46, x, 26, { stroke: '#cfe3f7', strokeWidth: 1.6, roughness: 0.3, seed: 144 + x });
  rc.line(30, 46, 30, 54, { stroke: INK, strokeWidth: 3, roughness: 0.4, seed: 160 });
  return canvas;
}

/** Kartensymbol der Windkraftanlage: Turm mit drei Rotorblättern im runden Schild. */
function makeWindIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 170 });
  rc.polygon([[30, 28], [34, 28], [36, 54], [28, 54]], { fill: '#ffffff', fillStyle: 'solid', stroke: INK, strokeWidth: 2, roughness: 0.4, seed: 171 }); // Turm
  for (const a of [-90, 30, 150]) {
    const r = (a * Math.PI) / 180;
    const tip = [32 + Math.cos(r) * 22, 24 + Math.sin(r) * 22] as const;
    const l = [32 + Math.cos(r + 0.28) * 6, 24 + Math.sin(r + 0.28) * 6] as const;
    const rr = [32 + Math.cos(r - 0.28) * 6, 24 + Math.sin(r - 0.28) * 6] as const;
    rc.polygon([[...l], [...tip], [...rr]], { fill: '#ffffff', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.4, seed: 172 + a });
  }
  rc.circle(32, 24, 7, { fill: '#d9962b', fillStyle: 'solid', stroke: INK, strokeWidth: 1.8, roughness: 0.4, seed: 190 });
  return canvas;
}

/** Kartensymbol der Brauerei: Bierkrug mit Schaumkrone im runden Schild. */
function makeBreweryIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 100 });
  rc.arc(45, 34, 20, 20, -Math.PI / 2, Math.PI / 2, false, { stroke: INK, strokeWidth: 3.5, roughness: 0.5, seed: 101 }); // Henkel
  box(rc, 16, 22, 28, 28, '#f2b632', 102, 0.5, 2); // Krug
  for (const x of [23, 30, 37]) rc.line(x, 28, x, 44, { stroke: '#fbe29a', strokeWidth: 2, roughness: 0.4, seed: 103 + x }); // Perlen
  rc.ellipse(30, 21, 32, 11, { fill: '#ffffff', fillStyle: 'solid', stroke: INK, strokeWidth: 2, roughness: 0.6, seed: 110 }); // Schaum
  return canvas;
}

/** Kartensymbol des Pferdehofs: Heuballen mit Hufeisen darüber im runden Schild. */
function makeHorseFarmIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 220 });
  const shoe = 'M23 30 C17 16 24 9 32 9 C40 9 47 16 41 30';
  rc.path(shoe, { stroke: INK, strokeWidth: 8, roughness: 0.3, seed: 221 }); // Hufeisen
  rc.path(shoe, { stroke: '#aab0b7', strokeWidth: 4.5, roughness: 0.3, seed: 222 });
  box(rc, 14, 34, 36, 18, '#d9bd55', 223, 0.6, 2); // Heuballen
  for (const x of [24, 40]) rc.line(x, 34, x, 52, { stroke: '#8a5a2b', strokeWidth: 2.2, roughness: 0.3, seed: 224 + x }); // Schnüre
  for (const [x, y] of [[17, 40], [28, 46], [33, 39], [44, 45]] as const) rc.line(x, y, x + 5, y - 2, { stroke: '#f4e3a0', strokeWidth: 1.5, roughness: 0.6, seed: 300 + x });
  return canvas;
}

/** Kartensymbol des Holzbetriebs: drei gestapelte Stämme (Stirnseiten mit Jahresringen) und eine Axt im runden Schild. */
function makeWoodIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 200 });
  rc.line(37, 33, 48, 12, { stroke: INK, strokeWidth: 5.5, roughness: 0.3, seed: 201 }); // Axtstiel
  rc.line(37, 33, 48, 12, { stroke: '#c98a45', strokeWidth: 3, roughness: 0.3, seed: 202 });
  rc.polygon([[45, 9], [56, 13], [54, 24], [44, 17]], { fill: '#b9bec4', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.4, seed: 203 }); // Blatt
  for (const [x, y, seed] of [[21, 43, 204], [41, 43, 207], [31, 28, 210]] as const) {
    rc.circle(x, y, 19, { fill: '#8a5a2b', fillStyle: 'solid', stroke: INK, strokeWidth: 2, roughness: 0.5, seed });
    rc.circle(x, y, 13, { fill: '#d9ab6a', fillStyle: 'solid', stroke: 'none', roughness: 0.3, seed: seed + 1 });
    rc.circle(x, y, 6, { stroke: '#6b4721', strokeWidth: 1, roughness: 0.3, seed: seed + 2 }); // Jahresring
  }
  return canvas;
}

/** Kartensymbol der Bäckerei: Brotlaib mit Einschnitten und Ähre im runden Schild. */
function makeBakeryIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 120 });
  rc.line(32, 8, 32, 22, { stroke: INK, strokeWidth: 2, roughness: 0.4, seed: 121 }); // Ähre
  for (const [x, y] of [[28, 11], [36, 11], [28, 16], [36, 16], [32, 8]] as const) rc.ellipse(x, y, 5, 8, { fill: '#e2c25a', fillStyle: 'solid', stroke: INK, strokeWidth: 1, roughness: 0.3, seed: 122 + x + y });
  rc.ellipse(32, 40, 44, 24, { fill: '#c98a45', fillStyle: 'solid', stroke: INK, strokeWidth: 2.5, roughness: 0.6, seed: 130 }); // Brot
  for (const x of [22, 32, 42]) rc.line(x - 3, 44, x + 3, 33, { stroke: '#f0cf9a', strokeWidth: 3, roughness: 0.4, seed: 131 + x }); // Einschnitte
  return canvas;
}

/** Kartensymbol der Gaststätte: Teller mit Gabel und Messer im runden Schild. */
function makeRestaurantIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 140 });
  rc.circle(32, 32, 26, { fill: '#ffffff', fillStyle: 'solid', stroke: INK, strokeWidth: 2.2, roughness: 0.5, seed: 141 }); // Teller
  rc.circle(32, 32, 15, { stroke: '#b9b09a', strokeWidth: 1.5, roughness: 0.4, seed: 142 });
  rc.line(14, 14, 14, 50, { stroke: INK, strokeWidth: 2.6, roughness: 0.4, seed: 143 }); // Gabel
  for (const x of [11, 14, 17]) rc.line(x, 14, x, 24, { stroke: INK, strokeWidth: 1.6, roughness: 0.3, seed: 144 + x });
  rc.polygon([[48, 14], [52, 16], [52, 34], [48, 34]], { fill: '#d9d9d9', fillStyle: 'solid', stroke: INK, strokeWidth: 1.6, roughness: 0.3, seed: 150 }); // Messer
  rc.line(50, 34, 50, 50, { stroke: INK, strokeWidth: 2.6, roughness: 0.4, seed: 151 });
  return canvas;
}

/** Kartensymbol einer Tankstelle: Zapfsäule im runden Schild. */
function makeStationIcon(): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const rc = rough.canvas(canvas);
  rc.circle(S / 2, S / 2, S - 6, { fill: '#f7f0dc', fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 50 });
  box(rc, 19, 14, 20, 34, '#d9382b', 51); // Säule
  box(rc, 22, 18, 14, 9, '#cfe9f4', 52, 0.4, 1.2); // Anzeige
  rc.line(39, 24, 47, 24, { stroke: INK, strokeWidth: 2.5, roughness: 0.4, seed: 53 }); // Schlauch
  rc.line(47, 24, 47, 38, { stroke: INK, strokeWidth: 2.5, roughness: 0.4, seed: 54 });
  box(rc, 14, 47, 30, 5, '#4a4a4a', 55, 0.4, 1.2); // Sockel
  return canvas;
}

/** Rundes Feld-Symbol mit der Maschine darin. */
function makeBadge(sprite: HTMLCanvasElement, bg: string): HTMLCanvasElement {
  const S = BADGE_TEXTURE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  rough.canvas(canvas).circle(S / 2, S / 2, S - 6, { fill: bg, fillStyle: 'solid', stroke: INK, strokeWidth: 3, roughness: 0.8, seed: 40 });
  const k = (S - 20) / Math.max(sprite.width, sprite.height);
  const w = sprite.width * k, h = sprite.height * k;
  canvas.getContext('2d')!.drawImage(sprite, (S - w) / 2, (S - h) / 2, w, h);
  return canvas;
}

function makeBeaconGlow(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 190, 40, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 170, 20, 0.45)');
  g.addColorStop(1, 'rgba(255, 170, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

export function createSelectionRing(scene: Phaser.Scene): void {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 110;
  rough.canvas(canvas).ellipse(80, 55, 148, 96, { stroke: '#ffffff', strokeWidth: 5, roughness: 1.2, seed: 7 });
  scene.textures.addCanvas('sel_ring', canvas);
}
