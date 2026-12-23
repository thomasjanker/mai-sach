import { CHAT, FUEL_PRICE_PER_L, GOODS, MACHINES, MP, START_DAY, START_MONEY, TANKSTELLE, type MachineTypeId } from '../src/config/balance';
import { betriebAccepts, processDelivery } from '../src/core/betriebe';
import { formatEuro } from '../src/core/format';
import { hofOf } from '../src/core/hof';
import { recordLedger } from '../src/core/ledger';
import type { MapData } from '../src/core/mapTypes';
import { createNewGame } from '../src/core/newGame';
import { scoreOf } from '../src/core/score';
import { Simulation, parkPosition } from '../src/core/sim';
import { emptyStock } from '../src/core/stock';
import { GameStore } from '../src/core/store';
import type { GameState, Result } from '../src/core/types';
import type { Rival, WorldLink } from '../src/core/world';
import { ACTION_OPS, type ActionOp, type ChatLine, type LobbyMsg, type LobbyPlayer, type RankingRow } from '../src/net/protocol';
import { aktionsPruefer } from './aktionen';

/** Warteraum, bis alle „Start“ gedrückt haben; danach läuft die Runde. */
export type Phase = LobbyMsg['phase'];
export interface SavedPlayer { id: string; token: string; name: string; einladung?: string | null; lastSeen: number; ready: boolean; state: GameState }
/** Speicherstände, die sich laden lassen; ältere werden verworfen. */
export const SAVE_VERSIONS = [7, 8, 9, 10] as const;
export interface SavedWorld { version: (typeof SAVE_VERSIONS)[number]; phase: Phase; day: number; dayFrac: number; speed: number; nextPlayerId: number; players: SavedPlayer[]; chat?: ChatLine[] }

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
  for (const jahr of Object.values(state.ledger)) {
    if (jahr.obst === undefined) continue;
    jahr.abhof = jahr.obst;
    delete jahr.obst;
  }
  state.gemeindeZuletzt = {}; // war je Art des Abnehmers, jetzt je Ware
}

export interface Player {
  id: string;
  token: string;
  name: string;
  /** Einladung, zu der dieser Spieler gehört; geht nie an Mitspieler. */
  einladung: string | null;
  state: GameState;
  store: GameStore;
  sim: Simulation;
  connected: boolean;
  ready: boolean;
  /** Seit wann „Start“ gedrückt oder nicht gedrückt ist (Uhrzeit in ms). */
  readySince: number;
  lastSeen: number;
  lastSeq: number;
}

/** speed: Startwert; hat Vorrang vor dem gespeicherten. */
export interface WorldOptions { speed?: number; startMoney?: number; now: number; maxPlayers?: number }

export type JoinResult = { ok: true; player: Player } | { ok: false; reason: string };

