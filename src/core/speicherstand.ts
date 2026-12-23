/** Umstellung alter Spielstände: gebraucht vom Server (Mehrspieler) und vom Browser (Einzelspieler). */
import { BETRIEB_PRICE, MACHINES, produkteVon, type MachineTypeId } from '../config/balance';
import { formatEuro } from './format';
import { hofOf } from './hof';
import { recordLedger } from './ledger';
import type { MapData } from './mapTypes';
import { createMachine, heimat, parkPosition } from './sim';
import { emptyStock } from './stock';
import type { GameStore } from './store';
import type { GameState } from './types';

/** Speicherstände, die sich laden lassen; ältere werden verworfen. */
export const SAVE_VERSIONS = [7, 8, 9, 10, 11] as const;
export type SaveVersion = (typeof SAVE_VERSIONS)[number];
export const SAVE_VERSION = 11 as const satisfies SaveVersion;

/** Bringt einen Spielstand der Version `version` auf die aktuelle. */
export function aktualisieren(map: MapData, state: GameState, version: SaveVersion): void {
  if (version === 7) grasZuHeu(map, state);
  if (version < 9) eineFahrzeugklasse(state);
  if (version < 10) obstUndSaft(state);
  if (version < 11) viehzuchtUndFesteWagen(map, state);
  state.tankstellen ??= []; // Spielstände von vor den Tankstellen
  state.tankwahl ??= null;
  // Früher ließen sich Maschinen verkaufen: Der Erlös mindert jetzt die Ausgaben für Maschinen
  for (const jahr of Object.values(state.ledger) as Record<string, number>[]) {
    if (jahr.verkauf === undefined) continue;
    jahr.maschinen = (jahr.maschinen ?? 0) + jahr.verkauf;
    delete jahr.verkauf;
  }
}

/** Die Karte kann sich geändert haben: Wer zu Hause steht, steht am Standort der aktuellen Karte. */
export function anKartePassen(store: GameStore): void {
  for (const m of store.state.machines) if (m.status === 'bereit') [m.x, m.y] = parkPosition(heimat(store, m), m.parkSlot);
}

/**
 * Speicherstand 7 → 8: Aus Gras wird Heu, das an Pferdehöfe statt an Biogasanlagen geht. Die laufende Runde bleibt erhalten;
 * Traktoren, die gerade Gras liefern, stehen danach wieder am Hof, die Ladung liegt im Lager.
 */
function grasZuHeu(map: MapData, state: GameState): void {
  type Alt = { gras?: number; heu?: number };
  const umbenennen = (o: object): void => {
    const alt = o as Alt;
    if (alt.gras !== undefined) alt.heu = alt.gras;
    delete alt.gras;
  };
  for (const stock of [state.storage, ...state.machines.map((m) => m.cargo)]) {
    stock.heu = 0;
    umbenennen(stock);
  }
  Object.values(state.ledger).forEach(umbenennen);
  delete (state.verteilung as Record<string, unknown>).gras;
  delete (state.guthaben as Record<string, unknown>).gras;
  for (const fs of Object.values(state.fields)) fs.heu = 0;
  const hof = hofOf(map, state.hofId);
  for (const m of state.machines) {
    if ((m.job?.good as string | undefined) !== 'gras') continue;
    state.storage.heu += m.cargo.heu;
    m.cargo = emptyStock();
    m.job = null;
    m.path = [];
    m.tankStop = null;
    m.status = 'bereit';
    [m.x, m.y] = parkPosition(hof, m.parkSlot);
  }
}

/** Fahrzeuge bis Speicherstand 8 mit ihrem damaligen Preis. */
const ALTE_FAHRZEUGE: Record<string, { type: MachineTypeId; price: number }> = {
  traktor_saat_klein: { type: 'traktor_saat', price: 45000 },
  traktor_saat_gross: { type: 'traktor_saat', price: 140000 },
  maehdrescher_klein: { type: 'maehdrescher', price: 120000 },
  maehdrescher_gross: { type: 'maehdrescher', price: 320000 },
  traktor_maehwerk_klein: { type: 'traktor_maehwerk', price: 22000 },
  traktor_maehwerk: { type: 'traktor_maehwerk', price: 38000 },
  harvester_klein: { type: 'harvester', price: 110000 },
  harvester: { type: 'harvester', price: 210000 },
  traktor_anhaenger: { type: 'lieferwagen', price: 55000 },
  laster: { type: 'lieferwagen', price: 90000 },
};

/** Speicherstand 8 → 9: nur noch eine Größe je Fahrzeug (die Preisdifferenz gibt es zurück), Lieferwagen statt Anhänger und Laster, Kartoffeln. */
function eineFahrzeugklasse(state: GameState): void {
  for (const stock of [state.storage, ...state.machines.map((m) => m.cargo)]) stock.kartoffel = 0;
  state.seeds.kartoffel = 0;
  let refund = 0;
  for (const m of state.machines) {
    const alt = ALTE_FAHRZEUGE[m.type]!;
    m.type = alt.type;
    refund += alt.price - MACHINES[alt.type].price;
    m.fuel = Math.min(m.fuel, MACHINES[alt.type].tank);
  }
  if (refund <= 0) return;
  state.money += refund;
  recordLedger(state, 'maschinen', refund);
  state.mail.unshift({
    id: state.nextMailId++, day: state.day, read: false,
    text: `Es gibt nur noch eine Größe je Fahrzeug, und Lieferwagen ersetzen die Laster. Für deine großen Maschinen und Laster bekommst du die Preisdifferenz zurück: +${formatEuro(refund)}.`,
  });
}

