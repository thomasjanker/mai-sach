import type { LedgerKey } from './ledger';
import type { ActionId, CropId, GoodId, MachineTypeId } from '../config/balance';

/** Lagerbestand oder Ladung in t je Ware. */
export type Stock = Record<GoodId, number>;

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
  /** Dauerhaft zugeordnete Maschine je Aufgabe; sie fährt automatisch los, sobald die Arbeit möglich ist. */
  assigned: Partial<Record<ActionId, string>>;
  /** Frucht, die jedes Jahr gesät wird, sobald das Feld in ihrer Aussaatzeit brach ist; null = nichts säen. */
  anbau: CropId | null;
  /** Tag der letzten „Saatgut fehlt“-Meldung der Automatik. */
  autoWarnDay: number;
  /** t Heu, das nach dem Mähen noch auf der Wiese trocknet. */
  heu: number;
}

export interface Job {
  action: ActionId;
  fieldId: string;
  crop: CropId | null;
  reserved: number; // reservierte Menge: Saatgut (ha) oder geladene Ware (t)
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
  cargo: Stock; // Ladung in t (eine Sorte)
  cargoFrom: string | null; // eigener Betrieb, aus dem die geladene Ware stammt
  /** Lieferwagen: eigener Betrieb, zu dem er gehört; null: der Hof (alle anderen Maschinen immer null). */
  betrieb: string | null;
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

/** Erzeugter und verkaufter Strom in kWh, Erlös in €. */
export interface EnergyFlows {
  produced: number;
  income: number;
}

export interface EnergieState {
  /** Kennungen der gekauften Kraftwerke. */
  plants: string[];
  flows: { today: EnergyFlows; yesterday: EnergyFlows; total: EnergyFlows };
}

export interface BetriebState {
  /** Ware, die hier entsteht und auf den Lieferwagen wartet (Brot, Bier, Saft, Milch, Fleisch); sonst Vorrat für die Kundschaft (t). */
  stock: Partial<Record<GoodId, number>>;
  /** Lieferungen von Mitspielern annehmen (sie werden dann bezahlt). */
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
  storage: Stock; // Lager am Hof in t: nur Ernten; Produkte lagern in den Betrieben
  betriebe: Record<string, BetriebState>; // eigene Betriebe (Schlüssel: Abnehmer)
  /** Je Ware: Prozent je Ziel (gekaufter Betrieb oder „gemeinde“); nicht eingestellt = alles an die Gemeinde. */
  verteilung: Partial<Record<GoodId, Record<string, number>>>;
  guthaben: Partial<Record<GoodId, Record<string, number>>>; // je Ziel noch zustehende Tonnen (negativ: Vorsprung)
  gemeindeZuletzt: Partial<Record<GoodId, string>>; // je Ware der zuletzt belieferte unverkaufte Abnehmer
  verteilungOffen: string[]; // neu gekaufte Betriebe, zu denen die Verteilung noch nicht gezeigt wurde
  energie: EnergieState;
  tankstellen: string[]; // eigene Tankstellen (Kennungen aus der Karte)
  tankwahl: string | null; // hier tanken die eigenen Fahrzeuge; null: an der nächsten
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
  | 'heu'
  | 'kahl' | 'jung';

export type Result = { ok: true } | { ok: false; reason: string };
