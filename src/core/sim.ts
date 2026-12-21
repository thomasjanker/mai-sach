import {
  CROPS, DAY_SECONDS, FERT_MAX_PER_DELIVERY, FERT_PER_HA, FERT_PER_T_MAIS, FUEL_PRICE_PER_L, FUEL_WORK_FACTOR, GOODS, GOOD_IDS, MACHINES, BRAUEREI,
  REFUEL_SECONDS, isGood, workSpeed, type ActionId, type CropId, type GoodId, type MachineTypeId,
} from '../config/balance';
import { dispatchMachine } from './auto';
import { runDailyTick } from './daily';
import { powerNeed, usePower } from './energy';
import { checkAction, fertilizerFactor, harvestTonnes, revenueFor, yieldFactor } from './fields';
import { formatEuro } from './format';
import { getLanes } from './lanes';
import type { LedgerKey } from './ledger';
import { emptyStock, cargoGood, stockTotal } from './stock';
import { addUsage, emptyUsage, rollUsage } from './usage';
import type { Abnehmer } from './mapTypes';
import type { GameStore } from './store';
import type { MachineState, Result } from './types';

/** Parkposition für Slot k am Hof. */
export function parkPosition(hof: { x: number; y: number }, slot: number): [number, number] {
  return [hof.x + (slot % 4) * 30 - 45, hof.y + Math.floor(slot / 4) * 30];
}

/** Neue Maschine, vollgetankt und leer, auf ihrem Parkplatz am Hof. */
export function createMachine(type: MachineTypeId, id: string, slot: number, hof: { x: number; y: number }, abnehmer: Abnehmer[]): MachineState {
  const [x, y] = parkPosition(hof, slot);
  return {
    id, type, x, y, heading: 0, status: 'bereit', job: null, path: [], parkSlot: slot, usage: emptyUsage(),
    cargo: emptyStock(), deliverTo: abnehmer.map((b) => b.id), lastDelivery: {}, fuel: MACHINES[type].tank, tankStop: null, tankLeft: 0,
  };
}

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

/** Nächste erreichbare Tankstelle (kürzester Weg über die Straßen) von (x, y) aus. */
function nearestStation(store: GameStore, x: number, y: number): { index: number; road: number[] } | null {
  const g = store.graph;
  const a = g.nearestNode(x, y);
  if (a < 0) return null;
  let best: { index: number; road: number[]; len: number } | null = null;
  store.map.stations.forEach((s, index) => {
    const road = g.findPath(a, s.node);
    if (!road) return;
    const len = pathLength(road) + Math.hypot(road[0]! - x, road[1]! - y);
    if (!best || len < best.len) best = { index, road, len };
  });
  return best;
}

/** Tank ist leer: Fahrt/Arbeit merken und zur nächsten Tankstelle fahren (die Notreserve verbraucht nichts). */
function beginTankStop(store: GameStore, m: MachineState): void {
  const found = nearestStation(store, m.x, m.y);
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

/** Volltanken und bezahlen. */
function refill(store: GameStore, m: MachineState, stationName: string): void {
  const spec = MACHINES[m.type];
  const liters = Math.max(0, spec.tank - m.fuel);
  const cost = liters * FUEL_PRICE_PER_L;
  store.state.money -= cost;
  store.record('kraftstoff', -cost);
  m.fuel = spec.tank;
  m.tankLeft = 0;
  store.addMail(`${spec.name} hat bei ${stationName} getankt: ${Math.round(liters)} l, −${formatEuro(cost)}`);
  store.emit('money');
}

function finishRefuel(store: GameStore, m: MachineState): void {
  const stop = m.tankStop!;
  refill(store, m, store.map.stations[stop.station]!.name);
  m.tankStop = null;
  // zurück an die Stelle, an der der Tank leer wurde, und von dort wie geplant weiter
  m.path = [...roadTriples(store, m.x, m.y, store.graph.nearestNode(stop.x, stop.y)), stop.x, stop.y, 0, ...stop.path];
  m.status = stop.status;
}

function startReturn(store: GameStore, m: MachineState): void {
  const [px, py] = parkPosition(store.hof, m.parkSlot);
  m.path = roadTriples(store, m.x, m.y, store.hof.node);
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
  } else if (act === 'duengen') {
    reserved = def.areaHa * FERT_PER_HA;
    st.storage.duenger -= reserved;
    store.emit('storage');
  }
  fs!.lockedBy = m.id;
  m.job = { action: act, fieldId, crop: act === 'saeen' ? crop : null, reserved, workTotal: lanes.total, workDone: 0 };
  m.path = path;
  m.status = 'anfahrt';
  return { ok: true };
}

/** Welche Ware der Transporter als Nächstes holt: die mit dem größten Vorrat (mindestens minT), für die er einen Abnehmer hat. */
export function chooseGood(store: GameStore, m: MachineState, minT: number): GoodId | null {
  let best: GoodId | null = null;
  for (const g of MACHINES[m.type].hauls ?? []) {
    const have = store.state.storage[g];
    if (have < minT || !store.nextDeliveryTarget(m, g)) continue;
    if (!best || have > store.state.storage[best]) best = g;
  }
  return best;
}

