import { CROPS, DISPO_LIMIT, HARVEST_REMINDER_DAYS, LEASE_WARN_DAYS, OVERRIPE_AFTER_DAYS } from '../config/balance';
import { dispatchAll } from './auto';
import { formatDate } from './clock';
import { emptyPlan, fieldStage, rentPerYear, ripeDay } from './fields';
import { formatEuro } from './format';
import type { GameStore } from './store';

/** Pacht beenden: Job abbrechen, Zustand zurücksetzen, Eintrag bleibt erhalten. */
export function endLease(store: GameStore, id: string, text: string): void {
  const fs = store.state.fields[id];
  if (!fs) return;
  const machine = store.state.machines.find((m) => m.job?.fieldId === id && (m.status === 'anfahrt' || m.status === 'arbeit'));
  if (machine) store.cancelJob(machine.id);
  fs.owned = false;
  fs.crop = null;
  fs.lockedBy = null;
  fs.assigned = {};
  fs.plan = emptyPlan();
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

    // 1. Jahrespacht
    if (day > fs.leasedAt && (day - fs.leasedAt) % 360 === 0 && day < fs.leasedUntil) {
      const rent = rentPerYear(def);
      if (st.money - rent >= DISPO_LIMIT) {
        st.money -= rent;
        moneyChanged = true;
        store.addMail(`Pacht für ${def.name} bezahlt: −${formatEuro(rent)}`);
      } else {
        endLease(store, id, `Pacht für ${def.name} gekündigt: Konto zu weit überzogen.`);
        continue;
      }
    }
    // 2. Warnung
    if (!fs.warned && day >= fs.leasedUntil - LEASE_WARN_DAYS && day < fs.leasedUntil) {
      fs.warned = true;
      store.addMail(`Pacht für ${def.name} läuft am ${formatDate(fs.leasedUntil)} aus.`, { fieldId: id, action: 'verlaengern' });
    }
    // 3. Ablauf
    if (day >= fs.leasedUntil) {
      endLease(store, id, `Pacht für ${def.name} ist ausgelaufen. Das Feld gehört wieder der Gemeinde.`);
      continue;
    }
    // 4. Verderb-Erinnerung
    if (def.kind === 'acker' && fs.crop && !fs.reminded && day >= ripeDay(fs) + HARVEST_REMINDER_DAYS) {
      fs.reminded = true;
      store.addMail(`Ernte auf ${def.name} dringend: ab ${formatDate(ripeDay(fs) + OVERRIPE_AFTER_DAYS)} sinkt der Ertrag.`, {
        fieldId: id, action: 'zeigen',
      });
    }
  }

  // 5. Stufenwechsel über alle Einträge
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

  // 6. Konto
  if (st.money < 0 && !st.overdrawnWarned) {
    st.overdrawnWarned = true;
    store.addMail(
      'Dein Konto ist überzogen. Dispo bis 20.000 €: Saatgut kannst du weiter kaufen, Maschinen und neue Pachten erst wieder mit Guthaben. Tipp: Maschinen lassen sich für 50 % verkaufen.',
    );
  } else if (st.money >= 0) st.overdrawnWarned = false;

  // 7. Automatik: zugeordnete Maschinen losschicken
  dispatchAll(store);

  if (moneyChanged) store.emit('money');
}
