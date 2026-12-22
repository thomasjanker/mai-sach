import { CROPS, MACHINES, MIN_AUTO_LOAD_T, WALD, type CropId } from '../config/balance';
import { formatMonths, monthOf } from './clock';
import { checkAction, sowableCrop } from './fields';
import { chooseGood } from './sim';
import { stockTotal } from './stock';
import { formatHa } from './format';
import type { GameStore } from './store';
import type { MachineState } from './types';
import { nextTarget } from './verteilung';

const WARN_EVERY_DAYS = 30;

/** Gekündigte Pacht: gesät wird nur, was noch vor dem Ende der Pacht reif wird. */
export const harvestableBeforeLeaseEnds = (fs: { endsAt: number | null }, crop: CropId, day: number): boolean =>
  fs.endsAt === null || day + CROPS[crop].growDays <= fs.endsAt;

/**
 * Schickt eine freie Maschine zum nächsten ihr zugeordneten Feld, auf dem eine ihrer Aufgaben jetzt möglich ist,
 * oder (Transporter) mit Ware zum Abnehmer.
 * Gibt true zurück, wenn ein Auftrag gestartet wurde.
 */
export function dispatchMachine(store: GameStore, m: MachineState): boolean {
  if (m.status !== 'bereit' && m.status !== 'rueckfahrt') return false;
  if (stockTotal(m.cargo) > 0) return false;
  const st = store.state;
  const spec = MACHINES[m.type];
  for (const action of spec.actions) {
    if (action === 'transport') continue;
    const candidates: { id: string; d: number; crop: CropId | null }[] = [];
    for (const [id, fs] of Object.entries(st.fields)) {
      if (!fs.owned || fs.assigned[action] !== m.id) continue;
      const def = store.fieldById.get(id);
      if (!def) continue;
      const crop = action === 'saeen' ? sowableCrop(fs, st.day) : null;
      if (action === 'saeen') {
        if (!crop || !harvestableBeforeLeaseEnds(fs, crop, st.day)) continue;
        if (fs.lockedBy === null && fs.crop === null && st.seeds[crop] < def.areaHa && st.day - fs.autoWarnDay >= WARN_EVERY_DAYS) {
          fs.autoWarnDay = st.day;
          store.addMail(
            `${def.name}: Für die automatische Aussaat fehlt Saatgut (${CROPS[crop].name}, ${formatHa(def.areaHa)} ha nötig). Aussaatzeit: ${formatMonths(CROPS[crop].sowMonths)}.`,
            { fieldId: id, action: 'zeigen' },
          );
        }
      }
      if (!checkAction(def, fs, m.type, action, crop, st).ok) continue;
      if (action === 'abholzen' && !nextTarget(store, 'holz', def.areaHa * WALD.yieldT)) {
        if (st.day - fs.autoWarnDay >= WARN_EVERY_DAYS) {
          fs.autoWarnDay = st.day;
          store.addMail(
            `${def.name}: Der Harvester wartet. Laut deiner Verteilung nimmt gerade kein Holzbetrieb ${formatHa(def.areaHa * WALD.yieldT)} t Holz an.`,
            { fieldId: id, action: 'zeigen' },
          );
        }
        continue;
      }
      candidates.push({ id, d: Math.hypot(def.cx - m.x, def.cy - m.y), crop });
    }
    candidates.sort((a, b) => a.d - b.d);
    for (const c of candidates) if (store.assignJob(m.id, c.id, c.crop, action).ok) return true;
  }
  if (m.status === 'bereit' && spec.actions.includes('transport') && chooseGood(store, m, MIN_AUTO_LOAD_T)) {
    if (store.startTransport(m.id).ok) return true;
  }
  return false;
}

/** Alle am Hof stehenden Maschinen prüfen (täglich und nach Änderungen an der Zuordnung). */
export function dispatchAll(store: GameStore): void {
  for (const m of store.state.machines) if (m.status === 'bereit') dispatchMachine(store, m);
}

export interface SeedShortage {
  crop: CropId;
  need: number; // ha, die dieses Monats bestellt werden sollen
  have: number; // ha Saatgut im Lager
  fieldIds: string[];
}

/** Brache Äcker, die jetzt bestellt werden sollen, für die das Saatgut aber nicht reicht. */
export function seedShortages(store: GameStore): SeedShortage[] {
  const st = store.state;
  const byCrop = new Map<CropId, SeedShortage>();
  for (const [id, fs] of Object.entries(st.fields)) {
    const def = store.fieldById.get(id);
    if (!def || !fs.owned || def.kind !== 'acker' || fs.crop !== null || fs.lockedBy !== null) continue;
    const crop = sowableCrop(fs, st.day);
    if (!crop || !harvestableBeforeLeaseEnds(fs, crop, st.day)) continue;
    let e = byCrop.get(crop);
    if (!e) byCrop.set(crop, (e = { crop, need: 0, have: st.seeds[crop], fieldIds: [] }));
    e.need += def.areaHa;
    e.fieldIds.push(id);
  }
  return [...byCrop.values()].filter((e) => e.need > e.have + 1e-9);
}
