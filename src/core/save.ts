import { BUYER_KINDS, MACHINES } from '../config/balance';
import { yearOf } from './clock';
import { emptyFlows, newEnergie } from './energy';
import { hofOf } from './hof';
import { emptyPlan } from './plan';
import { createMachine, parkPosition } from './sim';
import { emptyStock } from './stock';
import { emptyUsage } from './usage';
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
    // Spielstände vor Lager und Transport
    m.cargo = { ...emptyStock(), ...m.cargo };
    m.usage ??= emptyUsage();
    m.deliverTo = Array.isArray(m.deliverTo) ? m.deliverTo : map?.abnehmer.map((b) => b.id) ?? [];
    // Brauerei und Bäckereien kamen später dazu: Arten ohne Auswahl beliefert der Transporter vorerst alle
    for (const kind of BUYER_KINDS) {
      const ofKind = map?.abnehmer.filter((b) => b.kind === kind).map((b) => b.id) ?? [];
      if (ofKind.length && !ofKind.some((id) => m.deliverTo.includes(id))) m.deliverTo.push(...ofKind);
    }
    if (typeof m.lastDelivery !== 'object' || m.lastDelivery === null) m.lastDelivery = {};
    const job = m.job as (typeof m.job & { seedReserved?: number }) | null;
    if (job && job.seedReserved !== undefined) {
      job.reserved = job.seedReserved;
      delete job.seedReserved;
    }
  }
  const hadStorage = !!state.storage;
  state.storage = { ...emptyStock(), ...state.storage };
  state.ledger ??= {};
  state.brauerei ??= { owned: false };
  if (state.energie) {
    // Spielstände mit Strom: fehlende Felder ergänzen
    const e = state.energie;
    e.plants ??= {};
    e.accounts ??= {};
    e.stored ??= 0;
    e.modules ??= 0;
    e.flows ??= { today: emptyFlows(), yesterday: emptyFlows(), total: emptyFlows() };
  } else if (map) {
    // Spielstände vor dem Strom: ein Solarfeld in der Nähe des Hofs gehört dazu
    state.energie = newEnergie(map, hofOf(map, state.hofId));
    state.mail.unshift({
      id: state.nextMailId++, day: state.day, read: false,
      text: 'Neu: Energie. Bäckereien und die Brauerei brauchen Strom für Brot und Bier. Ein Solarfeld gehört dir schon; umschalten kannst du links oben auf „Energie“.',
    });
  }
  for (const m of state.mail) {
    // Pachten laufen nicht mehr aus: alte Verlängerungs-Hinweise entfallen
    if ((m.action as string | undefined) === 'verlaengern') delete m.action;
    delete (m as { done?: boolean }).done;
  }
  for (const fs of Object.values(state.fields)) {
    delete (fs as { leasedUntil?: number }).leasedUntil;
    delete (fs as { warned?: boolean }).warned;
    // Spielstände vor der Automatik kennen diese Felder noch nicht
    fs.assigned ??= {};
    fs.endsAt ??= null;
    fs.fertilized ??= false;
    fs.plan = Array.isArray(fs.plan) && (fs.plan.length === 12 || fs.plan.length === 36) ? fs.plan : emptyPlan();
    fs.planStart ??= yearOf(state.day);
    fs.autoWarnDay ??= -9999;
    for (const [action, id] of Object.entries(fs.assigned)) {
      if (!machineIds.has(id)) delete fs.assigned[action as keyof typeof fs.assigned];
    }
  }
  if (map) {
    const hof = hofOf(map, state.hofId);
    state.hofId = hof.id;
    const known = new Set(map.fields.map((f) => f.id));
    for (const id of Object.keys(state.fields)) if (!known.has(id)) delete state.fields[id];
    for (const m of state.machines) {
      if (m.job && m.job.action !== 'transport' && !known.has(m.job.fieldId)) {
        const [x, y] = parkPosition(hof, m.parkSlot);
        Object.assign(m, { x, y, status: 'bereit', job: null, path: [], tankStop: null, tankLeft: 0 });
      }
    }
  }
  if (map && !hadStorage && !state.machines.some((m) => m.type === 'traktor_anhaenger')) {
    // Der Traktor mit Anhänger gehört zur Grundausstattung: auch ältere Spielstände bekommen einen
    const used = new Set(state.machines.map((m) => m.parkSlot));
    let slot = 0;
    while (used.has(slot)) slot++;
    state.machines.push(createMachine('traktor_anhaenger', `m${state.nextMachineId++}`, slot, hofOf(map, state.hofId), map.abnehmer));
    state.mail.unshift({
      id: state.nextMailId++, day: state.day, read: false,
      text: 'Neu auf dem Hof: ein Traktor mit Anhänger, gratis. Er fährt Mais, Gerste und Weizen aus dem neuen Lager zu Biogasanlage, Brauerei und Bäckereien. Diese Ernten bringen beim Ernten kein Geld mehr, sie werden erst beim Abnehmer bezahlt.',
    });
  }
  return state;
}
