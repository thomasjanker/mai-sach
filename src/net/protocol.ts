import type { GameState, Result } from '../core/types';
import type { Rival } from '../core/world';

/** Aktionen, die ein Client am Server auslösen darf (Namen von GameStore-Methoden). */
export const ACTION_OPS = [
  'leaseField', 'cancelLease', 'revokeCancellation', 'buySeed', 'buyMachine', 'buyBetrieb', 'setBetriebOpen', 'buyKraftwerk', 'buyTankstelle', 'setTankwahl',
  'setVerteilung', 'verteilungGesehen', 'assignJob', 'startTransport', 'cancelJob', 'assignMachine', 'setStandort',
  'setAnbau', 'markMailRead',
] as const;
export type ActionOp = (typeof ACTION_OPS)[number];

export interface LobbyPlayer { name: string; hofId: string; ready: boolean; online: boolean }
/** Zeile der Schlusswertung. */
export interface RankingRow { name: string; hof: string; vermoegen: number }
/** Eine Chat-Nachricht; `zeit` (Server-Uhr in ms) steigt streng an, `from` ist die Kennung des Absenders. Gäste spielen (noch) nicht mit und haben keinen Namen. */
export interface ChatLine { zeit: number; from: string; name: string; text: string; gast?: boolean }

export type ClientMsg =
  /** einladung: Code aus dem Einladungslink, falls der Server einen verlangt. */
  | { t: 'hello'; token: string | null; einladung?: string }
  | { t: 'join'; name: string; hofId: string }
  | { t: 'act'; seq: number; op: ActionOp; args: unknown[] }
  | { t: 'ready'; ready: boolean }
  | { t: 'speed'; speed: number }
  | { t: 'chat'; text: string }
  | { t: 'endAll' }
  | { t: 'leave' };

export interface LobbyMsg { t: 'lobby'; phase: 'warten' | 'laeuft'; players: LobbyPlayer[]; speed: number; full: boolean; resume: LobbyPlayer | null; expired: boolean }

export type ServerMsg =
  | LobbyMsg
  | { t: 'joined'; token: string; playerId: string }
  /** Antwort auf „hello“: Die Einladung fehlt oder gilt nicht (mehr). */
  | { t: 'locked' }
  /** Die Einladung gilt; name: der Name aus der Liste (kann leer sein). Kommt vor der Lobby. */
  | { t: 'eingeladen'; name: string }
  /** Bisheriger Chat der Runde, beim (Wieder-)Anmelden; `you` ist die eigene Kennung. */
  | { t: 'chatlog'; you: string; lines: ChatLine[] }
  | { t: 'chat'; line: ChatLine }
  | { t: 'error'; reason: string }
  /** zeit: simulierte Echtzeit in ms; wege: seit der letzten Nachricht gefahrene Punkte (ms, x, y, workDone) je Maschine. */
  | { t: 'state'; ack: number; zeit: number; wege: Record<string, number[]>; you: GameState; rivals: Rival[] }
  | { t: 'res'; seq: number; result: Result }
  | { t: 'kicked'; reason: string }
  | { t: 'ended'; by: string; ranking: RankingRow[] };
