import type { GameState } from '../core/types';

/** Was der Browser über den Spieler behält: Anmeldemarke, Einladung, Name, Spielart, Einstellungen, Kamera und bis wann der Chat gelesen ist. */
export interface Prefs {
  token: string | null;
  einladung: string;
  name: string;
  /** Zuletzt gewählte Spielart auf der Startseite. */
  modus: 'einzel' | 'mehr';
  settings: GameState['settings'];
  camera: GameState['camera'] | null;
  chatGelesen: number;
}

const KEY = 'maisacher-leben.client.v1';

export const DEFAULT_SETTINGS: GameState['settings'] = { music: true, musicVolume: 0.35, sfx: true, machineSounds: true };

export function loadPrefs(): Prefs {
  const fresh: Prefs = { token: null, einladung: '', name: '', modus: 'mehr', settings: { ...DEFAULT_SETTINGS }, camera: null, chatGelesen: 0 };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      token: typeof p.token === 'string' ? p.token : null,
      einladung: typeof p.einladung === 'string' ? p.einladung : '',
      name: typeof p.name === 'string' ? p.name : '',
      modus: p.modus === 'einzel' ? 'einzel' : 'mehr',
      settings: { ...DEFAULT_SETTINGS, ...p.settings },
      camera: p.camera ?? null,
      chatGelesen: typeof p.chatGelesen === 'number' ? p.chatGelesen : 0,
    };
  } catch {
    return fresh;
  }
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Speicher voll oder gesperrt: Spiel läuft weiter
  }
}
