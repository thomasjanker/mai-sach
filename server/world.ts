import { FERT_MAX_PER_DELIVERY, GOODS, MP, START_DAY } from '../src/config/balance';
import { betriebAccepts, processDelivery } from '../src/core/betriebe';
import { needsPower, receivePower } from '../src/core/energy';
import { formatEuro } from '../src/core/format';
import type { MapData } from '../src/core/mapTypes';
import { createNewGame } from '../src/core/newGame';
import { scoreOf } from '../src/core/score';
import { Simulation } from '../src/core/sim';
import { GameStore } from '../src/core/store';
import type { GameState, Result } from '../src/core/types';
import type { Rival, WorldLink } from '../src/core/world';
import { ACTION_OPS, type ActionOp, type LobbyMsg, type LobbyPlayer, type RankingRow } from '../src/net/protocol';

/** Warteraum, bis alle „Start“ gedrückt haben; danach läuft die Runde. */
export type Phase = LobbyMsg['phase'];
export interface SavedPlayer { id: string; token: string; name: string; lastSeen: number; ready: boolean; state: GameState }
export interface SavedWorld { version: 2; phase: Phase; day: number; dayFrac: number; nextPlayerId: number; players: SavedPlayer[] }

export interface Player {
  id: string;
  token: string;
  name: string;
  state: GameState;
  store: GameStore;
  sim: Simulation;
  connected: boolean;
  ready: boolean;
  lastSeen: number;
  lastSeq: number;
}

export interface WorldOptions { speed: number; now: number; maxPlayers?: number }

export type JoinResult = { ok: true; player: Player } | { ok: false; reason: string };

const lobbyPlayer = (p: Player): LobbyPlayer => ({ name: p.name, hofId: p.state.hofId, ready: p.ready, online: p.connected });

export class World {
  phase: Phase = 'warten';
  day = START_DAY;
  dayFrac = 0;
  nextPlayerId = 1;
  readonly speed: number;
  readonly maxPlayers: number;
  private players: Player[] = [];

  constructor(readonly map: MapData, opts: Pick<WorldOptions, 'speed' | 'maxPlayers'>) {
    this.speed = opts.speed;
    this.maxPlayers = opts.maxPlayers ?? MP.maxPlayers;
  }

  /** Welt aus dem Speicherstand; die Ausfallzeit des Servers zählt nicht als Abwesenheit. */
  static load(map: MapData, data: SavedWorld | null, opts: WorldOptions): World {
    const w = new World(map, opts);
    if (data?.version !== 2) return w; // ältere Speicherstände werden verworfen
    w.phase = data.phase;
    w.day = data.day;
    w.dayFrac = data.dayFrac;
    w.nextPlayerId = data.nextPlayerId;
    for (const sp of data.players) {
      sp.state.speed = opts.speed;
      w.players.push({ ...w.makePlayer(sp.id, sp.token, sp.name, sp.state, false, opts.now), ready: sp.ready });
    }
    return w;
  }

  private makePlayer(id: string, token: string, name: string, state: GameState, connected: boolean, now: number): Player {
    const store = new GameStore(state, this.map, this.linkFor(id));
    return { id, token, name, state, store, sim: new Simulation(store), connected, ready: false, lastSeen: now, lastSeq: 0 };
  }

  serialize(): SavedWorld {
    return {
      version: 2,
      phase: this.phase,
      day: this.day,
      dayFrac: this.dayFrac,
      nextPlayerId: this.nextPlayerId,
      players: this.players.map((p) => ({ id: p.id, token: p.token, name: p.name, lastSeen: p.lastSeen, ready: p.ready, state: p.state })),
    };
  }

  playerList(): readonly Player[] { return this.players; }
  byId(id: string): Player | undefined { return this.players.find((p) => p.id === id); }
  byToken(token: string): Player | undefined { return this.players.find((p) => p.token === token); }

