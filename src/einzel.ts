// Einzelspieler: Die Simulation läuft im Browser und treibt direkt den Store der Oberfläche an; gespeichert wird nur dort.
// Kein DOM außer `browserSpeicher`, damit die Tests ohne Browser laufen.
import type { Fahrten } from './core/fahrten';
import type { MapData } from './core/mapTypes';
import { MAX_SCHRITT_S, Simulation } from './core/sim';
import { SAVE_VERSION, SAVE_VERSIONS, aktualisieren, anKartePassen, type SaveVersion } from './core/speicherstand';
import { GameStore } from './core/store';
import type { GameState } from './core/types';

export const STAND_KEY = 'maisacher-leben.einzel.v1';
/** Kennung des Fensters, das gerade spielt: Nur dieses darf speichern. */
export const FENSTER_KEY = 'maisacher-leben.einzel.fenster';
export type Speicher = Pick<Storage, 'getItem' | 'setItem'>;
/** Erst beim Zugriff nachschlagen: Bei gesperrtem Speicher wirft schon `localStorage` selbst. */
export const browserSpeicher: Speicher = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };

/** So viel Zeit wird höchstens nachgeholt: Hintergrund-Tabs werden nur einmal je Minute geweckt. */
const NACHHOLEN_S = 70;

export type EinzelStand = GameState | 'leer' | 'unlesbar';

/** Ein unlesbarer Stand bleibt liegen; ersetzt wird er erst durch ein neues Spiel. */
export function ladeEinzel(map: MapData, speicher: Speicher): EinzelStand {
  let text: string | null;
  try {
    text = speicher.getItem(STAND_KEY);
  } catch {
    return 'leer';
  }
  if (text === null) return 'leer';
  try {
    const { version, state } = JSON.parse(text) as { version: SaveVersion; state: GameState };
    if (!SAVE_VERSIONS.includes(version)) return 'unlesbar';
    aktualisieren(map, state, version);
    return state;
  } catch {
    return 'unlesbar';
  }
}

/** Ab jetzt spielt dieses Fenster. Ohne `crypto.randomUUID`: Das fehlt ohne HTTPS. */
export function uebernimm(speicher: Speicher): string {
  const fenster = Math.random().toString(36).slice(2);
  try {
    speicher.setItem(FENSTER_KEY, fenster);
  } catch {
    // zeigt sich gleich beim Speichern
  }
  return fenster;
}

export class Einzelspiel {
  readonly store: GameStore;
  private readonly sim: Simulation;

  constructor(map: MapData, state: GameState, private readonly fahrten: Fahrten, private readonly speicher: Speicher, private readonly fenster: string) {
    this.store = new GameStore(state, map);
    anKartePassen(this.store);
    this.sim = new Simulation(this.store);
  }

  /** `dt`: seit dem letzten Aufruf vergangene Sekunden Echtzeit. */
  tick(dt: number): void {
    if (this.store.state.speed === 0) return;
    for (let rest = Math.min(dt, NACHHOLEN_S); rest > 0; rest -= MAX_SCHRITT_S) this.sim.update(Math.min(rest, MAX_SCHRITT_S));
    this.fahrten.receive({ zeit: Math.round(this.sim.clock * 1000), wege: Object.fromEntries(this.sim.wege), you: this.store.state, rivals: [] });
    this.sim.wege.clear();
  }

  speichern(): 'ok' | 'fehler' | 'abgeloest' {
    try {
      const spielt = this.speicher.getItem(FENSTER_KEY);
      if (spielt !== null && spielt !== this.fenster) return 'abgeloest';
      if (spielt === null) this.speicher.setItem(FENSTER_KEY, this.fenster); // Websitedaten wurden gelöscht
      this.speicher.setItem(STAND_KEY, JSON.stringify({ version: SAVE_VERSION, state: this.store.state }));
      return 'ok';
    } catch {
      return 'fehler';
    }
  }
}
