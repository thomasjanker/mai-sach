import type { ActionId, CropId, MachineTypeId } from '../config/balance';

export interface FieldState {
  owned: boolean;
  leasedAt: number;
  leasedUntil: number;
  warned: boolean;
  reminded: boolean; // Ernte-Erinnerung (Verderb) für die aktuelle Frucht verschickt
  crop: CropId | null;
  sownAt: number;
  lastCut: number;
  clearedAt: number | null;
  lockedBy: string | null;
  /** Dauerhaft zugeordnete Maschine je Aufgabe; sie fährt automatisch los, sobald die Arbeit möglich ist. */
  assigned: Partial<Record<ActionId, string>>;
  /** Anbauplan: Frucht, die in diesem Monat (0 = Januar) gesät wird, sobald das Feld brach ist; null = noch frei. */
  plan: (CropId | null)[];
  /** Tag der letzten „Saatgut fehlt“-Meldung der Automatik. */
  autoWarnDay: number;
}

export interface Job {
  action: ActionId;
  fieldId: string;
  crop: CropId | null;
  seedReserved: number;
  workTotal: number;
  workDone: number;
}

export type MachineStatus = 'bereit' | 'anfahrt' | 'arbeit' | 'rueckfahrt' | 'zurTankstelle' | 'tankt';

/** Unterbrochene Fahrt/Arbeit, die nach dem Tanken genau dort fortgesetzt wird. */
export interface TankStop {
  status: 'anfahrt' | 'rueckfahrt';
  x: number;
  y: number;
  path: number[];
  station: number; // Index in map.stations
}

export interface MachineState {
  id: string;
  type: MachineTypeId;
  x: number;
  y: number;
  heading: number;
  status: MachineStatus;
  job: Job | null;
  path: number[]; // verbleibende Wegpunkte als Tripel [x, y, w, ...]; w = 1 → Segment bis hierher ist Feldarbeit
  parkSlot: number;
  fuel: number; // Liter im Tank
  tankStop: TankStop | null;
  tankLeft: number; // verbleibende Tankzeit in Sekunden
}

export interface MailMessage {
  id: number;
  day: number;
  text: string;
  read: boolean;
  fieldId?: string;
  action?: 'zeigen' | 'verlaengern';
  done?: boolean;
}

export interface GameState {
  version: 1;
  day: number;
  dayFrac: number;
  speed: 0 | 1 | 2 | 4 | 10;
  money: number;
  totalRevenue: number;
  overdrawnWarned: boolean;
  seeds: Record<CropId, number>;
  fields: Record<string, FieldState>; // jemals gepachtete Felder
  machines: MachineState[];
  nextMachineId: number;
  mail: MailMessage[];
  nextMailId: number;
  settings: { music: boolean; musicVolume: number; sfx: boolean; machineSounds: boolean };
  camera: { x: number; y: number; zoom: number };
}

export type FieldStage =
  | 'brach' | 'gesaet' | 'wachsend' | 'reif' | 'ueberreif' | 'fremd'
  | 'gemaeht'
  | 'kahl' | 'jung';

export type Result = { ok: true } | { ok: false; reason: string };
