import { MP, START_DAY } from '../src/config/balance';
import type { MapData } from '../src/core/mapTypes';
import { createNewGame } from '../src/core/newGame';
import { scoreOf } from '../src/core/score';
import { Simulation } from '../src/core/sim';
import { GameStore } from '../src/core/store';
import type { GameState, Result } from '../src/core/types';
import type { Rival, WorldLink } from '../src/core/world';
import { ACTION_OPS, type ActionOp, type LobbyMsg } from '../src/net/protocol';

export interface SavedPlayer { id: string; token: string; name: string; lastSeen: number; state: GameState }
export interface SavedWorld { version: 1; day: number; dayFrac: number; nextPlayerId: number; players: SavedPlayer[] }

export interface Player {
  id: string;
  token: string;
  name: string;
  state: GameState;
  store: GameStore;
  sim: Simulation;
  connected: boolean;
  lastSeen: number;
  lastSeq: number;
}

export interface WorldOptions { speed: number; now: number; maxPlayers?: number }

export type JoinResult = { ok: true; player: Player } | { ok: false; reason: string };

export class World {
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
    if (!data) return w;
    w.day = data.day;
    w.dayFrac = data.dayFrac;
    w.nextPlayerId = data.nextPlayerId;
    for (const sp of data.players) {
      sp.state.speed = opts.speed;
      w.players.push(w.makePlayer(sp.id, sp.token, sp.name, sp.state, false, opts.now));
    }
    return w;
  }

  private makePlayer(id: string, token: string, name: string, state: GameState, connected: boolean, now: number): Player {
    const store = new GameStore(state, this.map, this.linkFor(id));
    return { id, token, name, state, store, sim: new Simulation(store), connected, lastSeen: now, lastSeq: 0 };
  }

  serialize(): SavedWorld {
    return {
      version: 1,
      day: this.day,
      dayFrac: this.dayFrac,
      nextPlayerId: this.nextPlayerId,
      players: this.players.map((p) => ({ id: p.id, token: p.token, name: p.name, lastSeen: p.lastSeen, state: p.state })),
    };
  }

  playerList(): readonly Player[] { return this.players; }
  byId(id: string): Player | undefined { return this.players.find((p) => p.id === id); }
  byToken(token: string): Player | undefined { return this.players.find((p) => p.token === token); }

  lobby(token: string | null): LobbyMsg {
    const me = token ? this.byToken(token) : undefined;
    return {
      t: 'lobby',
      players: this.players.map((p) => ({ name: p.name, hofId: p.state.hofId })),
      full: this.players.length >= this.maxPlayers,
      resume: me ? { name: me.name, hofId: me.state.hofId } : null,
      expired: token !== null && !me,
    };
  }

  join(rawName: string, hofId: string, now: number): JoinResult {
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (name.length < 1 || name.length > 20) return { ok: false, reason: 'Bitte einen Namen mit 1 bis 20 Zeichen eingeben' };
    if (this.players.length >= this.maxPlayers) return { ok: false, reason: `Das Spiel ist voll (${this.maxPlayers} Spieler)` };
    const lower = name.toLowerCase();
    if (this.players.some((p) => p.name.toLowerCase() === lower)) return { ok: false, reason: `Den Namen „${name}“ hat schon ein Mitspieler` };
    if (!this.map.hoefe.some((h) => h.id === hofId) || this.players.some((p) => p.state.hofId === hofId)) {
      return { ok: false, reason: 'Dieser Hof ist schon vergeben' };
    }
    const fields = new Set<string>();
    const plants = new Set<string>();
    for (const p of this.players) {
      for (const [id, fs] of Object.entries(p.state.fields)) if (fs.owned) fields.add(id);
      for (const id of Object.keys(p.state.energie.plants)) plants.add(id);
    }
    const state = createNewGame(this.map, hofId, this.day, { fields, plants });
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

  remove(id: string): void {
    this.players = this.players.filter((p) => p.id !== id);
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
      brauerei: p.state.brauerei.owned,
      plants: Object.keys(p.state.energie.plants),
      score: scoreOf(p.store),
    };
  }

  rivalsOf(id: string, now: number = Date.now()): Rival[] {
    return this.players.filter((p) => p.id !== id).map((p) => this.rivalOf(p, now));
  }

  linkFor(id: string): WorldLink {
    const find = (pred: (p: Player) => boolean): Rival | null => {
      const p = this.players.find((q) => q.id !== id && pred(q));
      return p ? this.rivalOf(p, Date.now()) : null;
    };
    return {
      rivals: () => this.rivalsOf(id),
      fieldOwner: (fid) => find((p) => p.state.fields[fid]?.owned === true),
      brauereiOwner: () => find((p) => p.state.brauerei.owned),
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
