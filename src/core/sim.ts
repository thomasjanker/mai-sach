import {
  CROPS, DAY_SECONDS, FUEL_PRICE_PER_L, FUEL_WORK_FACTOR, GOODS, GOOD_IDS, GRAS, MACHINES,
  REFUEL_SECONDS, TANKSTELLE, WALD, isProduct, workSpeed, type ActionId, type CropId, type GoodId, type MachineTypeId,
} from '../config/balance';
import { dispatchMachine } from './auto';
import { ladeWaren, processDelivery, vorratAn } from './betriebe';
import { runDailyTick } from './daily';
import { bookTrip, nextTarget } from './verteilung';
import { checkAction, harvestTonnes, yieldFactor } from './fields';
import { formatEuro } from './format';
import { getLanes } from './lanes';
import { emptyStock, cargoGood, stockTotal } from './stock';
import { addUsage, emptyUsage, rollUsage } from './usage';
import type { Abnehmer } from './mapTypes';
import type { GameStore } from './store';
import type { MachineState, Result } from './types';
import type { Station } from './mapTypes';

const de1 = (v: number): string => v.toFixed(1).replace('.', ',');

/** Parkposition für Slot k am Hof. */
export function parkPosition(hof: { x: number; y: number }, slot: number): [number, number] {
  return [hof.x + (slot % 4) * 30 - 45, hof.y + Math.floor(slot / 4) * 30];
}

/** Neue Maschine, vollgetankt und leer, auf ihrem Parkplatz: an ihrem Standort `ort` (Hof oder Betrieb). */
export function createMachine(type: MachineTypeId, id: string, slot: number, ort: { x: number; y: number }, betrieb: string | null = null): MachineState {
  const [x, y] = parkPosition(ort, slot);
  return {
    id, type, x, y, heading: 0, status: 'bereit', job: null, path: [], parkSlot: slot, usage: emptyUsage(),
    cargo: emptyStock(), cargoFrom: null, betrieb, fuel: MACHINES[type].tank, tankStop: null, tankLeft: 0,
  };
}

/** Wo die Maschine zu Hause ist: ihr Betrieb, sonst (auch wenn er in einer neuen Karte fehlt) der Hof. */
export const heimat = (store: GameStore, m: Pick<MachineState, 'betrieb'>): { x: number; y: number; node: number } =>
  (m.betrieb !== null && store.abnehmerById(m.betrieb)) || store.hof;

function roadTriples(store: GameStore, x: number, y: number, toNode: number): number[] {
  const g = store.graph;
  const a = g.nearestNode(x, y);
  const road = a >= 0 ? g.findPath(a, toNode) : null;
  if (!road) return [];
  const out: number[] = [];
  for (let i = 0; i < road.length; i += 2) out.push(road[i]!, road[i + 1]!, 0);
  return out;
}

const pathLength = (road: number[]): number => {
  let len = 0;
  for (let i = 2; i < road.length; i += 2) len += Math.hypot(road[i]! - road[i - 2]!, road[i + 1]! - road[i - 1]!);
  return len;
};

/** Die in der Verteilung gewählte Tankstelle, sonst die nächste erreichbare (kürzester Weg über die Straßen) von (x, y) aus. */
function findStation(store: GameStore, x: number, y: number): { index: number; road: number[] } | null {
  const g = store.graph;
  const a = g.nearestNode(x, y);
  if (a < 0) return null;
  let best: { index: number; road: number[]; len: number } | null = null;
  for (let index = 0; index < store.map.stations.length; index++) {
    const s = store.map.stations[index]!;
    const road = g.findPath(a, s.node);
    if (!road) continue;
    if (s.id === store.state.tankwahl) return { index, road };
    const len = pathLength(road) + Math.hypot(road[0]! - x, road[1]! - y);
    if (!best || len < best.len) best = { index, road, len };
  }
  return best;
}

