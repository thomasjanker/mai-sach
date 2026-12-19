import {
  CROPS, DISPO_LIMIT, LEASE_DAYS, MACHINES, SELL_FACTOR,
  type ActionId, type CropId, type MachineTypeId,
} from '../config/balance';
import { dispatchAll, dispatchMachine } from './auto';
import { actionsForKind, emptyPlan, newFieldState, rentPerYear } from './fields';
import { checkPlan } from './plan';
import { formatEuro } from './format';
import type { FieldDef, MapData } from './mapTypes';
import { RoadGraph } from './roads';
import { abortJob, parkPosition, startJob } from './sim';
import type { FieldState, GameState, MailMessage, Result } from './types';

export type StoreEvent = 'money' | 'day' | 'fields' | 'machines' | 'mail' | 'selection' | 'settings' | 'speed' | 'seeds';
export interface FieldsEvent { ids: string[]; ownership: boolean }
export type Selection = { type: 'machine' | 'field'; id: string } | null;

type Listener = (payload?: any) => void;

export class GameStore {
  readonly fieldById = new Map<string, FieldDef>();
  readonly graph: RoadGraph;
  selection: Selection = null;
  private listeners = new Map<StoreEvent, Set<Listener>>();

  constructor(public state: GameState, public map: MapData) {
    for (const f of map.fields) this.fieldById.set(f.id, f);
    this.graph = new RoadGraph(map.graph);
  }

