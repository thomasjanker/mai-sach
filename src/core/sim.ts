import { CROPS, DAY_SECONDS, FUEL_PRICE_PER_L, FUEL_WORK_FACTOR, MACHINES, REFUEL_SECONDS, workSpeed, type CropId } from '../config/balance';
import { dispatchMachine } from './auto';
import { runDailyTick } from './daily';
import { checkAction, revenueFor, yieldFactor } from './fields';
import { formatEuro } from './format';
import { getLanes } from './lanes';
import type { GameStore } from './store';
import type { MachineState, Result } from './types';

/** Parkposition für Slot k am Hof. */
export function parkPosition(hof: { x: number; y: number }, slot: number): [number, number] {
  return [hof.x + (slot % 4) * 30 - 45, hof.y + Math.floor(slot / 4) * 30];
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
  const [px, py] = parkPosition(store.map.hof, m.parkSlot);
  m.path = roadTriples(store, m.x, m.y, store.map.hof.node);
  m.path.push(px, py, 0);
  m.status = 'rueckfahrt';
}

export function startJob(store: GameStore, machineId: string, fieldId: string, crop: CropId | null): Result {
  const st = store.state;
  const m = st.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
  if (m.status !== 'bereit' && m.status !== 'rueckfahrt') return { ok: false, reason: 'Maschine ist beschäftigt – erst abbrechen' };
  const def = store.fieldById.get(fieldId);
  if (!def) return { ok: false, reason: 'Unbekanntes Feld' };
  const fs = st.fields[fieldId];
  const action = MACHINES[m.type].action;
  const chk = checkAction(def, fs, m.type, action, crop, st);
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
  let seedReserved = 0;
  if (action === 'saeen' && crop) {
    seedReserved = def.areaHa;
    st.seeds[crop] -= seedReserved;
  }
  fs!.lockedBy = m.id;
  m.job = { action, fieldId, crop: action === 'saeen' ? crop : null, seedReserved, workTotal: lanes.total, workDone: 0 };
  m.path = path;
  m.status = 'anfahrt';
  return { ok: true };
}

export function abortJob(store: GameStore, machineId: string): Result {
  const st = store.state;
  const m = st.machines.find((x) => x.id === machineId);
  if (!m) return { ok: false, reason: 'Maschine nicht gefunden' };
  if ((m.status === 'bereit' || m.status === 'rueckfahrt') || !m.job) return { ok: false, reason: 'Maschine hat keinen Auftrag' };
  const job = m.job;
  if (job.action === 'saeen' && job.crop) {
    const frac = Math.min(1, job.workTotal > 0 ? job.workDone / job.workTotal : 0);
    st.seeds[job.crop] += job.seedReserved * (1 - frac);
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
  let text: string;
  switch (job.action) {
    case 'saeen':
      fs.crop = job.crop;
      fs.sownAt = st.day;
      fs.reminded = false;
      text = `${name} hat ${def.name} gesät (${CROPS[job.crop!].name}).`;
      break;
    case 'ernten': {
      const factor = yieldFactor(fs, st.day);
      revenue = revenueFor(def, fs, 'ernten', st.day);
      const crop = fs.crop ? CROPS[fs.crop].name : '';
      fs.crop = null;
      text = `${name} hat ${def.name} (${crop}) geerntet: +${formatEuro(revenue)}`;
      if (factor < 1) text += ` (Ertrag ${Math.round(factor * 100)} %)`;
      break;
    }
    case 'maehen':
      revenue = revenueFor(def, fs, 'maehen', st.day);
      fs.lastCut = st.day;
      text = `${name} hat ${def.name} gemäht: +${formatEuro(revenue)}`;
      break;
    case 'abholzen':
      revenue = revenueFor(def, fs, 'abholzen', st.day);
      fs.clearedAt = st.day;
      text = `${name} hat ${def.name} abgeholzt: +${formatEuro(revenue)}`;
      break;
  }
  st.money += revenue;
  st.totalRevenue += revenue;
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
        runDailyTick(this.store, st.day);
      }
      this.store.emit('day');
    }

    let active = false;
    for (const m of st.machines) {
      if (m.status === 'bereit') continue;
      active = true;
      st.money -= (MACHINES[m.type].costPerDay * simDt) / DAY_SECONDS;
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
        if (m.status === 'rueckfahrt') {
          m.status = 'bereit';
          m.job = null;
          this.store.emit('machines');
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
