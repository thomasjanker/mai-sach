import type { GameState, Result } from '../core/types';
import type { Rival } from '../core/world';

/** Aktionen, die ein Client am Server auslösen darf (Namen von GameStore-Methoden). */
export const ACTION_OPS = [
  'leaseField', 'cancelLease', 'revokeCancellation', 'buySeed', 'buyMachine', 'buyBetrieb', 'setBetriebOpen', 'buyKraftwerk',
  'sellMachine', 'setVerteilung', 'verteilungGesehen', 'assignJob', 'startTransport', 'cancelJob', 'assignMachine',
  'setAnbau', 'markMailRead',
] as const;
export type ActionOp = (typeof ACTION_OPS)[number];

export interface LobbyPlayer { name: string; hofId: string; ready: boolean; online: boolean }
/** Zeile der Schlusswertung. */
export interface RankingRow { name: string; hof: string; vermoegen: number }

export type ClientMsg =
  | { t: 'hello'; token: string | null }
  | { t: 'join'; name: string; hofId: string }
  | { t: 'act'; seq: number; op: ActionOp; args: unknown[] }
  | { t: 'ready'; ready: boolean }
  | { t: 'speed'; speed: number }
  | { t: 'endAll' }
  | { t: 'leave' };

export interface LobbyMsg { t: 'lobby'; phase: 'warten' | 'laeuft'; players: LobbyPlayer[]; speed: number; full: boolean; resume: LobbyPlayer | null; expired: boolean }

export type ServerMsg =
  | LobbyMsg
  | { t: 'joined'; token: string; playerId: string }
  | { t: 'error'; reason: string }
  /** zeit: simulierte Echtzeit in ms; wege: seit der letzten Nachricht gefahrene Punkte (ms, x, y, workDone) je Maschine. */
  | { t: 'state'; ack: number; zeit: number; wege: Record<string, number[]>; you: GameState; rivals: Rival[] }
  | { t: 'res'; seq: number; result: Result }
  | { t: 'kicked'; reason: string }
  | { t: 'ended'; by: string; ranking: RankingRow[] };