/** Tank ist leer: Fahrt/Arbeit merken und zur Tankstelle fahren (die Notreserve verbraucht nichts). */
function beginTankStop(store: GameStore, m: MachineState): void {
  const found = findStation(store, m.x, m.y);
  if (!found) {
    // keine Tankstelle erreichbar: Notbetankung vor Ort, damit die Maschine nicht festsitzt
    m.fuel = MACHINES[m.type].tank;
    store.addMail(`${MACHINES[m.type].name}: Keine Tankstelle erreichbar – Notbetankung vor Ort.`);
    return;
  }
  const station = store.map.stations[found.index]!;
  m.tankStop = { status: m.status === 'rueckfahrt' ? 'rueckfahrt' : 'anfahrt', x: m.x, y: m.y, path: m.path, station: found.index };
  m.path = [];
  for (let i = 0; i < found.road.length; i += 2) m.path.push(found.road[i]!, found.road[i + 1]!, 0);
  m.path.push(station.x, station.y, 0);
  m.status = 'zurTankstelle';
  store.emit('machines');
}

/** Volltanken und bezahlen: an der eigenen Tankstelle zum Einkaufspreis, sonst verdient ihr Besitzer mit. */
function refill(store: GameStore, m: MachineState, station: Station): void {
  const spec = MACHINES[m.type];
  const liters = Math.max(0, spec.tank - m.fuel);
  const own = store.state.tankstellen.includes(station.id);
  const cost = liters * (own ? TANKSTELLE.einkaufPerL : FUEL_PRICE_PER_L);
  store.state.money -= cost;
  store.record('kraftstoff', -cost);
  if (!own) store.world.getankt(station.id, liters);
  m.fuel = spec.tank;
  m.tankLeft = 0;
  store.addMail(`${spec.name} hat bei ${station.name} getankt: ${Math.round(liters)} l, −${formatEuro(cost)}`);
  store.emit('money');
}

function finishRefuel(store: GameStore, m: MachineState): void {
  const stop = m.tankStop!;
  refill(store, m, store.map.stations[stop.station]!);
  m.tankStop = null;
  // zurück an die Stelle, an der der Tank leer wurde, und von dort wie geplant weiter
  m.path = [...roadTriples(store, m.x, m.y, store.graph.nearestNode(stop.x, stop.y)), stop.x, stop.y, 0, ...stop.path];
  m.status = stop.status;
}

export function startReturn(store: GameStore, m: MachineState): void {
  const ziel = heimat(store, m);
  const [px, py] = parkPosition(ziel, m.parkSlot);
  m.path = roadTriples(store, m.x, m.y, ziel.node);
  m.path.push(px, py, 0);
  m.status = 'rueckfahrt';
}

export function startJob(store: GameStore, machineId: string, fieldId: string, crop: CropId | null, action?: ActionId): Result {
  const st = store.state;
  const m = st.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
  if (m.status !== 'bereit' && m.status !== 'rueckfahrt') return { ok: false, reason: 'Maschine ist beschäftigt – erst abbrechen' };
  const def = store.fieldById.get(fieldId);
  if (!def) return { ok: false, reason: 'Unbekanntes Feld' };
  const fs = st.fields[fieldId];
  if (stockTotal(m.cargo) > 0) return { ok: false, reason: 'Maschine hat noch Ladung an Bord' };
  const act = action ?? MACHINES[m.type].actions[0]!;
  const chk = checkAction(def, fs, m.type, act, crop, st);
  if (!chk.ok) return chk;
  if (act === 'abholzen' && !nextTarget(store, 'holz', def.areaHa * WALD.yieldT)) {
    return { ok: false, reason: 'Laut deiner Verteilung nimmt gerade kein Holzbetrieb das Holz an' };
  }
  const lanes = getLanes(def);
  const g = store.graph;
  const a = g.nearestNode(m.x, m.y);
  const road = a >= 0 ? g.findPath(a, def.node) : null;
  if (!road) return { ok: false, reason: 'Kein Weg zum Feld gefunden' };
  const path: number[] = [];
  for (let i = 0; i < road.length; i += 2) path.push(road[i]!, road[i + 1]!, 0);
  const L = lanes.lanes;
  for (let i = 0; i < L.length; i += 4) {
    path.push(L[i]!, L[i + 1]!, 0, L[i + 2]!, L[i + 3]!, 1);
  }
  let reserved = 0;
  if (act === 'saeen' && crop) {
    reserved = def.areaHa;
    st.seeds[crop] -= reserved;
  }
  fs!.lockedBy = m.id;
  m.job = { action: act, fieldId, crop: act === 'saeen' ? crop : null, reserved, workTotal: lanes.total, workDone: 0 };
  m.path = path;
  m.status = 'anfahrt';
  return { ok: true };
}

