import { CROPS, DISPO_LIMIT, GRAS, HARVEST_REMINDER_DAYS, LEASE_YEAR_DAYS, OVERRIPE_AFTER_DAYS } from '../config/balance';
import { dispatchAll } from './auto';
import { runCustomersDay } from './betriebe';
import { runEnergyDay } from './energy';
import { formatDate } from './clock';
import { fieldStage, rentPerYear, ripeDay } from './fields';
import { formatEuro } from './format';
import type { GameStore } from './store';
import type { FieldState } from './types';

/** Das Heu einer gemähten Wiese ins Lager am Hof holen. */
function bringHay(store: GameStore, id: string, fs: FieldState): void {
  store.state.storage.heu += fs.heu;
  fs.heu = 0;
  store.emit('storage');
  store.emit('fields', { ids: [id], ownership: false });
}

/** Pacht beenden: Job abbrechen, Zustand zurücksetzen, Eintrag bleibt erhalten. */
export function endLease(store: GameStore, id: string, text: string): void {
  const fs = store.state.fields[id];
  if (!fs) return;
  const machine = store.state.machines.find((m) => m.job?.fieldId === id && (m.status === 'anfahrt' || m.status === 'arbeit'));
  if (machine) store.cancelJob(machine.id);
  if (fs.heu > 0) bringHay(store, id, fs); // schon gemäht: das Heu geht nicht verloren
  fs.owned = false;
  fs.crop = null;
  fs.lockedBy = null;
  fs.assigned = {};
  fs.anbau = null;
  fs.endsAt = null;
  store.addMail(text);
  store.emit('fields', { ids: [id], ownership: true });
}

/** Wird einmal pro neuem Tag aufgerufen. */
export function runDailyTick(store: GameStore, day: number): void {
  const st = store.state;
  let moneyChanged = false;

  for (const [id, fs] of Object.entries(st.fields)) {
    const def = store.fieldById.get(id);
    if (!def || !fs.owned) continue;

    // 1. Gekündigte Pacht endet zum Ende des Pachtjahres, ohne neue Jahrespacht
    if (fs.endsAt !== null && day >= fs.endsAt) {
      endLease(store, id, `Pacht für ${def.name} ist beendet. Das Feld gehört wieder der Gemeinde.`);
      continue;
    }
    // Jahrespacht
    if (day > fs.leasedAt && (day - fs.leasedAt) % LEASE_YEAR_DAYS === 0) {
      const rent = rentPerYear(def);
      if (st.money - rent >= DISPO_LIMIT) {
        st.money -= rent;
        store.record('pacht', -rent);
        moneyChanged = true;
        store.addMail(`Pacht für ${def.name} bezahlt: −${formatEuro(rent)}`);
      } else {
        endLease(store, id, `Pacht für ${def.name} gekündigt: Konto zu weit überzogen.`);
        continue;
      }
    }
    if (fs.heu > 0 && day >= fs.lastCut + GRAS.dryDays) bringHay(store, id, fs);
    // 2. Verderb-Erinnerung
    if (def.kind === 'acker' && fs.crop && !fs.reminded && day >= ripeDay(fs) + HARVEST_REMINDER_DAYS) {
      fs.reminded = true;
      store.addMail(`Ernte auf ${def.name} dringend: ab ${formatDate(ripeDay(fs) + OVERRIPE_AFTER_DAYS)} sinkt der Ertrag.`, {
        fieldId: id, action: 'zeigen',
      });
    }
  }

  // 3. Stufenwechsel über alle Einträge
  const changed: string[] = [];
  for (const [id, fs] of Object.entries(st.fields)) {
    const def = store.fieldById.get(id);
    if (!def) continue;
    const before = fieldStage(def, fs, day - 1);
    const after = fieldStage(def, fs, day);
    if (before === after) continue;
    changed.push(id);
    if (!fs.owned) continue;
    if (after === 'reif') {
      const text =
        def.kind === 'acker' ? `${def.name} (${CROPS[fs.crop!].name}) ist erntereif.`
        : def.kind === 'wiese' ? `${def.name} ist mähbereit.`
        : `${def.name} ist schlagreif.`;
      store.addMail(text, { fieldId: id, action: 'zeigen' });
    } else if (after === 'ueberreif') {
      store.addMail(`Ertrag auf ${def.name} sinkt – schnell ernten!`, { fieldId: id, action: 'zeigen' });
    }
  }
  if (changed.length) store.emit('fields', { ids: changed, ownership: false });

  // 4. Strom: Erzeugung und Verkauf an den Netzbetreiber
  runEnergyDay(store, day);
  runCustomersDay(store);

  // 5. Konto
  if (st.money < 0 && !st.overdrawnWarned) {
    st.overdrawnWarned = true;
    store.addMail(
      'Dein Konto ist überzogen. Dispo bis 20.000 €: Saatgut kannst du weiter kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Tipp: Maschinen lassen sich für 50 % verkaufen.',
    );
  } else if (st.money >= 0) st.overdrawnWarned = false;

  // 6. Automatik: zugeordnete Maschinen losschicken
  dispatchAll(store);

  if (moneyChanged) store.emit('money');
}
