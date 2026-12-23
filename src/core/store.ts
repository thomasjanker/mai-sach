import {
  BETRIEB_FAHRZEUG, BETRIEB_PRICE, BIOGAS, BUYERS, CROPS, CROP_IDS, DISPO_LIMIT, ENERGIE, GEMUESEHOF, GOODS, GOOD_IDS, HOLZBETRIEB, MACHINES, OBSTHOF, PFERDEHOF, TANKSTELLE, VERARBEITUNG, VERKAUF, FUEL_PRICE_PER_L, produkteVon,
  type ActionId, type BuyerKind, type CropId, type GoodId, type MachineTypeId,
} from '../config/balance';
import { dispatchAll, dispatchMachine } from './auto';
import { isVerkauf, kaufSperre } from './betriebe';
import { GEMEINDE, anteile, buyersOf, nimmt, type Anteile } from './verteilung';
import { formatDate, formatMonths } from './clock';
import { plantPrice } from './energy';
import { actionsForKind, anbauSperre, leaseYearEnd, newFieldState, rentPerYear } from './fields';
import { abnehmerDativ, aufzaehlung, formatEuro, formatEuroL } from './format';
import { hofOf } from './hof';
import { recordLedger, type LedgerKey } from './ledger';
import type { Abnehmer, FieldDef, HofDef, Kraftwerk, MapData } from './mapTypes';
import { RoadGraph } from './roads';
import { abortJob, createMachine, heimat, startJob, startReturn, startTransport } from './sim';
import type { FieldState, GameState, MachineState, MailMessage, Result } from './types';
import { NO_RIVALS, type WorldLink } from './world';

export type StoreEvent = 'money' | 'day' | 'fields' | 'machines' | 'mail' | 'selection' | 'settings' | 'seeds' | 'storage' | 'energy' | 'rivals' | 'verteilung' | 'notice' | 'speed';
export interface FieldsEvent { ids: string[]; ownership: boolean }
/** Klickziel „Biogasanlage“ im Aktionsmenü (statt einer Feld-Kennung). */
export type Selection = { type: 'machine' | 'field' | 'abnehmer' | 'kraftwerk' | 'tankstelle'; id: string } | null;

type Listener = (payload?: any) => void;