/** Welche Ware seines Standorts der Transporter als Nächstes holt: die mit dem größten Vorrat (mindestens minT), für die er einen Abnehmer hat. */
export function chooseGood(store: GameStore, m: MachineState, minT: number): GoodId | null {
  let best: GoodId | null = null;
  let most = 0;
  for (const g of ladeWaren(store, m.betrieb)) {
    const have = vorratAn(store, g, m.betrieb);
    if (have < minT || have <= most || !nextTarget(store, g, Math.min(MACHINES[m.type].loadT ?? 0, have))) continue;
    best = g;
    most = have;
  }
  return best;
}

/**
 * Ware nach der Verteilung des Spielers zum nächsten Abnehmer fahren.
 * Ernten liegen im Lager am Hof, Produkte im Betrieb des Lieferwagens: Dort lädt er und fährt dann weiter zum Abnehmer.
 */
export function startTransport(store: GameStore, machineId: string): Result {
  const st = store.state;
  const m = st.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
  const spec = MACHINES[m.type];
  if (!spec.actions.includes('transport')) return { ok: false, reason: 'Diese Maschine kann nichts transportieren' };
  if (m.status !== 'bereit') return { ok: false, reason: 'Maschine ist unterwegs' };
  const good = chooseGood(store, m, 0.05);
  if (!good) return { ok: false, reason: 'Nichts im Lager, das laut Verteilung gerade jemand abnimmt' };
  const load = Math.min(spec.loadT ?? 0, vorratAn(store, good, m.betrieb));
  const ziel = nextTarget(store, good, load)!;
  const target = ziel.b;
  const source = m.betrieb === null ? null : store.abnehmerById(m.betrieb)!;
  const first = source ?? target;
  const g = store.graph;
  const a = g.nearestNode(m.x, m.y);
  const road = a >= 0 ? g.findPath(a, first.node) : null;
  if (!road) return { ok: false, reason: `Kein Weg zu ${first.label} gefunden` };
  if (source && !g.findPath(source.node, target.node)) return { ok: false, reason: `Kein Weg von ${source.label} zu ${target.label} gefunden` };
  const stock = source ? st.betriebe[source.id]!.stock : null;
  bookTrip(store, good, ziel, load);
  if (stock) stock[good]! -= load;
  else st.storage[good] -= load;
  m.cargo = source ? emptyStock() : { ...emptyStock(), [good]: load }; // aus dem Betrieb erst nach dem Abholen
  m.cargoFrom = source?.id ?? null;
  m.path = [];
  for (let i = 0; i < road.length; i += 2) m.path.push(road[i]!, road[i + 1]!, 0);
  m.path.push(first.x, first.y, 0);
  m.job = { action: 'transport', fieldId: '', crop: null, reserved: load, workTotal: 0, workDone: 0, target: target.id, good, ...(source ? { pickup: source.id } : {}) };
  m.status = 'anfahrt';
  store.emit('storage');
  store.emit('machines');
  return { ok: true };
}

/** Harvester: die ganze Ladung aus einem Wald direkt zu einem Holzbetrieb fahren; false, wenn sie gerade niemand annimmt. */
function startWoodDelivery(store: GameStore, m: MachineState): boolean {
  const tonnes = m.cargo.holz;
  const ziel = nextTarget(store, 'holz', tonnes);
  if (!ziel) return false;
  const target = ziel.b;
  const road = roadTriples(store, m.x, m.y, target.node);
  if (!road.length) return false;
  bookTrip(store, 'holz', ziel, tonnes);
  m.job = { action: 'transport', fieldId: '', crop: null, reserved: tonnes, workTotal: 0, workDone: 0, target: target.id, good: 'holz' };
  m.path = [...road, target.x, target.y, 0];
  m.status = 'anfahrt';
  return true;
}

