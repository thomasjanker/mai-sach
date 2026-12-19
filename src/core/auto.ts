import { CROPS, MACHINES, type CropId } from '../config/balance';
import { formatMonths, monthOf } from './clock';
import { checkAction } from './fields';
import { formatHa } from './format';
import type { GameStore } from './store';
import type { MachineState } from './types';

const WARN_EVERY_DAYS = 30;

/**
 * Schickt eine freie Maschine zum nächsten ihr zugeordneten Feld, auf dem ihre Aufgabe jetzt möglich ist.
 * Gibt true zurück, wenn ein Auftrag gestartet wurde.
 */
export function dispatchMachine(store: GameStore, m: MachineState): boolean {
  if (m.status !== 'bereit' && m.status !== 'rueckfahrt') return false;
  const st = store.state;
  const action = MACHINES[m.type].action;
  const candidates: { id: string; d: number; crop: CropId | null }[] = [];
  for (const [id, fs] of Object.entries(st.fields)) {
    if (!fs.owned || fs.assigned[action] !== m.id) continue;
    const def = store.fieldById.get(id);
    if (!def) continue;
    const crop = action === 'saeen' ? fs.plan[monthOf(st.day)] ?? null : null;
    if (action === 'saeen') {
      if (!crop) continue;
      if (fs.lockedBy === null && fs.crop === null && st.seeds[crop] < def.areaHa && st.day - fs.autoWarnDay >= WARN_EVERY_DAYS) {
        fs.autoWarnDay = st.day;
        store.addMail(
          `${def.name}: Für die automatische Aussaat fehlt Saatgut (${CROPS[crop].name}, ${formatHa(def.areaHa)} ha nötig). Aussaatzeit: ${formatMonths(CROPS[crop].sowMonths)}.`,
          { fieldId: id, action: 'zeigen' },
        );
      }
    }
    if (!checkAction(def, fs, m.type, action, crop, st).ok) continue;
    candidates.push({ id, d: Math.hypot(def.cx - m.x, def.cy - m.y), crop });
  }
  candidates.sort((a, b) => a.d - b.d);
  for (const c of candidates) if (store.assignJob(m.id, c.id, c.crop).ok) return true;
  return false;
}

/** Alle am Hof stehenden Maschinen prüfen (täglich und nach Änderungen an der Zuordnung). */
export function dispatchAll(store: GameStore): void {
  for (const m of store.state.machines) if (m.status === 'bereit') dispatchMachine(store, m);
}