/** Erklärung in der Kaufbestätigung: was der Betrieb verarbeitet und womit er verdient. */
function betriebWelcome(b: Abnehmer): string {
  const kind = b.kind;
  if (kind === 'holzbetrieb') {
    const p = HOLZBETRIEB.produkte[b.produkt!];
    return `Das Holz, das dort ankommt, wird zu ${p.name} (${p.perT.toLocaleString('de-DE')} t je t Holz) und gleich an Kunden verkauft: ${formatEuro(p.pricePerT)} je t. Der Harvester liefert direkt aus dem Wald, wenn deine Verteilung das vorsieht.`;
  }
  if (kind === 'biogas') {
    return `Mais, den du dort ablieferst, wird zu Biogas (${BIOGAS.kwhPerT.mais} kWh je t), das ins Gasnetz eingespeist wird: ${Math.round(BIOGAS.gasPricePerKwh * 100)} ct je kWh.`;
  }
  if (kind === 'pferdehof') {
    return `Der Lieferwagen bringt Heu dorthin, wenn deine Verteilung das vorsieht. Täglich werden bis zu ${PFERDEHOF.perDayT.toLocaleString('de-DE')} t aus dem Vorrat verfüttert (Lager: ${PFERDEHOF.capT} t), und die Reitstunden bringen ${formatEuro(PFERDEHOF.pricePerT)} je verfütterter Tonne.`;
  }
  if (kind === 'gemuesehof') {
    return `Ein Kartoffelroder war dabei. Der Lieferwagen bringt Kartoffeln dorthin, wenn deine Verteilung das vorsieht. Im Hofladen kaufen die Kunden täglich bis zu ${GEMUESEHOF.perDayT.toLocaleString('de-DE')} t aus dem Vorrat (Lager: ${GEMUESEHOF.capT} t) für ${formatEuro(GEMUESEHOF.pricePerT)} je t.`;
  }
  if (kind === 'obsthof') {
    const s = OBSTHOF.sorten[b.obst!];
    return `Hier wachsen ${s.name}, in der Saison (${formatMonths(s.months)}) werden daraus jeden Tag ${s.perDayT.toLocaleString('de-DE')} t Fruchtsaft. Ein Lieferwagen gehört dazu: Er bringt den Saft nach deiner Verteilung zu ${abnehmerDativ(['saft'])} (${formatEuro(GOODS.saft.pricePerT)} je t). Was liegen bleibt, kaufen Kunden ab Hof für ${formatEuro(OBSTHOF.pricePerT)} je t. Ernten musst du nichts. Jetzt kannst du auch Getränkemärkte und Gaststätten kaufen.`;
  }
  if (isVerkauf(kind)) {
    const v = VERKAUF[kind];
    const waren = BUYERS[kind].goods.map((g) => `${v.perDay[g]!.toLocaleString('de-DE')} t ${GOODS[g].name}`);
    return `Der Lieferwagen bringt die Ware dorthin, wenn deine Verteilung das vorsieht. Die ${kind === 'gaststaette' ? 'Gäste' : 'Kunden'} kaufen täglich bis zu ${aufzaehlung(waren)} aus dem Vorrat (Lager: ${v.capT} t je Ware).`;
  }
  const v = VERARBEITUNG[kind];
  const produkte = Object.entries(v.products) as [GoodId, number][];
  return `${GOODS[v.input].name} wird dort zu ${aufzaehlung(produkte.map(([p, je]) => `${GOODS[p].name} (${je.toLocaleString('de-DE')} t je t)`))} und bringt erst beim Verkauf Geld. `
    + `Ein Lieferwagen gehört dazu: Er bringt ${aufzaehlung(produkte.map(([p]) => GOODS[p].name))} nach deiner Verteilung zu ${abnehmerDativ(produkte.map(([p]) => p))}.`;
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
      fs.anbau = null;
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
  /** Saatgut gibt es nur für Früchte, für die man die Maschinen hat. */
  buySeed(crop: CropId, ha: number): Result {
    const locked = anbauSperre(this.state.machines, crop);
    if (locked) return { ok: false, reason: locked };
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

  /** Kleinster freier Parkplatz an diesem Standort (Betrieb oder, mit null, Hof). */
  private freierPlatz(ort: string | null): number {
    const used = new Set(this.state.machines.filter((m) => m.betrieb === ort).map((m) => m.parkSlot));
    let slot = 0;
    while (used.has(slot)) slot++;
    return slot;
  }

  private addMachine(type: MachineTypeId, betrieb: string | null = null): MachineState {
    const m = createMachine(type, `m${this.state.nextMachineId++}`, this.freierPlatz(betrieb), heimat(this, { betrieb }), betrieb);
    this.state.machines.push(m);
    return m;
  }

  buyMachine(type: MachineTypeId): Result {
    const spec = MACHINES[type];
    if (this.state.money < spec.price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= spec.price;
    this.record('maschinen', -spec.price);
    this.addMachine(type);
    this.addMail(`${spec.name} wurde auf deinen Hof geliefert.`);
    this.emit('money');
    this.emit('machines');
    return { ok: true };
  }

  /** Einen Betrieb kaufen; zu manchen gehört ein Fahrzeug (BETRIEB_FAHRZEUG). */
  buyBetrieb(id: string): Result {
    const b = this.abnehmerById(id);
    if (!b) return { ok: false, reason: 'Betrieb nicht gefunden' };
    if (this.state.betriebe[id]) return { ok: false, reason: 'Der Betrieb gehört dir schon' };
    const holder = this.world.betriebOwner(id);
    if (holder) return { ok: false, reason: `${b.label} gehört ${holder.name}` };
    const locked = kaufSperre(this.state, this.map, b.kind);
    if (locked) return { ok: false, reason: locked };
    const price = BETRIEB_PRICE[b.kind];
    if (this.state.money < price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= price;
    this.record('betriebe', -price);
    this.state.betriebe[id] = { stock: {}, open: true };
    this.assignOrphaned(b);
    if (BUYERS[b.kind].goods.length) { // sonst gibt es nichts zu verteilen
      this.state.verteilungOffen.push(id);
      this.world.betriebGekauft(id);
    }
    const fahrzeug = BETRIEB_FAHRZEUG[b.kind];
    if (fahrzeug) this.addMachine(fahrzeug, fahrzeug === 'lieferwagen' ? id : null);
    this.addMail(`${b.label} gehört jetzt dir (−${formatEuro(price)})! ${betriebWelcome(b)}`);
    this.emit('money');
    this.emit('machines');
    this.emit('storage');
    this.emit('selection');
    this.emit('verteilung');
    return { ok: true };
  }

  /**
   * Gibt es für eine Ware nach dem Kauf keine Gemeinde mehr (Brauerei: nur eine) und hat der Käufer noch keinen
   * gekauften Betrieb dafür eingestellt, bliebe sie liegen: Dann geht sie zu 100 % an den neuen Betrieb.
   */
  private assignOrphaned(b: Abnehmer): void {
    for (const good of BUYERS[b.kind].goods) {
      if (buyersOf(this, good, false).length) continue;
      if (Object.entries(anteile(this, good)).some(([key, pct]) => key !== GEMEINDE && pct > 0)) continue;
      this.state.verteilung[good] = { [b.id]: 100 };
      delete this.state.guthaben[good];
    }
  }

  /** Einen Lieferwagen dauerhaft dem Hof (null) oder einem eigenen Betrieb zuordnen, der Ware ausliefert. */
  setStandort(machineId: string, betriebId: string | null): Result {
    const m = this.state.machines.find((x) => x.id === machineId);
    if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
    if (!MACHINES[m.type].actions.includes('transport')) return { ok: false, reason: 'Nur Lieferwagen lassen sich zuordnen' };
    if (betriebId !== null) {
      const b = this.abnehmerById(betriebId);
      if (!b || !this.state.betriebe[betriebId]) return { ok: false, reason: 'Der Betrieb gehört dir nicht' };
      if (!produkteVon(b.kind).length) return { ok: false, reason: 'Dort gibt es nichts abzuholen' };
    }
    if (m.betrieb === betriebId) return { ok: true };
    m.parkSlot = this.freierPlatz(betriebId);
    m.betrieb = betriebId;
    if (m.status === 'bereit' || m.status === 'rueckfahrt') startReturn(this, m); // sonst erst nach dem Auftrag
    this.emit('machines');
    return { ok: true };
  }

  /** Lieferungen von Mitspielern im eigenen Betrieb annehmen oder nicht. */
  setBetriebOpen(id: string, open: boolean): Result {
    const bs = this.state.betriebe[id];
    if (!bs) return { ok: false, reason: 'Der Betrieb gehört dir nicht' };
    bs.open = open === true;
    this.emit('storage');
    return { ok: true };
  }

  /** Ein Kraftwerk kaufen: Es erzeugt ab sofort Strom für den Netzbetreiber. */
  buyKraftwerk(id: string): Result {
    const k = this.kraftwerkById(id);
    if (!k) return { ok: false, reason: 'Kraftwerk nicht gefunden' };
    const e = this.state.energie;
    if (e.plants.includes(id)) return { ok: false, reason: 'Das Kraftwerk gehört dir schon' };
    const holder = this.world.kraftwerkOwner(id);
    if (holder) return { ok: false, reason: `Das Kraftwerk gehört ${holder.name}` };
    const price = plantPrice(k);
    if (this.state.money < price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= price;
    this.record('kraftwerke', -price);
    e.plants.push(id);
    this.addMail(`${k.label} gehört jetzt dir (${k.kw} kW, −${formatEuro(price)}). Sein Strom wird jeden Tag an den Netzbetreiber verkauft (${Math.round(ENERGIE.feedInPricePerKwh * 100)} ct je kWh).`);
    this.emit('money');
    this.emit('energy');
    this.emit('selection');
    return { ok: true };
  }

  /** Eine Tankstelle kaufen: Dort tankt man zum Einkaufspreis und verdient an allen anderen, die dort tanken. */
  buyTankstelle(id: string): Result {
    const s = this.map.stations.find((x) => x.id === id);
    if (!s) return { ok: false, reason: 'Tankstelle nicht gefunden' };
    if (this.state.tankstellen.includes(id)) return { ok: false, reason: 'Die Tankstelle gehört dir schon' };
    const holder = this.world.tankstelleOwner(id);
    if (holder) return { ok: false, reason: `Die Tankstelle gehört ${holder.name}` };
    const price = TANKSTELLE.price;
    if (this.state.money < price) return { ok: false, reason: 'Nicht genug Geld' };
    this.state.money -= price;
    this.record('betriebe', -price);
    this.state.tankstellen.push(id);
    this.addMail(`Die Tankstelle ${s.name} gehört jetzt dir (−${formatEuro(price)}). Deine Fahrzeuge tanken dort für ${formatEuroL(TANKSTELLE.einkaufPerL)} je Liter; an allen anderen, die dort tanken, verdienst du ${formatEuroL(FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL)} je Liter. In der Verteilung legst du fest, wo deine Fahrzeuge tanken.`);
    this.emit('money');
    this.emit('selection');
    this.emit('verteilung');
    return { ok: true };
  }

  /** Wo die eigenen Fahrzeuge tanken (null: an der nächsten Tankstelle). Wirkt ab dem nächsten leeren Tank. */
  setTankwahl(id: string | null): Result {
    if (id !== null && !this.map.stations.some((s) => s.id === id)) return { ok: false, reason: 'Unbekannte Tankstelle' };
    this.state.tankwahl = id;
    this.emit('verteilung');
    return { ok: true };
  }

  /** Nur im Einzelspieler; 0 = Pause. */
  setSpeed(speed: number): void {
    this.state.speed = speed;
    this.emit('speed');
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

  /** Verteilung einer Ware festlegen: ganze Prozente je Ziel, zusammen 100 (oder nichts: dann wird die Ware nicht geliefert). */
  setVerteilung(good: GoodId, shares: Anteile): Result {
    if (!GOOD_IDS.includes(good) || typeof shares !== 'object' || !shares) return { ok: false, reason: 'Unbekannte Ware' };
    const entries = Object.entries(shares).filter(([, pct]) => pct !== 0);
    if (entries.some(([key]) => { const b = this.abnehmerById(key); return key !== GEMEINDE && !(b && nimmt(b, good)); })) return { ok: false, reason: 'Unbekanntes Ziel' };
    if (entries.some(([, pct]) => !Number.isInteger(pct) || pct < 0 || pct > 100)) return { ok: false, reason: 'Anteile sind ganze Prozente von 0 bis 100' };
    const sum = entries.reduce((a, [, pct]) => a + pct, 0);
    if (sum !== 0 && sum !== 100) return { ok: false, reason: `Die Anteile für ${GOODS[good].name} müssen zusammen 100 % ergeben` };
    this.state.verteilung[good] = Object.fromEntries(entries);
    delete this.state.guthaben[good];
    this.emit('verteilung'); // wirkt ab der nächsten Abfahrt
    return { ok: true };
  }

  /** Die Verteilung zu diesen neu gekauften Betrieben wurde gezeigt. */
  verteilungGesehen(ids: string[]): Result {
    this.state.verteilungOffen = this.state.verteilungOffen.filter((id) => !ids.includes(id));
    this.emit('verteilung');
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

  /** Festlegen, welche Frucht jedes Jahr auf dem Acker gesät wird (null = nichts); nur, wofür man die Maschinen hat. */
  setAnbau(fieldId: string, crop: CropId | null): Result {
    const def = this.fieldById.get(fieldId);
    const fs = this.state.fields[fieldId];
    if (!def || !fs?.owned) return { ok: false, reason: 'Feld gehört dir nicht' };
    if (def.kind !== 'acker') return { ok: false, reason: 'Nur auf Äckern kann gesät werden' };
    if (crop !== null && !CROP_IDS.includes(crop)) return { ok: false, reason: 'Unbekannte Frucht' };
    const locked = crop && anbauSperre(this.state.machines, crop);
    if (locked) return { ok: false, reason: locked };
    fs.anbau = crop;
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