/** Eingabe als eine Zeile Text ohne Steuerzeichen (auch keine, die die Schreibrichtung umkehren), höchstens `max` Zeichen. */
const oneLine = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v.replace(/[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim().slice(0, max) : '');

/** Nur Zeichen, die man sieht und unterscheiden kann: Sonst gäbe sich jemand mit unsichtbaren oder kyrillischen Zeichen als Mitspieler aus. */
const NAME = /^[\p{Script=Latin}\d .,'!?&+_\-\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]+$/u;
/** Einheitliche Schreibweise; Emojis kommen vom Handy mit unsichtbaren Verbindungszeichen. */
const cleanName = (v: unknown): string =>
  (typeof v === 'string' ? oneLine(v.normalize('NFKC').replace(/[\ufe0f\u200d]/g, ''), 21) : ''); // eins mehr als erlaubt, damit zu lange Namen auffallen

const lobbyPlayer = (p: Player): LobbyPlayer => ({ name: p.name, hofId: p.state.hofId, ready: p.ready, online: p.connected });

export class World {
  phase: Phase = 'warten';
  day = START_DAY;
  dayFrac = 0;
  nextPlayerId = 1;
  speed: number;
  private readonly startSpeed: number;
  readonly maxPlayers: number;
  private readonly startMoney: number;
  private players: Player[] = [];
  private readonly pruefeArgs: ReturnType<typeof aktionsPruefer>;
  /** Chat der laufenden Runde (Warteraum und Spiel), älteste zuerst. */
  chat: ChatLine[] = [];

  constructor(readonly map: MapData, opts: Pick<WorldOptions, 'speed' | 'startMoney' | 'maxPlayers'>) {
    this.startSpeed = opts.speed ?? MP.speed;
    this.speed = this.startSpeed;
    this.maxPlayers = opts.maxPlayers ?? MP.maxPlayers;
    this.startMoney = opts.startMoney ?? START_MONEY;
    this.pruefeArgs = aktionsPruefer(map);
  }

  /** Welt aus dem Speicherstand; die Ausfallzeit des Servers zählt nicht als Abwesenheit. */
  static load(map: MapData, data: SavedWorld | null, opts: WorldOptions): World {
    const w = new World(map, opts);
    if (!data || !SAVE_VERSIONS.includes(data.version)) return w; // noch ältere Speicherstände werden verworfen
    w.phase = data.phase;
    w.day = data.day;
    w.dayFrac = data.dayFrac;
    w.nextPlayerId = data.nextPlayerId;
    w.speed = opts.speed ?? data.speed;
    w.chat = data.chat ?? [];
    for (const sp of data.players) {
      if (data.version === 7) grasZuHeu(map, sp.state);
      if (data.version < 9) eineFahrzeugklasse(sp.state);
      if (data.version < 10) obstUndSaft(sp.state);
      sp.state.tankstellen ??= []; // Spielstände von vor den Tankstellen
      sp.state.tankwahl ??= null;
      // Früher ließen sich Maschinen verkaufen: Der Erlös mindert jetzt die Ausgaben für Maschinen
      for (const jahr of Object.values(sp.state.ledger) as Record<string, number>[]) {
        if (jahr.verkauf === undefined) continue;
        jahr.maschinen = (jahr.maschinen ?? 0) + jahr.verkauf;
        delete jahr.verkauf;
      }
      sp.state.speed = w.speed;
      // Die Karte kann sich geändert haben: Wer am Hof steht, steht am Hof der aktuellen Karte.
      const hof = hofOf(map, sp.state.hofId);
      for (const m of sp.state.machines) if (m.status === 'bereit') [m.x, m.y] = parkPosition(hof, m.parkSlot);
      w.players.push({ ...w.makePlayer(sp.id, sp.token, sp.name, sp.state, false, opts.now, sp.einladung ?? null), ready: sp.ready });
    }
    return w;
  }

  private makePlayer(id: string, token: string, name: string, state: GameState, connected: boolean, now: number, einladung: string | null): Player {
    const store = new GameStore(state, this.map, this.linkFor(id));
    return { id, token, name, einladung, state, store, sim: new Simulation(store), connected, ready: false, readySince: now, lastSeen: now, lastSeq: 0 };
  }

  serialize(): SavedWorld {
    return {
      version: 10,
      phase: this.phase,
      day: this.day,
      dayFrac: this.dayFrac,
      speed: this.speed,
      nextPlayerId: this.nextPlayerId,
      players: this.players.map((p) => ({ id: p.id, token: p.token, name: p.name, einladung: p.einladung, lastSeen: p.lastSeen, ready: p.ready, state: p.state })),
      chat: this.chat,
    };
  }

  playerList(): readonly Player[] { return this.players; }
  byId(id: string): Player | undefined { return this.players.find((p) => p.id === id); }
  byToken(token: string): Player | undefined { return this.players.find((p) => p.token === token); }

  /** Der Spieler zu dieser Einladung. Wer schon vor den Einladungen mitspielte, wird an seiner Anmeldemarke erkannt und übernommen. */
  mitEinladung(einladung: string, token: string | null): Player | undefined {
    const eigener = this.players.find((p) => p.einladung === einladung);
    if (eigener) return eigener;
    const alt = token ? this.byToken(token) : undefined;
    if (!alt || alt.einladung !== null) return undefined;
    alt.einladung = einladung;
    return alt;
  }

  lobby(token: string | null): LobbyMsg {
    const me = token ? this.byToken(token) : undefined;
    return {
      t: 'lobby',
      phase: this.phase,
      players: this.players.map(lobbyPlayer),
      speed: this.speed,
      full: this.players.length >= this.maxPlayers,
      resume: me ? lobbyPlayer(me) : null,
      expired: token !== null && !me,
    };
  }

  /** Chat-Nachricht eines Spielers aufnehmen: nur Text, eine Zeile; null, wenn nichts übrig bleibt. */
  say(id: string, text: unknown, now: number): ChatLine | null {
    const p = this.byId(id);
    return p ? this.addChat(id, p.name, text, now) : null;
  }

  /** Nachricht von jemandem, der (noch) nicht mitspielt: ohne Namen, als Gast gekennzeichnet. */
  sayGuest(id: string, text: unknown, now: number): ChatLine | null {
    return this.addChat(id, '', text, now, true);
  }

  private addChat(from: string, name: string, text: unknown, now: number, gast?: true): ChatLine | null {
    const clean = oneLine(text, CHAT.maxLength);
    if (!clean) return null;
    const line: ChatLine = { zeit: Math.max(now, (this.chat.at(-1)?.zeit ?? 0) + 1), from, name, text: clean, ...(gast ? { gast } : {}) };
    this.chat.push(line);
    if (this.chat.length > CHAT.keep) this.chat.shift();
    return line;
  }

  join(rawName: string, hofId: string, now: number, einladung: string | null = null): JoinResult {
    if (einladung && this.players.some((p) => p.einladung === einladung)) {
      return { ok: false, reason: 'Mit deiner Einladung spielt schon jemand mit. Lade die Seite neu, dann spielst du dort weiter.' };
    }
    if (this.phase === 'laeuft') return { ok: false, reason: 'Gerade läuft eine Runde. Neue Spieler können erst mitspielen, wenn sie beendet ist.' };
    const name = cleanName(rawName);
    if (name.length < 1 || name.length > 20) return { ok: false, reason: 'Bitte einen Namen mit 1 bis 20 Zeichen eingeben' };
    if (!NAME.test(name)) return { ok: false, reason: 'Im Namen gehen nur lateinische Buchstaben, Ziffern, Emojis und . , - _ ! ? & + \'' };
    if (this.players.length >= this.maxPlayers) return { ok: false, reason: `Das Spiel ist voll (${this.maxPlayers} Spieler)` };
    const lower = name.toLowerCase();
    if (this.players.some((p) => p.name.toLowerCase() === lower)) return { ok: false, reason: `Den Namen „${name}“ hat schon ein Mitspieler` };
    if (!this.map.hoefe.some((h) => h.id === hofId) || this.players.some((p) => p.state.hofId === hofId)) {
      return { ok: false, reason: 'Dieser Hof ist schon vergeben' };
    }
    const fields = new Set<string>();
    for (const p of this.players) {
      for (const [id, fs] of Object.entries(p.state.fields)) if (fs.owned) fields.add(id);
    }
    const state = createNewGame(this.map, hofId, this.day, { fields });
    state.dayFrac = this.dayFrac;
    state.speed = this.speed;
    state.money = this.startMoney;
    const player = this.makePlayer(`p${this.nextPlayerId++}`, crypto.randomUUID(), name, state, true, now, einladung);
    this.players.push(player);
    return { ok: true, player };
  }

  setConnected(id: string, connected: boolean, now: number): void {
    const p = this.byId(id);
    if (!p) return;
    p.connected = connected;
    p.lastSeen = now;
  }

  anyConnected(): boolean { return this.players.some((p) => p.connected); }

  /** Geschwindigkeit der nächsten Runde; wählt im Warteraum jeder, die letzte Wahl gilt. */
  setSpeed(id: string, speed: number): boolean {
    if (!this.byId(id) || this.phase !== 'warten' || !(MP.speeds as readonly number[]).includes(speed)) return false;
    this.speed = speed;
    for (const p of this.players) p.state.speed = speed;
    return true;
  }

  /** „Start“ drücken oder zurücknehmen; true, wenn damit die Runde beginnt. */
  setReady(id: string, ready: boolean, now: number = Date.now()): boolean {
    const p = this.byId(id);
    if (!p || this.phase !== 'warten') return false;
    if (p.ready !== ready) p.readySince = now;
    p.ready = ready;
    return this.startIfReady();
  }

  private startIfReady(): boolean {
    if (this.phase !== 'warten' || !this.players.length || !this.players.every((p) => p.ready)) return false;
    this.phase = 'laeuft';
    return true;
  }

  remove(id: string): void {
    this.players = this.players.filter((p) => p.id !== id);
    if (!this.players.length) this.reset();
    else this.startIfReady();
  }

  /** Leere Welt: neue Runde im Warteraum. Der Chat endet mit der Runde, nicht schon, wenn der Letzte den Warteraum verlässt. */
  private reset(): void {
    if (this.phase === 'laeuft') this.chat = [];
    this.players = [];
    this.phase = 'warten';
    this.day = START_DAY;
    this.dayFrac = 0;
    this.speed = this.startSpeed;
  }

  /** Die laufende Runde für alle beenden; liefert, wer es war, und die Schlusswertung. */
  endAll(id: string): { by: string; ranking: RankingRow[] } | null {
    const me = this.byId(id);
    if (!me || this.phase !== 'laeuft') return null;
    const ranking = this.players
      .map((p) => ({ name: p.name, hof: p.store.hof.place, vermoegen: scoreOf(p.store).vermoegen }))
      .sort((a, b) => b.vermoegen - a.vermoegen);
    this.reset();
    return { by: me.name, ranking };
  }

  /** Spieler, die seit mindestens `idleMinutes` getrennt sind, scheiden aus; liefert ihre Namen. */
  expire(now: number): string[] {
    const gone = this.players.filter((p) => !p.connected && now - p.lastSeen >= MP.idleMinutes * 60000);
    for (const p of gone) this.remove(p.id);
    return gone.map((p) => p.name);
  }

  /**
   * Warteraum: Wer nicht „Start“ drückt, während andere darauf warten, verliert nach `startFristMinutes` den Platz.
   * Gewartet wird, sobald jemand bereit ist oder kein Platz mehr frei ist. Liefert, wer gehen musste.
   */
  clearWaitingRoom(now: number): { id: string; name: string }[] {
    if (this.phase !== 'warten') return [];
    const ready = this.players.filter((p) => p.ready).map((p) => p.readySince);
    if (this.players.length >= this.maxPlayers) ready.push(Math.max(...this.players.map((p) => p.readySince)));
    if (!ready.length) return [];
    const waitingSince = Math.min(...ready);
    const gone = this.players
      .filter((p) => !p.ready && now - Math.max(p.readySince, waitingSince) >= MP.startFristMinutes * 60000)
      .map(({ id, name }) => ({ id, name }));
    for (const p of gone) this.remove(p.id);
    return gone;
  }

  act(id: string, seq: number, op: ActionOp, args: unknown[]): Result {
    const p = this.byId(id);
    if (!p) return { ok: false, reason: 'Unbekannter Spieler' };
    p.lastSeq = Math.max(p.lastSeq, seq);
    if (!(ACTION_OPS as readonly string[]).includes(op) || !Array.isArray(args)) return { ok: false, reason: 'Unbekannte Aktion' };
    if (this.phase !== 'laeuft') return { ok: false, reason: 'Die Runde hat noch nicht begonnen' };
    const gueltig = this.pruefeArgs(op, args);
    if (!gueltig) return { ok: false, reason: 'Ungültige Aktion' };
    try {
      const fn = (p.store as unknown as Record<string, (...a: unknown[]) => Result | void>)[op]!;
      return fn.apply(p.store, gueltig) ?? { ok: true };
    } catch (err) {
      console.error(`Aktion ${op} von ${p.name} fehlgeschlagen:`, err);
      return { ok: false, reason: 'Ungültige Aktion' };
    }
  }

  /** Alle Spielstände laufen mit demselben dt und bleiben dadurch im Gleichschritt. */
  tick(dt: number): void {
    if (this.phase !== 'laeuft') return;
    for (const p of this.players) p.sim.update(dt);
    const first = this.players[0];
    if (first) {
      this.day = first.state.day;
      this.dayFrac = first.state.dayFrac;
    }
  }

  private rivalOf(p: Player, now: number): Rival {
    return {
      id: p.id,
      name: p.name,
      hofId: p.state.hofId,
      awayMinutes: p.connected ? null : Math.floor((now - p.lastSeen) / 60000),
      money: p.state.money,
      machines: p.state.machines.map((m) => ({ id: m.id, type: m.type, x: m.x, y: m.y, heading: m.heading })),
      fields: Object.entries(p.state.fields).filter(([, fs]) => fs.owned).map(([fid]) => fid),
      betriebe: Object.entries(p.state.betriebe).map(([bid, bs]) => ({ id: bid, open: bs.open, stock: bs.stock })),
      plants: p.state.energie.plants,
      tankstellen: p.state.tankstellen,
      score: scoreOf(p.store),
    };
  }

  rivalsOf(id: string, now: number = Date.now()): Rival[] {
    return this.players.filter((p) => p.id !== id).map((p) => this.rivalOf(p, now));
  }

  linkFor(id: string): WorldLink {
    const other = (pred: (p: Player) => boolean): Player | undefined => this.players.find((q) => q.id !== id && pred(q));
    const find = (pred: (p: Player) => boolean): Rival | null => {
      const p = other(pred);
      return p ? this.rivalOf(p, Date.now()) : null;
    };
    const ownerOf = (abnehmerId: string): Player | undefined => other((p) => abnehmerId in p.state.betriebe);
    return {
      rivals: () => this.rivalsOf(id),
      fieldOwner: (fid) => find((p) => p.state.fields[fid]?.owned === true),
      betriebOwner: (aid) => find((p) => aid in p.state.betriebe),
      deliver: (aid, good, t) => {
        const owner = ownerOf(aid);
        if (!owner) return null;
        const self = this.byId(id)!;
        const b = owner.store.abnehmerById(aid)!;
        const accepts = betriebAccepts(b, owner.state.betriebe[aid]!, good, { money: owner.state.money, tonnes: t });
        if (!accepts.ok) return accepts;
        const paid = t * GOODS[good].pricePerT;
        owner.state.money -= paid;
        owner.store.record('wareneinkauf', -paid);
        const tText = `${t.toFixed(1).replace('.', ',')} t ${GOODS[good].name}`;
        const text = `${self.name} hat ${tText} an deinen Betrieb ${b.label} geliefert: −${formatEuro(paid)}. ${processDelivery(owner.store, b, good, t)}`;
        owner.store.addMail(text);
        owner.store.emit('money');
        return { ok: true, paid, owner: owner.name };
      },
      kraftwerkOwner: (kid) => find((p) => p.state.energie.plants.includes(kid)),
      tankstelleOwner: (sid) => find((p) => p.state.tankstellen.includes(sid)),
      getankt: (sid, liters) => {
        const owner = other((p) => p.state.tankstellen.includes(sid));
        if (!owner) return;
        const gain = liters * (FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL);
        owner.state.money += gain;
        owner.state.totalRevenue += gain;
        owner.store.record('tankstelle', gain);
        owner.store.emit('money');
      },
      betriebGekauft: (aid) => {
        for (const p of this.players) if (p.id !== id) p.state.verteilungOffen.push(aid);
      },
    };
  }

  snapshotJson(id: string): string {
    const p = this.byId(id);
    if (!p) return JSON.stringify({ t: 'error', reason: 'Unbekannter Spieler' });
    // Wege: eigene Maschinen unter ihrer Kennung, fremde unter „Spieler/Maschine“
    const wege: Record<string, number[]> = {};
    for (const q of this.players) {
      for (const [mid, weg] of q.sim.wege) wege[q.id === id ? mid : `${q.id}/${mid}`] = weg;
    }
    return JSON.stringify(
      { t: 'state', ack: p.lastSeq, zeit: Math.round(p.sim.clock * 1000), wege, you: p.state, rivals: this.rivalsOf(id) },
      (k, v) => (k === 'path' ? [] : v),
    );
  }

  /** Nach dem Versand an alle: die gesammelten Wege sind verschickt. */
  wegeVersendet(): void {
    for (const p of this.players) p.sim.wege.clear();
  }
}
