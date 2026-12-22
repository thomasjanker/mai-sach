import type { BuyerKind, EnergieKind, HolzProdukt, ObstSorte } from '../config/balance';

export type Ring = number[]; // [x0,y0,x1,y1,...] in Metern
export type FieldKind = 'acker' | 'wiese' | 'wald';
export type AreaKind =
  | 'residential' | 'commercial' | 'industrial' | 'farmyard' | 'farmland' | 'meadow' | 'grass'
  | 'forest' | 'orchard' | 'water' | 'wetland' | 'cemetery' | 'park' | 'sport';

export interface FieldDef {
  id: string;
  kind: FieldKind;
  name: string;
  street?: string;
  ring: Ring;
  holes?: Ring[];
  areaHa: number;
  cx: number;
  cy: number;
  bbox: [number, number, number, number];
  node: number;
}

/** Tankstelle: Maschinen mit leerem Tank fahren automatisch zur nächsten. */
export interface Station {
  id: string;
  name: string;
  address: string;
  x: number;
  y: number;
  node: number;
}

/** Kaufbare Betriebe und Abnehmer der Waren (welcher welche nimmt, steht in BUYERS); Obsthöfe nehmen keine Ware an. */
export interface Abnehmer {
  id: string;
  kind: BuyerKind;
  /** Kurzname für Karte und Listen, z. B. „Biogasanlage Frauenberg“. */
  label: string;
  name: string;
  address: string;
  x: number;
  y: number;
  node: number;
  /** Nur bei Holzbetrieben (dort immer gesetzt): was aus dem Holz wird. */
  produkt?: HolzProdukt;
  /** Nur bei Obsthöfen (dort immer gesetzt): was dort wächst. */
  obst?: ObstSorte;
}

/** Kraftwerk für Strom: Solarfeld oder Windkraftanlage an einem echten Standort in der Gemeinde. */
export interface Kraftwerk {
  id: string;
  kind: EnergieKind;
  label: string;
  name: string;
  /** Spielleistung in kW (Spitzenleistung bei Solar, Nennleistung bei Wind). */
  kw: number;
  x: number;
  y: number;
}

export interface Townhall {
  name: string;
  address: string;
  x: number;
  y: number;
}

/** Wählbarer Startort: ein Hof pro Dorf oder Weiler mit zwei Äckern in der Nähe. */
export interface HofDef {
  id: string;
  place: string;
  ring: Ring;
  x: number;
  y: number;
  node: number;
  startFieldIds: [string, string];
}

export interface MapData {
  version: 1;
  origin: { lat: number; lon: number };
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  boundary: Ring[];
  areas: { kind: AreaKind; ring: Ring; holes?: Ring[] }[];
  buildings: { kind: 'house' | 'farm' | 'church' | 'industrial' | 'other'; ring: Ring }[];
  roads: { cls: 'major' | 'minor' | 'service' | 'track' | 'path'; name?: string; pts: Ring }[];
  waterways: { cls: 'river' | 'stream' | 'ditch'; name?: string; pts: Ring }[];
  railways: { pts: Ring }[];
  places: { name: string; kind: string; x: number; y: number }[];
  stations: Station[];
  abnehmer: Abnehmer[];
  kraftwerke: Kraftwerk[];
  townhall: Townhall;
  fields: FieldDef[];
  graph: { nodes: number[]; edges: number[] }; // nodes [x,y,...], edges [a,b,...]
  hoefe: HofDef[]; // Maisach zuerst
}
