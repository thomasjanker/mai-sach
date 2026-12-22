import { CROPS } from '../config/balance';
import type { AreaKind } from '../core/mapTypes';
import type { FieldDef } from '../core/mapTypes';
import type { FieldStage, FieldState } from '../core/types';

export const PAPER = '#efe6cf';
export const VEIL = 'rgba(239,230,207,0.55)';

export const AREA_COLOR: Record<AreaKind, string> = {
  residential: '#e8d9c0',
  commercial: '#dccfc0',
  industrial: '#dccfc0',
  farmyard: '#e3cfa6',
  farmland: '#e1d3ab',
  meadow: '#c3d49a',
  grass: '#c3d49a',
  park: '#c3d49a',
  forest: '#6f9a52',
  orchard: '#a9c77a',
  water: '#8fc1d9',
  wetland: '#8fc1d9',
  cemetery: '#b5c4a0',
  sport: '#a8cf8a',
};
export const GRASS_HATCH = '#9ab868';

export const WATERWAY_COLOR = '#6aa7c8';
export const WATERWAY_WIDTH = { river: 8, stream: 3, ditch: 1.5 } as const;
export const RAIL_COLOR = '#6b6b6b';

export const ROAD_STYLE = {
  major: { fill: '#f3d28a', border: '#8a7550' as string | null, width: 10, dash: null as number[] | null },
  minor: { fill: '#fbf6ea', border: '#8a7550', width: 7, dash: null },
  service: { fill: '#d8c19a', border: null, width: 3.5, dash: null },
  track: { fill: '#d8c19a', border: null, width: 3.5, dash: [8, 6] },
  path: { fill: '#a08a6a', border: null, width: 1.2, dash: [2, 2.5] },
} as const;
export const ROAD_ORDER = ['path', 'track', 'service', 'minor', 'major'] as const;

export const BUILDING_COLOR = { house: '#c5653f', farm: '#a0522d', church: '#9c9c9c', industrial: '#a8a29a', other: '#b8775a' } as const;
export const BUILDING_SHADOW = 'rgba(0,0,0,0.18)';

export const OWN_OUTLINE = '#2f5fa8';
export const RIVAL_OUTLINE = '#c62828';
export const RIVAL_FILL = 'rgba(198,40,40,0.28)';
export const HOVER_OUTLINE = '#ffffff';
export const TEXT_COLOR = '#4a3b28';
export const TEXT_HALO = '#fbf6ea';
export const FONT = '"Patrick Hand"';

/** Pachtbare Grundstücke bewusst kräftig: Acker ocker, Wiese hellgrün, Wald dunkelgrün. */
export const FIELD_BASE = { acker: '#e8b868', wiese: '#86d048', wald: '#3f8a45' } as const;

/** Grundfarbe eines Feldes je Zustand. */
export function fieldColor(def: FieldDef, stage: FieldStage, fs: FieldState | undefined): string {
  if (def.kind === 'acker') {
    switch (stage) {
      case 'brach': return '#c9a97a';
      case 'gesaet': return '#b8935f';
      case 'wachsend': return '#c2d24f';
      case 'reif': return fs?.crop ? CROPS[fs.crop].ripeColor : '#e2c25a';
      case 'ueberreif': return '#b9a26a';
      default: return FIELD_BASE.acker; // fremd
    }
  }
  if (def.kind === 'wiese') {
    return stage === 'reif' ? '#62b830' : stage === 'heu' ? '#d9c877' : stage === 'gemaeht' ? '#b5dc7d' : FIELD_BASE.wiese;
  }
  return stage === 'jung' ? '#7fbf5c' : stage === 'kahl' ? '#b59b72' : FIELD_BASE.wald;
}

/** Schraffurfarbe passend zur Grundfarbe. */
export function hatchColor(base: string): string {
  if (base === '#c9a97a') return '#a88758';
  if (base === '#c3d49a') return GRASS_HATCH;
  return shade(base, 0.82);
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}