/**
 * Ware aus dem Lager am Hof zum nächsten Abnehmer fahren; von der Biogasanlage bringt die Maschine Dünger mit zurück.
 * Das Bier lagert in der eigenen Brauerei: Der Kühllaster fährt erst dorthin und lädt, dann weiter zur Gaststätte.
 */
export function startTransport(store: GameStore, machineId: string): Result {
  const st = store.state;
  const m = st.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
  const spec = MACHINES[m.type];
  if (!spec.actions.includes('transport')) return { ok: false, reason: 'Diese Maschine kann nichts transportieren' };
  if (m.status !== 'bereit') return { ok: false, reason: 'Maschine ist unterwegs' };
  const good = chooseGood(store, m, 0.05);
  if (!good) return { ok: false, reason: 'Nichts im Lager, das ein ausgewählter Abnehmer abnimmt' };
  const target = store.nextDeliveryTarget(m, good)!;
  const brewery = good === 'bier' ? store.map.abnehmer.find((b) => b.kind === 'brauerei') : undefined;
  const first = brewery ?? target;
  const g = store.graph;
  const a = g.nearestNode(m.x, m.y);
  const road = a >= 0 ? g.findPath(a, first.node) : null;
  if (!road) return { ok: false, reason: `Kein Weg zu ${first.label} gefunden` };
  if (brewery && !g.findPath(brewery.node, target.node)) return { ok: false, reason: `Kein Weg von ${brewery.label} zu ${target.label} gefunden` };
  const load = Math.min(spec.loadT ?? 0, st.storage[good]);
  st.storage[good] -= load;
  m.cargo = brewery ? emptyStock() : { ...emptyStock(), [good]: load }; // beim Bier erst nach dem Abholen
  m.path = [];
  for (let i = 0; i < road.length; i += 2) m.path.push(road[i]!, road[i + 1]!, 0);
  m.path.push(first.x, first.y, 0);
  m.job = { action: 'transport', fieldId: '', crop: null, reserved: load, workTotal: 0, workDone: 0, target: target.id, ...(brewery ? { pickup: brewery.id } : {}) };
  m.status = 'anfahrt';
  store.emit('storage');
  store.emit('machines');
  return { ok: true };
}

/** Anlieferung: die Ware wird bezahlt, von der Biogasanlage gibt es als Rückfracht Dünger (je Anlieferung begrenzt). */
function arriveAtAbnehmer(store: GameStore, m: MachineState): void {
  const st = store.state;
  const job = m.job!;
  const target = store.abnehmerById(job.target ?? '');
  if (job.pickup) {
    // in der Brauerei angekommen: Bier laden und weiter zur Gaststätte
    m.cargo = { ...emptyStock(), bier: job.reserved };
    delete job.pickup;
    m.path = roadTriples(store, m.x, m.y, target!.node);
    m.path.push(target!.x, target!.y, 0);
    store.emit('machines');
    return;
  }
  const good = cargoGood(m.cargo)!;
  const t = m.cargo[good];
  const own = target?.kind === 'brauerei' && st.brauerei.owned; // eigene Brauerei: aus Gerste wird Bier
  const revenue = own ? 0 : t * GOODS[good].pricePerT;
  const bier = own ? t * BRAUEREI.bierPerTGerste : 0;
  if (target) m.lastDelivery[target.kind] = target.id;
  const fert = good === 'mais' ? Math.min(t * FERT_PER_T_MAIS, FERT_MAX_PER_DELIVERY) : 0;
  if (revenue > 0) {
    st.money += revenue;
    st.totalRevenue += revenue;
    store.record(good, revenue);
  }
  if (bier > 0) {
    st.storage.bier += bier;
    store.emit('storage');
  }
  m.cargo = { ...emptyStock(), duenger: fert };
  // Bäckerei und Brauerei brauchen Strom für Brot und Bier
  const kwh = target ? powerNeed(target, t) : 0;
  const power = kwh > 0 ? usePower(store, target!.id, kwh) : null;
  const tText = `${t.toFixed(1).replace('.', ',')} t ${GOODS[good].name}`;
  let text = own
    ? `${MACHINES[m.type].name} hat ${tText} an die eigene ${target!.label} geliefert: ${bier.toFixed(1).replace('.', ',')} t Bier warten dort auf den Kühllaster.`
    : `${MACHINES[m.type].name} hat ${tText} bei ${target?.label ?? 'Abnehmer'} abgeliefert: +${formatEuro(revenue)}.`;
  if (power) {
    const n = (v: number) => Math.round(v).toLocaleString('de-DE');
    text += power.fromGrid > 0
      ? ` Strom: ${n(power.kwh)} kWh, davon ${n(power.fromGrid)} kWh aus dem Netz zugekauft: −${formatEuro(power.cost)}.`
      : ` Strom: ${n(power.kwh)} kWh aus deinen Kraftwerken.`;
  }
  if (fert > 0) text += ` Rückfracht: ${fert.toFixed(1).replace('.', ',')} t Dünger${t * FERT_PER_T_MAIS > FERT_MAX_PER_DELIVERY ? ' (je Anlieferung begrenzt)' : ''}.`;
  store.addMail(text);
  m.job = null;
  startReturn(store, m);
  store.emit('money');
}