  lobby(token: string | null): LobbyMsg {
    const me = token ? this.byToken(token) : undefined;
    return {
      t: 'lobby',
      phase: this.phase,
      players: this.players.map(lobbyPlayer),
      full: this.players.length >= this.maxPlayers,
      resume: me ? lobbyPlayer(me) : null,
      expired: token !== null && !me,
    };
  }

  join(rawName: string, hofId: string, now: number): JoinResult {
    if (this.phase === 'laeuft') return { ok: false, reason: 'Gerade läuft eine Runde. Neue Spieler können erst mitspielen, wenn sie beendet ist.' };
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (name.length < 1 || name.length > 20) return { ok: false, reason: 'Bitte einen Namen mit 1 bis 20 Zeichen eingeben' };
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
    const player = this.makePlayer(`p${this.nextPlayerId++}`, crypto.randomUUID(), name, state, true, now);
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

  /** „Start“ drücken oder zurücknehmen; true, wenn damit die Runde beginnt. */
  setReady(id: string, ready: boolean): boolean {
    const p = this.byId(id);
    if (!p || this.phase !== 'warten') return false;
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

  /** Leere Welt: neue Runde im Warteraum. */
  private reset(): void {
    this.players = [];
    this.phase = 'warten';
    this.day = START_DAY;
    this.dayFrac = 0;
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

  act(id: string, seq: number, op: ActionOp, args: unknown[]): Result {
    const p = this.byId(id);
    if (!p) return { ok: false, reason: 'Unbekannter Spieler' };
    p.lastSeq = Math.max(p.lastSeq, seq);
    if (!(ACTION_OPS as readonly string[]).includes(op) || !Array.isArray(args)) return { ok: false, reason: 'Unbekannte Aktion' };
    try {
      const fn = (p.store as unknown as Record<string, (...a: unknown[]) => Result | void>)[op]!;
      return fn.apply(p.store, args) ?? { ok: true };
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
      machines: p.state.machines.map((m) => ({ id: m.id, type: m.type, x: m.x, y: m.y, heading: m.heading })),
      fields: Object.entries(p.state.fields).filter(([, fs]) => fs.owned).map(([fid]) => fid),
      betriebe: Object.entries(p.state.betriebe).map(([bid, bs]) => ({ id: bid, open: bs.open, stock: bs.stock })),
      plants: Object.keys(p.state.energie.plants),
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
        const accepts = betriebAccepts(b, owner.state.betriebe[aid]!, good, true);
        if (!accepts.ok) return accepts;
        const paid = t * GOODS[good].pricePerT;
        owner.state.money -= paid;
        owner.store.record('wareneinkauf', -paid);
        const r = processDelivery(owner.store, b, good, t);
        const tText = `${t.toFixed(1).replace('.', ',')} t ${GOODS[good].name}`;
        let text = `${self.name} hat ${tText} an deine ${b.label} geliefert: −${formatEuro(paid)}. ${r.text}`;
        if (r.fert > 0) {
          const fert = Math.min(r.fert, FERT_MAX_PER_DELIVERY);
          owner.state.storage.duenger += fert;
          owner.store.emit('storage');
          text += ` Der Gärrest (${fert.toFixed(1).replace('.', ',')} t Dünger) kommt in dein Lager am Hof.`;
        }
        owner.store.addMail(text);
        owner.store.emit('money');
        return { ok: true, paid, owner: owner.name };
      },
      sellPower: (aid, kwh) => {
        const owner = ownerOf(aid);
        if (!owner || !owner.state.betriebe[aid]!.open || !needsPower(owner.store.abnehmerById(aid)!)) return 0;
        return receivePower(owner.store, aid, kwh);
      },
      kraftwerkOwner: (kid) => find((p) => kid in p.state.energie.plants),
    };
  }

  snapshotJson(id: string): string {
    const p = this.byId(id);
    if (!p) return JSON.stringify({ t: 'error', reason: 'Unbekannter Spieler' });
    return JSON.stringify(
      { t: 'state', ack: p.lastSeq, you: p.state, rivals: this.rivalsOf(id) },
      (k, v) => (k === 'path' ? [] : v),
    );
  }
}
