import type { LedgerKey } from './ledger';
import type { ActionId, BuyerKind, CropId, GoodId, MachineTypeId } from '../config/balance';

/** Lagerbestand oder Ladung in t: die Lagerwaren und Dünger. */
export type Stock = Record<GoodId, number> & { duenger: number };

export interface FieldState {
  owned: boolean;
  leasedAt: number;
  /** Tag, an dem die gekündigte Pacht endet (Ende des laufenden Pachtjahres); null = läuft weiter. */
  endsAt: number | null;
  reminded: boolean; // Ernte-Erinnerung (Verderb) für die aktuelle Frucht verschickt
  crop: CropId | null;
  sownAt: number;
  lastCut: number;
  clearedAt: number | null;
  lockedBy: string | null;
  /** Gedüngt: der aktuelle Anbau bringt mehr Ertrag. Wird bei Aussaat und Ernte zurückgesetzt. */
  fertilized: boolean;
  /** Dauerhaft zugeordnete Maschine je Aufgabe; sie fährt automatisch los, sobald die Arbeit möglich ist. */
  assigned: Partial<Record<ActionId, string>>;
  /** Anbauplan (Fruchtfolge über 1 oder 3 Jahre): Frucht, die in diesem Monat (0 = Januar) des Planjahres gesät wird, sobald das Feld brach ist; null = noch frei. */
  plan: (CropId | null)[];
  /** Spieljahr, in dem Planjahr 1 der Fruchtfolge läuft (danach reihum). */
  planStart: number;
  /** Tag der letzten „Saatgut fehlt“-Meldung der Automatik. */
  autoWarnDay: number;
}

export interface Job {
  action: ActionId;
  fieldId: string;
  crop: CropId | null;
  reserved: number; // reservierte Menge: Saatgut (ha) oder Dünger (t)
  workTotal: number;
  workDone: number;
  /** Transport: Kennung des Abnehmers, zu dem gefahren wird. */
  target?: string;
  /** Transport ab einem eigenen Betrieb: dessen Kennung, solange die Ware dort noch abgeholt wird. */
  pickup?: string;
  /** Transport: die beförderte Ware. */
  good?: GoodId;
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

/** Zeitanteile in Spieltagen: [Arbeit, Fahrt, Tanken, Stillstand]; `days` = abgeschlossene Tage, `today` = laufender Tag. */
export interface Usage {
  days: [number, number, number, number][];
  today: [number, number, number, number];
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
  usage: Usage; // Auslastung der letzten Tage
  cargo: Stock; // Ladung des Anhängers in t (eine Sorte, bei der Rückfahrt von der Biogasanlage Dünger)
  cargoFrom: string | null; // eigener Betrieb, aus dem die geladene Ware stammt
  deliverTo: string[]; // Abnehmer, die dieser Transporter beliefert; je Art abwechselnd
  lastDelivery: Partial<Record<BuyerKind, string>>; // je Art der zuletzt belieferte Abnehmer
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
  action?: 'zeigen';
}

/** Strommengen in kWh. */
export interface EnergyFlows {
  produced: number;
  /** direkt aus den zugeteilten Anteilen der Abnehmer verbraucht */
  direct: number;
  fromStore: number;
  fromGrid: number;
  gridCost: number;
  fedIn: number;
  fedInIncome: number;
  /** Verlust beim Einspeichern */
  lost: number;
  /** an Betriebe von Mitspielern verkauft */
  sold: number;
  soldIncome: number;
  /** von Mitspielern gekauft */
  bought: number;
  boughtCost: number;
}

export interface EnergieState {
  /** Gekaufte Kraftwerke; Verteilung: Anteil der Erzeugung in % je Abnehmer, der Rest geht ins Stromlager. */
  plants: Record<string, { shares: Record<string, number> }>;
  stored: number;
  /** Gekaufte Speichermodule zusätzlich zur Grundkapazität. */
  modules: number;
  /** Zugeteilter, noch nicht verbrauchter Strom je Abnehmer. */
  accounts: Record<string, number>;
  flows: { today: EnergyFlows; yesterday: EnergyFlows; total: EnergyFlows };
}

export interface BetriebState {
  /** Bäckerei/Brauerei: fertiges Brot bzw. Bier, das auf den Kühllaster wartet; Gaststätte: Vorrat für die Gäste (t). */
  stock: Partial<Record<GoodId, number>>;
  /** Lieferungen und Strom von Mitspielern annehmen (sie werden dann bezahlt). */
  open: boolean;
}

export interface GameState {
  version: 1;
  hofId: string;
  day: number;
  dayFrac: number;
  speed: number;
  money: number;
  totalRevenue: number;
  /** Wirtschaftsstatistik: je Spieljahr Einnahmen (+) und Ausgaben (−) nach Quelle. */
  ledger: Record<number, Partial<Record<LedgerKey, number>>>;
  overdrawnWarned: boolean;
  seeds: Record<CropId, number>;
  storage: Stock; // Lager am Hof in t: nur Ernten und Dünger; Brot und Bier lagern in den Betrieben
  betriebe: Record<string, BetriebState>; // eigene Betriebe (Schlüssel: Abnehmer)
  energie: EnergieState;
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