/** Am Hof angekommen: Ladung ins Lager (Dünger, bei Abbruch auch die nicht gelieferte Ware). */
function unloadCargo(store: GameStore, m: MachineState): void {
  if (stockTotal(m.cargo) <= 0) return;
  const storage = store.state.storage;
  for (const k of [...GOOD_IDS, 'duenger'] as const) storage[k] += m.cargo[k];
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
    st.storage.bier += job.reserved; // noch nicht abgeholt: das Bier bleibt in der Brauerei
    store.emit('storage');
  }
  if (job.action === 'duengen') {
    const frac = Math.min(1, job.workTotal > 0 ? job.workDone / job.workTotal : 0);
    st.storage.duenger += job.reserved * (1 - frac);
    store.emit('storage');
  }
  const fs = st.fields[job.fieldId];
  if (fs) fs.lockedBy = null;
  m.job = null;
  if (m.status === 'tankt') refill(store, m, store.map.stations[m.tankStop!.station]!.name);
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
  let revenue = 0;
  let incomeKey: LedgerKey | null = null;
  let text: string;
  switch (job.action) {
    case 'saeen':
      fs.crop = job.crop;
      fs.sownAt = st.day;
      fs.reminded = false;
      fs.fertilized = false;
      text = `${name} hat ${def.name} gesät (${CROPS[job.crop!].name}).`;
      break;
    case 'ernten': {
      const factor = yieldFactor(fs, st.day);
      const bonus = fertilizerFactor(fs);
      const tonnes = harvestTonnes(def, fs, st.day);
      const good = fs.crop && isGood(fs.crop) ? fs.crop : null;
      incomeKey = fs.crop;
      revenue = revenueFor(def, fs, 'ernten', st.day);
      const crop = fs.crop ? CROPS[fs.crop].name : '';
      fs.crop = null;
      fs.fertilized = false;
      if (good) {
        st.storage[good] += tonnes;
        store.emit('storage');
        text = `${name} hat ${def.name} (${crop}) geerntet: ${tonnes.toFixed(1).replace('.', ',')} t kommen ins Lager am Hof`;
      } else {
        text = `${name} hat ${def.name} (${crop}) geerntet: +${formatEuro(revenue)}`;
      }
      if (factor < 1) text += ` (Ertrag ${Math.round(factor * 100)} %)`;
      if (bonus > 1) text += ` (gedüngt: +${Math.round((bonus - 1) * 100)} %)`;
      break;
    }
    case 'duengen':
      fs.fertilized = true;
      text = `${name} hat ${def.name} gedüngt: mehr Ertrag zur Ernte.`;
      break;
    case 'transport':
      return; // Transporte enden beim Abnehmer, nicht auf einem Feld
    case 'maehen':
      revenue = revenueFor(def, fs, 'maehen', st.day);
      incomeKey = 'gras';
      fs.lastCut = st.day;
      text = `${name} hat ${def.name} gemäht: +${formatEuro(revenue)}`;
      break;
    case 'abholzen':
      revenue = revenueFor(def, fs, 'abholzen', st.day);
      incomeKey = 'holz';
      fs.clearedAt = st.day;
      text = `${name} hat ${def.name} abgeholzt: +${formatEuro(revenue)}`;
      break;
  }
  st.money += revenue;
  st.totalRevenue += revenue;
  if (revenue > 0 && incomeKey) store.record(incomeKey, revenue);
  fs.lockedBy = null;
  store.addMail(text, { fieldId: job.fieldId });
  store.emit('money');
  store.emit('fields', { ids: [job.fieldId], ownership: false });
  startReturn(store, m);
  dispatchMachine(store, m); // zugeordnete Felder warten? Dann direkt weiterfahren statt zum Hof
}

export class Simulation {
  private emitAcc = 0;
  private dirty = false;

  constructor(private store: GameStore) {}

  update(realDt: number): void {
    const st = this.store.state;
    const dt = Math.min(realDt, 0.25);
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
  }

  private move(m: MachineState, simDt: number): void {
    const spec = MACHINES[m.type];
    const ws = workSpeed(m.type);
    let t = simDt;
    let guard = 0;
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
          m.status = 'bereit';
          m.job = null;
          unloadCargo(this.store, m);
          this.store.emit('machines');
          dispatchMachine(this.store, m); // gibt es schon wieder Mais zu fahren oder Arbeit auf zugeordneten Feldern?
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
      } else {
        m.x += (dx / len) * reach;
        m.y += (dy / len) * reach;
        if (w === 1 && m.job) m.job.workDone += reach;
        t = 0;
      }
    }
  }
}