/**
 * Anlieferung: Im eigenen Betrieb wird die Ware verarbeitet. Sonst bezahlt sie der Abnehmer zum Festpreis
 * (der Mitspieler, dem er gehört, oder die Gemeinde).
 */
function arriveAtAbnehmer(store: GameStore, m: MachineState): void {
  const st = store.state;
  const job = m.job!;
  const target = store.abnehmerById(job.target!)!;
  if (job.pickup) {
    // im eigenen Betrieb angekommen: laden und weiter zum Abnehmer
    m.cargo = { ...emptyStock(), [job.good!]: job.reserved };
    delete job.pickup;
    m.path = roadTriples(store, m.x, m.y, target.node);
    m.path.push(target.x, target.y, 0);
    store.emit('machines');
    return;
  }
  const good = cargoGood(m.cargo)!;
  const t = m.cargo[good];
  const name = MACHINES[m.type].name;
  const tText = `${de1(t)} t ${GOODS[good].name}`;
  let text: string;
  let delivered = true;
  const pay = (revenue: number): void => {
    st.money += revenue;
    st.totalRevenue += revenue;
    store.record(good, revenue);
  };
  if (st.betriebe[target.id]) {
    text = `${name} hat ${tText} an deinen Betrieb ${target.label} geliefert: ${processDelivery(store, target, good, t)}`;
  } else {
    const out = store.world.deliver(target.id, good, t);
    if (!out) {
      const revenue = t * GOODS[good].pricePerT;
      pay(revenue);
      text = `${name} hat ${tText} bei ${target.label} abgeliefert: +${formatEuro(revenue)}.`;
    } else if (out.ok) {
      pay(out.paid);
      text = `${name} hat ${tText} bei ${target.label} (${out.owner}) abgeliefert: +${formatEuro(out.paid)}.`;
    } else {
      delivered = false;
      text = `${name} konnte ${tText} nicht bei ${target.label} abliefern: ${target.label} ${out.reason}. Die Ladung kommt zurück.`;
    }
  }
  if (delivered) m.cargo = emptyStock();
  store.addMail(text);
  m.job = null;
  startReturn(store, m);
  dispatchMachine(store, m); // der Harvester fährt von hier gleich zum nächsten Wald
  store.emit('money');
}

/** Zu Hause angekommen: nicht gelieferte Ernten ins Lager; Produkte zurück in ihren Betrieb. */
function unloadCargo(store: GameStore, m: MachineState): void {
  const from = m.cargoFrom;
  m.cargoFrom = null;
  if (stockTotal(m.cargo) <= 0) return;
  const st = store.state;
  for (const g of GOOD_IDS) {
    if (m.cargo[g] <= 0) continue;
    if (!isProduct(g)) st.storage[g] += m.cargo[g];
    else {
      const bs = st.betriebe[from!];
      if (bs) bs.stock[g] = (bs.stock[g] ?? 0) + m.cargo[g];
    }
  }
  m.cargo = emptyStock();
  store.emit('storage');
}

export function abortJob(store: GameStore, machineId: string): Result {
  const st = store.state;
  const m = st.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
  if ((m.status === 'bereit' || m.status === 'rueckfahrt') || !m.job) return { ok: false, reason: 'Maschine hat keinen Auftrag' };
  const job = m.job;
  if (job.action === 'saeen' && job.crop) {
    const frac = Math.min(1, job.workTotal > 0 ? job.workDone / job.workTotal : 0);
    st.seeds[job.crop] += job.reserved * (1 - frac);
  }
  if (job.action === 'transport' && job.pickup) {
    const stock = st.betriebe[job.pickup]!.stock; // noch nicht abgeholt: die Ware bleibt im Betrieb
    stock[job.good!] = (stock[job.good!] ?? 0) + job.reserved;
    store.emit('storage');
  }
  const fs = st.fields[job.fieldId];
  if (fs) fs.lockedBy = null;
  m.job = null;
  if (m.status === 'tankt') refill(store, m, store.map.stations[m.tankStop!.station]!);
  m.tankStop = null;
  startReturn(store, m);
  return { ok: true };
}

