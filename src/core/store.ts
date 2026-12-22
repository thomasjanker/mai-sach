import {
  BETRIEB_PRICE, BIOGAS, CROPS, DISPO_LIMIT, ENERGIE, GASTSTAETTE, GOODS, MACHINES, SELL_FACTOR, VERARBEITUNG,
  type ActionId, type BuyerKind, type CropId, type GoodId, type MachineTypeId,
} from '../config/balance';
import { dispatchAll, dispatchMachine } from './auto';
import { deliveryAccepted, ownsVerarbeiter } from './betriebe';
import { formatDate, yearOf } from './clock';
import { consumersOf, plantPrice, shareSum } from './energy';
import { actionsForKind, leaseYearEnd, newFieldState, rentPerYear } from './fields';
import { PLAN_YEARS, checkPlan, emptyPlan, resizePlan } from './plan';
import { formatEuro } from './format';
import { hofOf } from './hof';
import { recordLedger, type LedgerKey } from './ledger';
import type { Abnehmer, FieldDef, HofDef, Kraftwerk, MapData } from './mapTypes';
import { RoadGraph } from './roads';
import { abortJob, createMachine, startJob, startTransport } from './sim';
import type { FieldState, GameState, MachineState, MailMessage, Result } from './types';
import { NO_RIVALS, type WorldLink } from './world';

export type StoreEvent = 'money' | 'day' | 'fields' | 'machines' | 'mail' | 'selection' | 'settings' | 'seeds' | 'storage' | 'energy' | 'rivals' | 'notice';
export interface FieldsEvent { ids: string[]; ownership: boolean }
/** Klickziel „Biogasanlage“ im Aktionsmenü (statt einer Feld-Kennung). */
export type Selection = { type: 'machine' | 'field' | 'abnehmer' | 'kraftwerk'; id: string } | null;

type Listener = (payload?: any) => void;

/** Erklärung in der Kaufbestätigung: was der Betrieb verarbeitet und womit er verdient. */
function betriebWelcome(kind: BuyerKind): string {
  if (kind === 'biogas') {
    return `Mais und Gras, die du dort ablieferst, werden zu Strom für dein Stromlager (${BIOGAS.kwhPerT.mais} kWh je t Mais, ${BIOGAS.kwhPerT.gras} kWh je t Gras); den Gärrest bringt die Maschine als Dünger mit zurück.`;
  }
  if (kind === 'gaststaette') {
    return `Bring Brot und Bier mit dem Kühllaster dorthin: Die Gäste kaufen täglich bis zu ${GASTSTAETTE.perDay.bier!.toLocaleString('de-DE')} t Bier und ${GASTSTAETTE.perDay.brot!.toLocaleString('de-DE')} t Brot aus dem Vorrat (Lager: ${GASTSTAETTE.capT} t je Ware).`;
  }
  const v = VERARBEITUNG[kind];
  return `${GOODS[v.input].name} wird dort zu ${GOODS[v.product].name} (${v.productPerT} t je t, ${v.kwhPerT} kWh Strom) und bringt erst beim Verkauf in den Gaststätten Geld. `
    + (kind === 'brauerei'
      ? 'Ein Kühllaster war dabei: Er holt das Bier von selbst hier ab.'
      : 'Zum Ausliefern brauchst du einen Kühllaster, den es beim Maschinenhändler gibt.');
}

export class GameStore {
  readonly fieldById = new Map<string, FieldDef>();
  private readonly buyers = new Map<string, Abnehmer>();
  readonly graph: RoadGraph;
  selection: Selection = null;
  private listeners = new Map<StoreEvent, Set<Listener>>();

  /** Der Hof dieses Spiels. */
  get hof(): HofDef {
    return hofOf(this.map, this.state.hofId);
  }