/** Speicherstand 9 → 10: Obst und Fruchtsaft als Waren; der Obstverkauf ab Hof hat jetzt eine eigene Zeile in der Statistik. */
function obstUndSaft(state: GameState): void {
  for (const stock of [state.storage, ...state.machines.map((m) => m.cargo)]) Object.assign(stock, { obst: 0, saft: 0 });
  for (const jahr of Object.values(state.ledger) as Record<string, number>[]) {
    if (jahr.obst === undefined) continue;
    jahr.abhof = jahr.obst;
    delete jahr.obst;
  }
  state.gemeindeZuletzt = {}; // war je Art des Abnehmers, jetzt je Ware
}

/** Kaufpreis des Getränkemarkts bis Speicherstand 10, als er noch selbst Saft presste. */
const GETRAENKEMARKT_ALT = 150000;

/**
 * Speicherstand 10 → 11: Aus Obst wird Saft, Raps ist Lagerware, Mais braucht den Häcksler,
 * und jeder Lieferwagen gehört fest zum Hof oder zu einem Betrieb.
 */
function viehzuchtUndFesteWagen(map: MapData, state: GameState): void {
  const obstZuSaft = (stock: object): void => {
    const alt = stock as Record<string, number>;
    if (alt.obst === undefined) return;
    alt.saft = (alt.saft ?? 0) + alt.obst * 0.75;
    delete alt.obst;
  };
  for (const stock of [state.storage, ...state.machines.map((m) => m.cargo)]) {
    obstZuSaft(stock);
    stock.raps = stock.milch = stock.fleisch = 0;
  }
  for (const bs of Object.values(state.betriebe)) obstZuSaft(bs.stock);
  for (const m of state.machines) {
    if ((m.job?.good as string | undefined) !== 'obst') continue;
    m.job!.good = 'saft';
    m.job!.reserved *= 0.75;
  }
  for (const jahr of Object.values(state.ledger) as Record<string, number>[]) {
    if (jahr.obst === undefined) continue;
    jahr.saft = (jahr.saft ?? 0) + jahr.obst;
    delete jahr.obst;
  }
  const verteilung = state.verteilung as Record<string, Record<string, number> | undefined>;
  if (verteilung.obst) verteilung.saft ??= verteilung.obst;
  delete verteilung.obst;
  delete (state.guthaben as Record<string, unknown>).obst;
  delete (state.gemeindeZuletzt as Record<string, unknown>).obst;

  const eigene = map.abnehmer.filter((b) => b.id in state.betriebe);
  const refund = eigene.filter((b) => b.kind === 'getraenkemarkt').length * (GETRAENKEMARKT_ALT - BETRIEB_PRICE.getraenkemarkt);
  if (refund) {
    state.money += refund;
    recordLedger(state, 'betriebe', refund);
  }

  for (const m of state.machines) m.betrieb = null;
  // Zuerst die Betriebe, zu denen gerade ein Wagen unterwegs ist oder Ware zurückbringt: Er bleibt ihr Wagen.
  const unterwegs = (id: string): number => Number(state.machines.some((m) => m.cargoFrom === id));
  for (const b of eigene.filter((e) => produkteVon(e.kind).length).sort((x, y) => unterwegs(y.id) - unterwegs(x.id))) {
    const frei = state.machines.filter((m) => m.type === 'lieferwagen' && m.betrieb === null);
    // Ein Wagen bleibt am Hof; reicht es nicht, gibt es einen dazu.
    const wagen = frei.length > 1 ? frei.find((m) => m.cargoFrom === b.id) ?? frei.at(-1)! : null;
    if (wagen) Object.assign(wagen, { betrieb: b.id, parkSlot: 0 });
    else state.machines.push(createMachine('lieferwagen', `m${state.nextMachineId++}`, 0, b, b.id));
  }

  for (const fs of Object.values(state.fields)) if (fs.anbau === 'mais') fs.anbau = null;
  state.mail.unshift({
    id: state.nextMailId++, day: state.day, read: false,
    text: 'Neue Regeln: Mais erntet nur noch ein Maishäcksler. Kaufe ihn im Maschinenhandel und wähle danach auf deinen Äckern wieder Mais. '
      + 'Raps wird nicht mehr beim Ernten verkauft, er kommt ins Lager und geht an Viehzuchtbetriebe. Obsthöfe liefern jetzt Fruchtsaft. '
      + 'Jeder Lieferwagen gehört fest zum Hof oder zu einem Betrieb; ändern kannst du das in seinem Auswahlfeld.'
      + (refund ? ` Der Getränkemarkt presst nicht mehr selbst und ist jetzt günstiger: Du bekommst ${formatEuro(refund)} zurück.` : ''),
  });
}