function finishJob(store: GameStore, m: MachineState): void {
  const st = store.state;
  const job = m.job!;
  const def = store.fieldById.get(job.fieldId)!;
  const fs = st.fields[job.fieldId]!;
  const name = MACHINES[m.type].name;
  let text: string;
  switch (job.action) {
    case 'saeen':
      fs.crop = job.crop;
      fs.sownAt = st.day;
      fs.reminded = false;
      text = `${name} hat ${def.name} gesät (${CROPS[job.crop!].name}).`;
      break;
    case 'ernten':
    case 'roden':
    case 'haeckseln': {
      const factor = yieldFactor(fs, st.day);
      const tonnes = harvestTonnes(def, fs, st.day);
      const crop = fs.crop!;
      fs.crop = null;
      st.storage[crop] += tonnes;
      store.emit('storage');
      text = `${name} hat ${def.name} (${CROPS[crop].name}) geerntet: ${de1(tonnes)} t kommen ins Lager am Hof`;
      if (factor < 1) text += ` (Ertrag ${Math.round(factor * 100)} %)`;
      break;
    }
    case 'transport':
      return; // Transporte enden beim Abnehmer, nicht auf einem Feld
    case 'maehen': {
      const tonnes = def.areaHa * GRAS.yieldT;
      fs.lastCut = st.day;
      fs.heu = tonnes; // kommt nach dem Trocknen ins Lager
      text = `${name} hat ${def.name} gemäht: ${de1(tonnes)} t Heu trocknen dort ${GRAS.dryDays} Tage`;
      break;
    }
    case 'abholzen': {
      const tonnes = def.areaHa * WALD.yieldT;
      fs.clearedAt = st.day;
      store.world.waldGefaellt(job.fieldId, st.day);
      m.cargo = { ...emptyStock(), holz: tonnes };
      text = `${name} hat ${def.name} abgeholzt: ${de1(tonnes)} t Holz`;
      break;
    }
  }
  fs.lockedBy = null;
  store.addMail(text, { fieldId: job.fieldId });
  store.emit('money');
  store.emit('fields', { ids: [job.fieldId], ownership: false });
  if (job.action === 'abholzen' && startWoodDelivery(store, m)) return;
  startReturn(store, m);
  dispatchMachine(store, m); // zugeordnete Felder warten? Dann direkt weiterfahren statt zum Hof
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Längster Schritt, den `Simulation.update` auf einmal rechnet (Sekunden Echtzeit). */
export const MAX_SCHRITT_S = 0.25;

export class Simulation {
  private emitAcc = 0;
  private dirty = false;
  /** Gefahrene Wege seit dem letzten Versand, je Maschine als Vierergruppen ms, x, y, workDone (für die flüssige Anzeige). */
  readonly wege = new Map<string, number[]>();
  /** Simulierte Echtzeit in Sekunden. */
  clock = 0;

  constructor(private store: GameStore) {}

  update(realDt: number): void {
    const st = this.store.state;
    const dt = Math.min(realDt, MAX_SCHRITT_S);
    const simDt = dt * st.speed;
    if (simDt <= 0) return;

    st.dayFrac += simDt / DAY_SECONDS;
    if (st.dayFrac >= 1) {
      while (st.dayFrac >= 1) {
        st.dayFrac -= 1;
        st.day++;
        for (const m of st.machines) rollUsage(m);
        runDailyTick(this.store, st.day);
      }
      this.store.emit('day');
      this.dirty = true; // Auslastungsanzeigen auffrischen
    }

    let active = false;
    for (const m of st.machines) {
      addUsage(m, simDt / DAY_SECONDS);
      if (m.status === 'bereit') continue;
      active = true;
      this.move(m, simDt);
    }
    if (active) this.dirty = true;
    this.emitAcc += dt;
    if (this.dirty && this.emitAcc >= 0.25) {
      this.emitAcc = 0;
      this.dirty = false;
      this.store.emit('money');
      this.store.emit('machines');
    }
    this.clock += dt;
  }

  private move(m: MachineState, simDt: number): void {
    const spec = MACHINES[m.type];
    const ws = workSpeed(m.type);
    let t = simDt;
    let guard = 0;
    /** Aktuelle Position mit ihrem Zeitpunkt innerhalb dieses Schritts merken. */
    const mark = (): void => {
      if (m.status === 'bereit') return;
      let weg = this.wege.get(m.id);
      if (!weg) this.wege.set(m.id, (weg = []));
      weg.push(Math.round((this.clock + (simDt - t) / this.store.state.speed) * 1000), round1(m.x), round1(m.y), round1(m.job?.workDone ?? 0));
    };
    while (t > 1e-9 && guard++ < 10000) {
      if (m.status === 'tankt') {
        const use = Math.min(t, m.tankLeft);
        m.tankLeft -= use;
        t -= use;
        this.dirty = true;
        if (m.tankLeft <= 1e-9) finishRefuel(this.store, m);
        continue;
      }
      if (m.path.length === 0) {
        if (m.status === 'zurTankstelle') {
          m.status = 'tankt';
          m.tankLeft = REFUEL_SECONDS;
          this.dirty = true;
          continue;
        }
        if (m.job?.action === 'transport' && m.status === 'anfahrt') {
          arriveAtAbnehmer(this.store, m);
          this.dirty = true;
          continue;
        }
        if (m.status === 'rueckfahrt') {
          const [px, py] = parkPosition(heimat(this.store, m), m.parkSlot);
          if (Math.hypot(m.x - px, m.y - py) > 1) {
            startReturn(this.store, m); // unterwegs oder beim Tanken einem anderen Standort zugeordnet
            continue;
          }
          m.status = 'bereit';
          m.job = null;
          unloadCargo(this.store, m);
          this.store.emit('machines');
          dispatchMachine(this.store, m); // gibt es schon wieder Ware zu fahren oder Arbeit auf zugeordneten Feldern?
          mark();
          return;
        }
        if (!m.job) { m.status = 'bereit'; return; }
        finishJob(this.store, m);
        this.dirty = true;
        continue;
      }
      const tx = m.path[0]!, ty = m.path[1]!, w = m.path[2]!;
      if (m.status === 'anfahrt' && w === 1) {
        m.status = 'arbeit';
        this.dirty = true;
      }
      const dx = tx - m.x, dy = ty - m.y;
      const len = Math.hypot(dx, dy);
      const v = w === 1 ? ws : spec.roadSpeed;
      if (len > 1e-6) m.heading = Math.atan2(dy, dx);
      const need = len / v;
      // Verbrauch in l/m; auf dem Weg zur Tankstelle läuft die Notreserve
      const rate = m.status === 'zurTankstelle' ? 0 : (spec.fuelPerKm / 1000) * (w === 1 ? FUEL_WORK_FACTOR : 1);
      const reach = need <= t ? len : v * t;
      const range = rate > 0 ? m.fuel / rate : Infinity;
      if (range < reach - 1e-9) {
        // Tank wird leer, bevor das Etappenziel erreicht ist
        const d = Math.max(0, range);
        if (len > 1e-6) {
          m.x += (dx / len) * d;
          m.y += (dy / len) * d;
        }
        if (w === 1 && m.job) m.job.workDone += d;
        m.fuel = 0;
        t -= d / v;
        mark();
        beginTankStop(this.store, m);
        this.dirty = true;
        continue;
      }
      m.fuel -= reach * rate;
      if (need <= t) {
        m.x = tx;
        m.y = ty;
        t -= need;
        if (w === 1 && m.job) m.job.workDone += len;
        m.path.splice(0, 3);
        mark();
      } else {
        m.x += (dx / len) * reach;
        m.y += (dy / len) * reach;
        if (w === 1 && m.job) m.job.workDone += reach;
        t = 0;
      }
    }
    mark();
  }
}