  constructor(public state: GameState, public map: MapData, public world: WorldLink = NO_RIVALS) {
    for (const f of map.fields) this.fieldById.set(f.id, f);
    for (const b of map.abnehmer) this.buyers.set(b.id, b);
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

  /** Buchung in die Wirtschaftsstatistik (das Konto ändert der Aufrufer). */
  record(key: LedgerKey, amount: number): void {
    recordLedger(this.state, key, amount);
  }

  // ---------- Pacht ----------
  leaseField(id: string): Result {
    const def = this.fieldById.get(id);
    if (!def) return { ok: false, reason: 'Unbekanntes Feld' };
    const other = this.world.fieldOwner(id);
    if (other) return { ok: false, reason: `Gepachtet von ${other.name}` };
    const fs = this.state.fields[id];
    if (fs?.owned) return { ok: false, reason: 'Bereits gepachtet' };
    const rent = rentPerYear(def);
    if (this.state.money < rent) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= rent;
    this.record('pacht', -rent);
    if (fs) {
      fs.owned = true;
      fs.leasedAt = this.state.day;
      fs.endsAt = null;
      fs.assigned = {};
      fs.plan = emptyPlan();
      fs.planStart = yearOf(this.state.day);
    } else {
      this.state.fields[id] = newFieldState(this.state.day);
    }
    this.emit('money');
    this.emit('fields', { ids: [id], ownership: true } satisfies FieldsEvent);
    return { ok: true };
  }

  /** Pacht zum Ende des laufenden Pachtjahres kündigen; bis dahin bleibt das Feld nutzbar. */
  cancelLease(id: string): Result {
    const def = this.fieldById.get(id);
    const fs = this.state.fields[id];
    if (!def || !fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (fs.endsAt !== null) return { ok: false, reason: 'Pacht ist schon gekündigt' };
    fs.endsAt = leaseYearEnd(fs, this.state.day);
    this.addMail(`Pacht für ${def.name} gekündigt: Sie endet am ${formatDate(fs.endsAt)}. Bis dahin kannst du das Feld weiter nutzen.`, { fieldId: id, action: 'zeigen' });
    this.emit('fields', { ids: [id], ownership: false } satisfies FieldsEvent);
    return { ok: true };
  }

  /** Kündigung zurücknehmen, solange die Pacht noch läuft. */
  revokeCancellation(id: string): Result {
    const fs = this.state.fields[id];
    if (!fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (fs.endsAt === null) return { ok: false, reason: 'Pacht ist nicht gekündigt' };
    fs.endsAt = null;
    this.emit('fields', { ids: [id], ownership: false } satisfies FieldsEvent);
    return { ok: true };
  }

  // ---------- Einkauf ----------
  buySeed(crop: CropId, ha: number): Result {
    if (!Number.isInteger(ha) || ha < 1 || ha > 500) return { ok: false, reason: 'Menge muss zwischen 1 und 500 ha liegen' };
    const price = ha * CROPS[crop].seedPricePerHa;
    if (this.state.money - price < DISPO_LIMIT) return { ok: false, reason: 'Dispo-Rahmen reicht nicht aus' };
    this.state.money -= price;
    this.record('saatgut', -price);
    this.state.seeds[crop] += ha;
    this.emit('money');
    this.emit('seeds');
    return { ok: true };
  }

  private addMachine(type: MachineTypeId): MachineState {
    const used = new Set(this.state.machines.map((m) => m.parkSlot));
    let slot = 0;
    while (used.has(slot)) slot++;
    const m = createMachine(type, `m${this.state.nextMachineId++}`, slot, this.hof, this.map.abnehmer);
    this.state.machines.push(m);
    return m;
  }

  buyMachine(type: MachineTypeId): Result {
    const spec = MACHINES[type];
    if (type === 'kuehllaster' && !ownsVerarbeiter(this.state, this.map)) return { ok: false, reason: 'Kühllaster gibt es erst mit einer eigenen Bäckerei oder Brauerei' };
    if (this.state.money < spec.price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= spec.price;
    this.record('maschinen', -spec.price);
    this.addMachine(type);
    this.addMail(`${spec.name} wurde auf deinen Hof geliefert.`);
    this.emit('money');
    this.emit('machines');
    return { ok: true };
  }

  /** Einen Betrieb (Biogasanlage, Bäckerei, Brauerei, Gaststätte) kaufen; zur Brauerei gehört ein Kühllaster. */
  buyBetrieb(id: string): Result {
    const b = this.abnehmerById(id);
    if (!b) return { ok: false, reason: 'Betrieb nicht gefunden' };
    if (this.state.betriebe[id]) return { ok: false, reason: 'Der Betrieb gehört dir schon' };
    const holder = this.world.betriebOwner(id);
    if (holder) return { ok: false, reason: `${b.label} gehört ${holder.name}` };
    const price = BETRIEB_PRICE[b.kind];
    if (this.state.money < price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= price;
    this.record('betriebe', -price);
    this.state.betriebe[id] = { stock: {}, open: true };
    if (b.kind === 'brauerei') this.addMachine('kuehllaster');
    this.addMail(`${b.label} gehört jetzt dir (−${formatEuro(price)})! ${betriebWelcome(b.kind)}`);
    this.emit('money');
    this.emit('machines');
    this.emit('storage');
    this.emit('selection');
    return { ok: true };
  }

  /** Lieferungen und Strom von Mitspielern im eigenen Betrieb annehmen oder nicht. */
  setBetriebOpen(id: string, open: boolean): Result {
    const bs = this.state.betriebe[id];
    if (!bs) return { ok: false, reason: 'Der Betrieb gehört dir nicht' };
    bs.open = open === true;
    this.emit('storage');
    return { ok: true };
  }

  /** Ein Kraftwerk kaufen: Es erzeugt ab sofort Strom, der zunächst ins Stromlager geht. */
  buyKraftwerk(id: string): Result {
    const k = this.kraftwerkById(id);
    if (!k) return { ok: false, reason: 'Kraftwerk nicht gefunden' };
    const e = this.state.energie;
    if (e.plants[id]) return { ok: false, reason: 'Das Kraftwerk gehört dir schon' };
    const holder = this.world.kraftwerkOwner(id);
    if (holder) return { ok: false, reason: `Das Kraftwerk gehört ${holder.name}` };
    const price = plantPrice(k);
    if (this.state.money < price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= price;
    this.record('kraftwerke', -price);
    e.plants[id] = { shares: {} };
    this.addMail(`${k.label} gehört jetzt dir (${k.kw} kW, −${formatEuro(price)}). Sein Strom geht ins Stromlager; am Kraftwerk kannst du ihn einzelnen Abnehmern zuteilen.`);
    this.emit('money');
    this.emit('energy');
    this.emit('selection');
    return { ok: true };
  }

  /** Stromlager um ein Speichermodul erweitern. */
  buySpeicher(): Result {
    if (this.state.money < ENERGIE.modulePrice) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= ENERGIE.modulePrice;
    this.record('kraftwerke', -ENERGIE.modulePrice);
    this.state.energie.modules += 1;
    this.emit('money');
    this.emit('energy');
    return { ok: true };
  }

  /** Anteil (%) der Erzeugung eines Kraftwerks, der an einen Abnehmer geht; die Summe aller Anteile bleibt bei höchstens 100 %. */
  setShare(plantId: string, consumerId: string, pct: number): Result {
    const plant = this.state.energie.plants[plantId];
    if (!plant) return { ok: false, reason: 'Das Kraftwerk gehört dir nicht' };
    if (!consumersOf(this.map).some((b) => b.id === consumerId)) return { ok: false, reason: 'Dieser Abnehmer braucht keinen Strom' };
    const others = shareSum(plant.shares) - (plant.shares[consumerId] ?? 0);
    const v = Math.max(0, Math.min(100 - others, Math.round(pct)));
    if (v > 0 && !this.state.betriebe[consumerId] && !this.world.betriebOwner(consumerId)) return { ok: false, reason: 'Dieser Betrieb gehört niemandem' };
    if (v > 0) plant.shares[consumerId] = v;
    else delete plant.shares[consumerId];
    this.emit('energy');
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
    this.record('verkauf', amount);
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
  assignJob(machineId: string, fieldId: string, crop: CropId | null, action?: ActionId): Result {
    const r = startJob(this, machineId, fieldId, crop, action);
    if (r.ok) {
      this.emit('machines');
      this.emit('seeds');
    }
    return r;
  }
  abnehmerById(id: string): Abnehmer | undefined {
    return this.buyers.get(id);
  }
  kraftwerkById(id: string): Kraftwerk | undefined {
    return this.map.kraftwerke.find((k) => k.id === id);
  }

  /** Nächster Abnehmer für eine Ware: je Art abwechselnd, nach dem zuletzt belieferten der nächste ausgewählte, danach wieder von vorn. */
  nextDeliveryTarget(m: MachineState, good: GoodId): Abnehmer | null {
    const kind = GOODS[good].buyer;
    const chosen = this.map.abnehmer.filter((b) => b.kind === kind && m.deliverTo.includes(b.id) && deliveryAccepted(this, b, good));
    if (!chosen.length) return null;
    const last = chosen.findIndex((b) => b.id === m.lastDelivery[kind]);
    return chosen[(last + 1) % chosen.length]!;
  }

  /** Festlegen, welche Abnehmer ein Transporter beliefert (mindestens einer). */
  setDeliverTargets(machineId: string, ids: string[]): Result {
    const m = this.state.machines.find((x) => x.id === machineId);
    if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
    if (!MACHINES[m.type].actions.includes('transport')) return { ok: false, reason: 'Diese Maschine kann nichts transportieren' };
    const valid = this.map.abnehmer.map((b) => b.id).filter((id) => ids.includes(id));
    if (!valid.length) return { ok: false, reason: 'Mindestens ein Abnehmer muss ausgewählt sein' };
    m.deliverTo = valid;
    this.emit('machines');
    return { ok: true };
  }

  /** Ware aus dem Lager zum nächsten Abnehmer der Maschine fahren (die mit dem größten Vorrat zuerst). */
  startTransport(machineId: string): Result {
    return startTransport(this, machineId);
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
    if (m && !MACHINES[m.type].actions.includes(action)) return { ok: false, reason: 'Maschine kann das nicht' };
    if (m) fs.assigned[action] = m.id;
    else delete fs.assigned[action];
    this.emit('fields', { ids: [fieldId], ownership: false } satisfies FieldsEvent);
    if (m) dispatchMachine(this, m);
    return { ok: true };
  }

  /** Anbauplan: Frucht festlegen, die an dieser Stelle der Zeitleiste gesät wird (Monat 0–11, bei Fruchtfolge bis 35; null = bleibt frei). */
  setPlanMonth(fieldId: string, pos: number, crop: CropId | null): Result {
    const def = this.fieldById.get(fieldId);
    const fs = this.state.fields[fieldId];
    if (!def || !fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (def.kind !== 'acker') return { ok: false, reason: 'Nur auf Äckern kann gesät werden' };
    if (!Number.isInteger(pos) || pos < 0 || pos >= fs.plan.length) return { ok: false, reason: 'Unbekannter Monat' };
    if (crop) {
      const chk = checkPlan(fs.plan, pos, crop);
      if (!chk.ok) return chk;
    }
    fs.plan[pos] = crop;
    this.emit('fields', { ids: [fieldId], ownership: false } satisfies FieldsEvent);
    dispatchAll(this);
    return { ok: true };
  }

  /** Fruchtfolge: nur dieses Jahr (1) oder drei Jahre reihum (3). Das laufende Jahr wird Planjahr 1. */
  setPlanYears(fieldId: string, years: number): Result {
    const def = this.fieldById.get(fieldId);
    const fs = this.state.fields[fieldId];
    if (!def || !fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (def.kind !== 'acker') return { ok: false, reason: 'Nur auf Äckern kann gesät werden' };
    if (!PLAN_YEARS.includes(years as 1 | 3)) return { ok: false, reason: 'Die Fruchtfolge dauert 1 oder 3 Jahre' };
    const r = resizePlan(fs, years, this.state.day);
    fs.plan = r.plan;
    fs.planStart = r.planStart;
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
