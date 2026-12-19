import { MACHINES } from '../config/balance';
import { emptyPlan } from './fields';
import { parkPosition } from './sim';
import type { MapData } from './mapTypes';
import type { GameState } from './types';

export const SAVE_KEY = 'mai-sach.save.v1';

let savingDisabled = false;

export function save(state: GameState): void {
  if (savingDisabled) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Speicher voll oder gesperrt: Spiel läuft weiter
  }
}

/** Spielstand löschen und weiteres Speichern unterbinden (z. B. vor „Neues Spiel“ + Reload). */
export function clearSave(): void {
  savingDisabled = true;
  localStorage.removeItem(SAVE_KEY);
}

export function load(map?: MapData): GameState | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let state: GameState;
  try {
    state = JSON.parse(raw) as GameState;
  } catch {
    return null;
  }
  if (!state || state.version !== 1) return null;
  const machineIds = new Set(state.machines.map((m) => m.id));
  for (const m of state.machines) {
    // Spielstände vor dem Tank: voll getankt
    m.fuel ??= MACHINES[m.type].tank;
    m.tankStop ??= null;
    m.tankLeft ??= 0;
  }
  for (const fs of Object.values(state.fields)) {
    // Spielstände vor der Automatik kennen diese Felder noch nicht
    fs.assigned ??= {};
    fs.plan = Array.isArray(fs.plan) && fs.plan.length === 12 ? fs.plan : emptyPlan();
    fs.autoWarnDay ??= -9999;
    for (const [action, id] of Object.entries(fs.assigned)) {
      if (!machineIds.has(id)) delete fs.assigned[action as keyof typeof fs.assigned];
    }
  }
  if (map) {
    const known = new Set(map.fields.map((f) => f.id));
    for (const id of Object.keys(state.fields)) if (!known.has(id)) delete state.fields[id];
    for (const m of state.machines) {
      if (m.job && !known.has(m.job.fieldId)) {
        const [x, y] = parkPosition(map.hof, m.parkSlot);
        Object.assign(m, { x, y, status: 'bereit', job: null, path: [], tankStop: null, tankLeft: 0 });
      }
    }
  }
  return state;
}