  on(evt: StoreEvent, fn: Listener): () => void {
    let set = this.listeners.get(evt);
    if (!set) this.listeners.set(evt, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  emit(evt: StoreEvent, payload?: unknown): void {
    const set = this.listeners.get(evt);
    if (set) for (const fn of [...set]) fn(payload);
  }

  // ---------- Abfragen ----------
  ownedAreaHa(): number {
    let sum = 0;
    for (const [id, fs] of Object.entries(this.state.fields)) if (fs.owned) sum += this.fieldById.get(id)?.areaHa ?? 0;
    return sum;
  }
  unreadCount(): number {
    return this.state.mail.reduce((n, m) => n + (m.read ? 0 : 1), 0);
  }

  // ---------- Post ----------
  addMail(text: string, extra: Partial<Pick<MailMessage, 'fieldId' | 'action'>> = {}): void {
    const s = this.state;
    s.mail.unshift({ id: s.nextMailId++, day: s.day, text, read: false, ...extra });
    if (s.mail.length > 100) s.mail.length = 100;
    this.emit('mail');
  }
  markMailRead(): void {
    let changed = false;
    for (const m of this.state.mail) if (!m.read) { m.read = true; changed = true; }
    if (changed) this.emit('mail');
  }

  // ---------- Pacht ----------
  leaseField(id: string): Result {
    const def = this.fieldById.get(id);
    if (!def) return { ok: false, reason: 'Unbekanntes Feld' };
    const fs = this.state.fields[id];
    if (fs?.owned) return { ok: false, reason: 'Bereits gepachtet' };
    const rent = rentPerYear(def);
    if (this.state.money < rent) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= rent;
    if (fs) {
      fs.owned = true;
      fs.leasedAt = this.state.day;
      fs.leasedUntil = this.state.day + LEASE_DAYS;
      fs.warned = false;
      fs.assigned = {};
      fs.plan = emptyPlan();
    } else {
      this.state.fields[id] = newFieldState(this.state.day);
    }
    this.emit('money');
    this.emit('fields', { ids: [id], ownership: true } satisfies FieldsEvent);
    return { ok: true };
  }

  renewLease(id: string): Result {
    const fs = this.state.fields[id];
    if (!fs || !fs.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    fs.leasedUntil += LEASE_DAYS;
    fs.warned = false;
    for (const m of this.state.mail) if (m.fieldId === id && m.action === 'verlaengern') m.done = true;
    this.emit('mail');
    this.emit('fields', { ids: [id], ownership: false } satisfies FieldsEvent);
    return { ok: true };
  }

  // ---------- Einkauf ----------
  buySeed(crop: CropId, ha: number): Result {
    if (!Number.isInteger(ha) || ha < 1 || ha > 500) return { ok: false, reason: 'Menge muss zwischen 1 und 500 ha liegen' };
    const price = ha * CROPS[crop].seedPricePerHa;
    if (this.state.money - price < DISPO_LIMIT) return { ok: false, reason: 'Dispo-Rahmen reicht nicht aus' };
    this.state.money -= price;
    this.state.seeds[crop] += ha;
    this.emit('money');
    this.emit('seeds');
    return { ok: true };
  }

  buyMachine(type: MachineTypeId): Result {
    const spec = MACHINES[type];
    if (this.state.money < spec.price) return { ok: false, reason: 'Nicht genug Geld' };
    const used = new Set(this.state.machines.map((m) => m.parkSlot));
    let slot = 0;
    while (used.has(slot)) slot++;
    const [x, y] = parkPosition(this.map.hof, slot);
    this.state.money -= spec.price;
    this.state.machines.push({
      id: `m${this.state.nextMachineId++}`, type, x, y, heading: 0, status: 'bereit', job: null, path: [], parkSlot: slot,
      fuel: spec.tank, tankStop: null, tankLeft: 0,
    });
    this.addMail(`${spec.name} wurde auf deinen Hof geliefert.`);
    this.emit('money');
    this.emit('machines');
    return { ok: true };
  }

  sellMachine(id: string): Result {
    const idx = this.state.machines.findIndex((m) => m.id === id);
    const m = this.state.machines[idx];
    if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
    if (m.status !== 'bereit') return { ok: false, reason: 'Maschine ist unterwegs' };
    const spec = MACHINES[m.type];
    const amount = Math.round(spec.price * SELL_FACTOR);
    this.state.money += amount;
    this.state.machines.splice(idx, 1);
    const freed: string[] = [];
    for (const [fid, fs] of Object.entries(this.state.fields)) {
      for (const [action, mid] of Object.entries(fs.assigned)) {
        if (mid !== id) continue;
        delete fs.assigned[action as ActionId];
        freed.push(fid);
      }
    }
    if (freed.length) this.emit('fields', { ids: freed, ownership: false } satisfies FieldsEvent);
    if (this.selection?.type === 'machine' && this.selection.id === id) this.select(null);
    this.addMail(`${spec.name} verkauft: +${formatEuro(amount)}`);
    this.emit('money');
    this.emit('machines');
    return { ok: true };
  }

  // ---------- Jobs ----------
  assignJob(machineId: string, fieldId: string, crop: CropId | null): Result {
    const r = startJob(this, machineId, fieldId, crop);
    if (r.ok) {
      this.emit('machines');
      this.emit('seeds');
    }
    return r;
  }
  cancelJob(machineId: string): Result {
    const r = abortJob(this, machineId);
    if (r.ok) {
      this.emit('machines');
      this.emit('seeds');
    }
    return r;
  }

  // ---------- Automatik ----------
  /** Maschine dauerhaft einem Feld zuordnen (machineId = null hebt die Zuordnung auf). */
  assignMachine(fieldId: string, action: ActionId, machineId: string | null): Result {
    const def = this.fieldById.get(fieldId);
    const fs = this.state.fields[fieldId];
    if (!def || !fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (!actionsForKind(def.kind).includes(action)) return { ok: false, reason: 'Das ist hier nicht möglich' };
    const m = machineId === null ? null : this.state.machines.find((x) => x.id === machineId);
    if (machineId !== null && !m) return { ok: false, reason: 'Maschine nicht gefunden' };
    if (m && MACHINES[m.type].action !== action) return { ok: false, reason: 'Maschine kann das nicht' };
    if (m) fs.assigned[action] = m.id;
    else delete fs.assigned[action];
    this.emit('fields', { ids: [fieldId], ownership: false } satisfies FieldsEvent);
    if (m) dispatchMachine(this, m);
    return { ok: true };
  }

  /** Anbauplan: Frucht festlegen, die in diesem Monat gesät wird (null = Monat bleibt frei). */
  setPlanMonth(fieldId: string, month: number, crop: CropId | null): Result {
    const def = this.fieldById.get(fieldId);
    const fs = this.state.fields[fieldId];
    if (!def || !fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (def.kind !== 'acker') return { ok: false, reason: 'Nur auf Äckern kann gesät werden' };
    if (!Number.isInteger(month) || month < 0 || month > 11) return { ok: false, reason: 'Unbekannter Monat' };
    if (crop) {
      const chk = checkPlan(fs.plan, month, crop);
      if (!chk.ok) return chk;
    }
    fs.plan[month] = crop;
    this.emit('fields', { ids: [fieldId], ownership: false } satisfies FieldsEvent);
    dispatchAll(this);
    return { ok: true };
  }

  /** Felder, denen die Maschine zugeordnet ist. */
  fieldsOfMachine(machineId: string): FieldDef[] {
    const out: FieldDef[] = [];
    for (const [id, fs] of Object.entries(this.state.fields)) {
      if (!fs.owned || !Object.values(fs.assigned).includes(machineId)) continue;
      const def = this.fieldById.get(id);
      if (def) out.push(def);
    }
    return out;
  }

  // ---------- Sonstiges ----------
  setSpeed(speed: GameState['speed']): void {
    this.state.speed = speed;
    this.emit('speed');
  }
  select(sel: Selection): void {
    this.selection = sel;
    this.emit('selection');
  }
  updateSettings(patch: Partial<GameState['settings']>): void {
    Object.assign(this.state.settings, patch);
    this.emit('settings');
  }
  fieldState(id: string): FieldState | undefined {
    return this.state.fields[id];
  }
}
