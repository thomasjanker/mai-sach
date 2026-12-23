// Verteilung: je Ware legt der Spieler fest, welcher Anteil wohin geht. Das Spiel ändert die Anteile nie selbst.
import { BUYERS, GOOD_IDS, MACHINES, MIN_AUTO_LOAD_T, type GoodId } from '../config/balance';
import { annahme, available, deliveryAccepted } from './betriebe';
import type { Abnehmer } from './mapTypes';
import { abnehmerArten } from './format';
import type { GameStore } from './store';

/** Schlüssel für alle Abnehmer, die niemandem gehören (dort zahlt die Gemeinde). */
export const GEMEINDE = 'gemeinde';
/** Prozent je Ziel: Kennung eines gekauften Betriebs oder GEMEINDE. */
export type Anteile = Record<string, number>;

export const isOwned = (store: GameStore, id: string): boolean => id in store.state.betriebe || store.world.betriebOwner(id) !== null;

/** Nimmt dieser Betrieb die Ware seiner Art nach an? */
export const nimmt = (b: Abnehmer, good: GoodId): boolean => BUYERS[b.kind].goods.includes(good);

/** Abnehmer dieser Ware, die mir oder einem Mitspieler gehören (oder, mit `owned` = false, niemandem). */
export const buyersOf = (store: GameStore, good: GoodId, owned: boolean): Abnehmer[] =>
  store.map.abnehmer.filter((b) => nimmt(b, good) && isOwned(store, b.id) === owned);

/** Die eingestellten Anteile, wie sie gerade gelten: Anteile an wieder freien Betrieben zählen zur Gemeinde. */
export function anteile(store: GameStore, good: GoodId): Anteile {
  const out: Anteile = {};
  for (const [key, pct] of Object.entries(store.state.verteilung[good] ?? { [GEMEINDE]: 100 })) {
    const k = key !== GEMEINDE && isOwned(store, key) ? key : GEMEINDE;
    out[k] = (out[k] ?? 0) + pct;
  }
  return out;
}

/** Vorbelegung der Verteilungsansicht: nur die eigenen Abnehmer dieser Ware, gleichmäßig in ganzen Prozenten; null = keiner gehört mir. */
export function nurEigene(store: GameStore, good: GoodId): Anteile | null {
  const mine = store.map.abnehmer.filter((b) => nimmt(b, good) && b.id in store.state.betriebe);
  if (!mine.length) return null;
  const base = Math.floor(100 / mine.length);
  const rest = 100 - base * mine.length;
  return Object.fromEntries(mine.map((b, i) => [b.id, base + (i < rest ? 1 : 0)]));
}

/** Die unverkauften Abnehmer kommen reihum dran. */
function nextGemeinde(store: GameStore, good: GoodId): Abnehmer | undefined {
  const free = buyersOf(store, good, false);
  const last = free.findIndex((b) => b.id === store.state.gemeindeZuletzt[good]);
  return free[(last + 1) % free.length];
}

export interface Ziel { key: string; pct: number; b: Abnehmer }

/**
 * Ziele mit Anteil über 0, die eine Ladung von `tonnes` gerade annehmen. Nimmt keines an und ist ein eigener Betrieb
 * dabei, läuft die Ware an die Gemeinde über.
 */
function eligible(store: GameStore, good: GoodId, tonnes: number): Ziel[] {
  const out: Ziel[] = [];
  let eigene = false;
  for (const [key, pct] of Object.entries(anteile(store, good))) {
    if (pct <= 0) continue;
    eigene ||= key in store.state.betriebe;
    const b = key === GEMEINDE ? nextGemeinde(store, good) : store.abnehmerById(key);
    if (b && (key === GEMEINDE || deliveryAccepted(store, b, good, tonnes))) out.push({ key, pct, b });
  }
  if (!out.length && eigene) {
    const b = nextGemeinde(store, good);
    if (b) out.push({ key: GEMEINDE, pct: 100, b });
  }
  return out;
}

/** Rückstand eines Ziels zu seinem Anteil, wenn jetzt diese Ladung verteilt wird. */
const due = (store: GameStore, good: GoodId, z: Ziel, total: number, tonnes: number): number =>
  (store.state.guthaben[good]?.[z.key] ?? 0) + (z.pct / total) * tonnes;

/** Ziel für die nächste Ladung: unter den annehmenden das mit dem größten Rückstand zu seinem Anteil; null = die Ware bleibt liegen. */
export function nextTarget(store: GameStore, good: GoodId, tonnes: number): Ziel | null {
  const list = eligible(store, good, tonnes);
  const total = list.reduce((a, z) => a + z.pct, 0);
  let best: Ziel | null = null;
  for (const z of list) if (!best || due(store, good, z, total, tonnes) > due(store, good, best, total, tonnes) + 1e-9) best = z;
  return best;
}

/**
 * Abfahrt verbuchen (gewichtetes Reihum nach Tonnen): Jedes annehmende Ziel bekommt seinen Anteil an der Ladung gutgeschrieben,
 * dem gewählten wird die ganze Ladung abgezogen. Wer gerade nicht annimmt, sammelt nichts an.
 */
export function bookTrip(store: GameStore, good: GoodId, ziel: Ziel, tonnes: number): void {
  const list = eligible(store, good, tonnes);
  const total = list.reduce((a, z) => a + z.pct, 0);
  const credit = (store.state.guthaben[good] ??= {});
  for (const z of list) credit[z.key] = due(store, good, z, total, tonnes);
  credit[ziel.key]! -= tonnes;
  if (ziel.key === GEMEINDE) store.state.gemeindeZuletzt[good] = ziel.b.id;
}

/** Ware, die liegen bleibt, weil keines der eingestellten Ziele sie annimmt. */
export interface Blockiert { good: GoodId; tonnes: number; gruende: string[]; annehmer: Abnehmer[] }

/**
 * Sackgassen. Nicht dazu zählen 0 % (gewollt) und Saft (den kaufen sonst Kunden ab Hof). Ist ein eigener Betrieb
 * eingestellt, zählt die Ware erst ab einer vollen Wagenladung: Ein kurz voller Laden ist noch keine Sackgasse.
 */
export function blockierteWaren(store: GameStore): Blockiert[] {
  const out: Blockiert[] = [];
  const voll = MACHINES.lieferwagen.loadT!;
  for (const good of GOOD_IDS) {
    if (good === 'saft') continue;
    const have = available(store, good);
    if (have < MIN_AUTO_LOAD_T) continue;
    const load = Math.min(voll, have);
    const ziele = Object.entries(anteile(store, good)).filter(([, pct]) => pct > 0);
    if (!ziele.length || nextTarget(store, good, load)) continue;
    const eigene = ziele.some(([key]) => key in store.state.betriebe);
    if (eigene && have < voll) continue;
    const keineGemeinde = `Keine ${abnehmerArten(good)} mehr in Gemeindehand`;
    const gruende = ziele.map(([key]) => {
      if (key === GEMEINDE) return keineGemeinde;
      const b = store.abnehmerById(key)!;
      const r = annahme(store, b, good, load) as { ok: false; reason: string }; // sonst gäbe es ein nächstes Ziel
      const owner = store.world.betriebOwner(key); // null = mein eigener
      return `${b.label}${owner ? ` (${owner.name})` : ''}: ${r.reason}`;
    });
    if (eigene && !ziele.some(([key]) => key === GEMEINDE)) gruende.push(keineGemeinde);
    out.push({ good, tonnes: have, gruende, annehmer: store.map.abnehmer.filter((b) => nimmt(b, good) && deliveryAccepted(store, b, good, load)) });
  }
  return out;
}
