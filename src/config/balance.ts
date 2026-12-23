// Alle Spielwerte zentral. Nichts davon anderswo hartkodieren.
export const DAY_SECONDS = 10; // 1 Spieltag = 10 s Echtzeit bei 1×
export const DAYS_PER_MONTH = 30; // 12 Monate, Spieljahr = 360 Tage = 60 min
export const START_DAY = 60; // 1. März, Jahr 1
export const START_MONEY = 30000;
export const LANE_SPACING = 15; // m, Spurabstand bei Feldarbeit
export const LEASE_YEAR_DAYS = 360; // Pachtjahr = Spieljahr; Jahrespacht und Kündigungstermin
export const RENT_PER_HA_YEAR = { acker: 400, wiese: 250, wald: 150 };
export const DISPO_LIMIT = -20000; // Kontostand-Untergrenze für Saatgutkauf und Pachtzahlung
export const WERT_FACTOR = 0.5; // im Vermögen zählt alles Gekaufte zum halben Kaufpreis
export const OVERRIPE_AFTER_DAYS = 60; // so lange nach Reife voller Ertrag
export const OVERRIPE_DECAY_DAYS = 60; // danach linearer Abfall über diese Dauer
export const OVERRIPE_MIN_FACTOR = 0.3; // Ertrag sinkt höchstens auf 30 %
export const HARVEST_REMINDER_DAYS = 50; // Erinnerung 10 Tage vor Beginn des Verlusts

export type CropId = 'weizen' | 'gerste' | 'raps' | 'mais' | 'kartoffel';
export const CROPS: Record<
  CropId,
  { name: string; sowMonths: number[]; growDays: number; seedPricePerHa: number; yieldT: number; ripeColor: string; planColor: string }
> = {
  weizen: { name: 'Weizen', sowMonths: [8, 9], growDays: 300, seedPricePerHa: 120, yieldT: 7.5, ripeColor: '#e2c25a', planColor: '#d9962b' },
  gerste: { name: 'Gerste', sowMonths: [2, 3], growDays: 120, seedPricePerHa: 100, yieldT: 6.5, ripeColor: '#ead57f', planColor: '#9ccb62' },
  raps: { name: 'Raps', sowMonths: [7, 8], growDays: 330, seedPricePerHa: 150, yieldT: 3.8, ripeColor: '#f2e23a', planColor: '#f4d41c' },
  mais: { name: 'Mais', sowMonths: [3, 4], growDays: 150, seedPricePerHa: 200, yieldT: 10, ripeColor: '#5f8f3a', planColor: '#d4682d' },
  kartoffel: { name: 'Kartoffeln', sowMonths: [3, 4], growDays: 140, seedPricePerHa: 400, yieldT: 20, ripeColor: '#a08c4c', planColor: '#a2708f' },
}; // Monate 0-basiert (0 = Januar)
export const MONTHS_PER_YEAR = 12;
export const CROP_IDS = Object.keys(CROPS) as CropId[];

/**
 * Waren: Ernten und Holz bringt man zum Abnehmer, Bier, Brot, Saft, Milch und Fleisch entstehen in eigenen Betrieben (PRODUKT_QUELLE).
 * Bezahlt wird beim Abnehmer (Festpreis in € je t); welcher Betrieb was annimmt, steht in BUYERS.
 */
export type GoodId = 'mais' | 'heu' | 'gerste' | 'weizen' | 'raps' | 'kartoffel' | 'holz' | 'bier' | 'brot' | 'saft' | 'milch' | 'fleisch';
export type BuyerKind =
  | 'biogas' | 'brauerei' | 'baeckerei' | 'gaststaette' | 'holzbetrieb' | 'pferdehof' | 'gemuesehof' | 'obsthof' | 'getraenkemarkt' | 'supermarkt'
  | 'viehzucht' | 'metzger';
export const GOODS: Record<GoodId, { name: string; short: string; pricePerT: number; color: string }> = {
  mais: { name: 'Mais', short: 'M', pricePerT: 200, color: '#f0cd5c' },
  heu: { name: 'Heu', short: 'He', pricePerT: 200, color: '#d3bd5f' },
  gerste: { name: 'Gerste', short: 'G', pricePerT: 240, color: '#ead57f' },
  weizen: { name: 'Weizen', short: 'W', pricePerT: 260, color: '#d9962b' },
  raps: { name: 'Raps', short: 'R', pricePerT: 450, color: '#f2e23a' },
  kartoffel: { name: 'Kartoffeln', short: 'K', pricePerT: 130, color: '#c9a56b' },
  holz: { name: 'Holz', short: 'H', pricePerT: 75, color: '#8a5a2b' },
  bier: { name: 'Bier', short: 'Bi', pricePerT: 300, color: '#e8a317' },
  brot: { name: 'Brot', short: 'Br', pricePerT: 400, color: '#b5763a' },
  saft: { name: 'Fruchtsaft', short: 'S', pricePerT: 3200, color: '#f08a1c' },
  milch: { name: 'Milch', short: 'Mi', pricePerT: 500, color: '#f4f1e8' },
  fleisch: { name: 'Fleisch', short: 'F', pricePerT: 3000, color: '#c4473a' },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
/** Waren im Lager am Hof (Holz nur, wenn es unterwegs niemand annimmt). */
export const RAW_GOOD_IDS: GoodId[] = ['mais', 'heu', 'gerste', 'weizen', 'raps', 'kartoffel', 'holz'];
/** Waren, die in eigenen Betrieben entstehen und dort auf den Lieferwagen warten: Art des Betriebs je Ware. */
export const PRODUKT_QUELLE: Partial<Record<GoodId, BuyerKind>> = { bier: 'brauerei', brot: 'baeckerei', saft: 'obsthof', milch: 'viehzucht', fleisch: 'viehzucht' };
/** Waren, die in Betrieben dieser Art entstehen (leer: dort gibt es nichts abzuholen). */
export const produkteVon = (kind: BuyerKind): GoodId[] => GOOD_IDS.filter((g) => PRODUKT_QUELLE[g] === kind);
export const isProduct = (g: GoodId): boolean => g in PRODUKT_QUELLE;
/** goods: Waren, die der Betrieb annimmt; ein Obsthof bekommt nichts geliefert, dort wächst das Obst selbst. */
export const BUYERS: Record<BuyerKind, { name: string; plural: string; goods: GoodId[] }> = {
  biogas: { name: 'Biogasanlage', plural: 'Biogasanlagen', goods: ['mais'] },
  brauerei: { name: 'Brauerei', plural: 'Brauereien', goods: ['gerste'] },
  baeckerei: { name: 'Bäckerei', plural: 'Bäckereien', goods: ['weizen'] },
  gaststaette: { name: 'Gaststätte', plural: 'Gaststätten', goods: ['bier', 'brot', 'saft'] },
  holzbetrieb: { name: 'Holzbetrieb', plural: 'Holzbetriebe', goods: ['holz'] },
  pferdehof: { name: 'Pferdehof', plural: 'Pferdehöfe', goods: ['heu'] },
  gemuesehof: { name: 'Gemüsehof', plural: 'Gemüsehöfe', goods: ['kartoffel'] },
  obsthof: { name: 'Obsthof', plural: 'Obsthöfe', goods: [] },
  getraenkemarkt: { name: 'Getränkemarkt', plural: 'Getränkemärkte', goods: ['saft'] },
  supermarkt: { name: 'Supermarkt', plural: 'Supermärkte', goods: ['saft', 'kartoffel', 'brot', 'bier', 'milch'] },
  viehzucht: { name: 'Viehzucht', plural: 'Viehzuchtbetriebe', goods: ['raps'] },
  metzger: { name: 'Metzger', plural: 'Metzger', goods: ['fleisch'] },
};
export const BUYER_KINDS = Object.keys(BUYERS) as BuyerKind[];

/** Kaufbare Betriebe: Kaufpreis und Verarbeitung. */
export type VerarbeiterKind = 'baeckerei' | 'brauerei' | 'viehzucht';
/** Biogasanlage: Mais wird zu Biogas (kWh je t), das ins Gasnetz eingespeist und vom Netzbetreiber bezahlt wird. */
export const BIOGAS = { price: 40000, kwhPerT: { mais: 1000 } as Partial<Record<GoodId, number>>, gasPricePerKwh: 0.3 };
/** products: t Produkt je t Eingang. */
export const VERARBEITUNG: Record<VerarbeiterKind, { price: number; input: GoodId; products: Partial<Record<GoodId, number>> }> = {
  baeckerei: { price: 150000, input: 'weizen', products: { brot: 1.3 } },
  brauerei: { price: 250000, input: 'gerste', products: { bier: 3 } },
  viehzucht: { price: 150000, input: 'raps', products: { milch: 1, fleisch: 0.08 } },
};
/** Betriebe, in denen Kunden täglich eine oder mehrere Waren aus dem Vorrat kaufen (Lagergrenze je Ware: capT). */
export interface Verkauf { price: number; capT: number; perDay: Partial<Record<GoodId, number>>; guestPricePerT: Partial<Record<GoodId, number>> }
export const GASTSTAETTE: Verkauf = {
  price: 40000,
  capT: 10,
  perDay: { bier: 0.1, brot: 0.08, saft: 0.02 },
  guestPricePerT: { bier: 600, brot: 800, saft: 5500 },
};
export const SUPERMARKT: Verkauf = {
  price: 500000,
  capT: 15,
  perDay: { saft: 0.03, kartoffel: 0.6, brot: 0.2, bier: 0.25, milch: 0.3 },
  guestPricePerT: { saft: 4500, kartoffel: 280, brot: 750, bier: 550, milch: 1000 },
};
export const GETRAENKEMARKT: Verkauf = { price: 40000, capT: 10, perDay: { saft: 0.05 }, guestPricePerT: { saft: 4500 } };
export const METZGER: Verkauf = { price: 60000, capT: 5, perDay: { fleisch: 0.04 }, guestPricePerT: { fleisch: 6000 } };
export type VerkaufKind = 'gaststaette' | 'supermarkt' | 'getraenkemarkt' | 'metzger';
export const VERKAUF: Record<VerkaufKind, Verkauf> = { gaststaette: GASTSTAETTE, supermarkt: SUPERMARKT, getraenkemarkt: GETRAENKEMARKT, metzger: METZGER };
/** Holzbetrieb: Aus dem angelieferten Holz wird je nach Betrieb Brennholz oder Möbel (t je t Holz), das Kunden gleich dort kaufen. */
export type HolzProdukt = 'brennholz' | 'moebel';
export const HOLZBETRIEB: { price: number; produkte: Record<HolzProdukt, { name: string; perT: number; pricePerT: number }> } = {
  price: 60000,
  produkte: {
    brennholz: { name: 'Brennholz', perT: 0.9, pricePerT: 125 },
    moebel: { name: 'Möbel', perT: 0.25, pricePerT: 450 },
  },
};
/** Im eigenen Pferdehof wird täglich Heu aus dem Vorrat verfüttert; die Reitstunden bringen je verfütterter Tonne Geld. */
export const PFERDEHOF = { price: 40000, capT: 30, perDayT: 0.1, pricePerT: 500 };
/** Im Hofladen des eigenen Gemüsehofs kaufen Kunden täglich Kartoffeln aus dem Vorrat. */
export const GEMUESEHOF = { price: 90000, capT: 40, perDayT: 0.4, pricePerT: 260 };
/**
 * Obsthof: In den Erntemonaten (0 = Januar) wird aus der Tagesernte jeden Tag Fruchtsaft. Bis capT wartet er auf den Lieferwagen;
 * was darüber hinausgeht, nach der Saison übrig ist oder laut Verteilung niemand annimmt, kaufen Kunden ab Hof (pricePerT).
 */
export type ObstSorte = 'aepfel' | 'kirschen' | 'blaubeeren';
export const OBSTHOF: { price: number; capT: number; pricePerT: number; sorten: Record<ObstSorte, { name: string; months: number[]; perDayT: number }> } = {
  price: 120000,
  capT: 8,
  pricePerT: 2000,
  sorten: {
    aepfel: { name: 'Äpfel', months: [8, 9, 10], perDayT: 0.22 },
    kirschen: { name: 'Kirschen', months: [5, 6], perDayT: 0.32 },
    blaubeeren: { name: 'Blaubeeren', months: [6, 7], perDayT: 0.34 },
  },
};
export const BETRIEB_PRICE: Record<BuyerKind, number> = {
  biogas: BIOGAS.price,
  baeckerei: VERARBEITUNG.baeckerei.price,
  brauerei: VERARBEITUNG.brauerei.price,
  gaststaette: GASTSTAETTE.price,
  holzbetrieb: HOLZBETRIEB.price,
  pferdehof: PFERDEHOF.price,
  gemuesehof: GEMUESEHOF.price,
  obsthof: OBSTHOF.price,
  getraenkemarkt: GETRAENKEMARKT.price,
  supermarkt: SUPERMARKT.price,
  viehzucht: VERARBEITUNG.viehzucht.price,
  metzger: METZGER.price,
};

/** Wiesen: yieldT ist das Heu je ha und Schnitt; es trocknet dryDays Tage auf der Wiese, bevor es ins Lager kommt. */
export const GRAS = { regrowDays: 60, mowMonths: [4, 5, 6, 7, 8], yieldT: 2.5, dryDays: 3 };
export const WALD = { youngAfterDays: 360, regrowDays: 1080, yieldT: 20 };

export type ActionId = 'saeen' | 'ernten' | 'roden' | 'haeckseln' | 'maehen' | 'abholzen' | 'transport';
export type MachineTypeId = 'traktor_saat' | 'maehdrescher' | 'roder' | 'haecksler' | 'traktor_maehwerk' | 'harvester' | 'lieferwagen';
export const MACHINES: Record<
  MachineTypeId,
  { name: string; price: number; actions: ActionId[]; haPerDay: number; roadSpeed: number; sprite: string; tank: number; fuelPerKm: number; loadT?: number }
> = {
  traktor_saat: { name: 'Traktor mit Sämaschine', price: 45000, actions: ['saeen'], haPerDay: 1.0, roadSpeed: 60, sprite: 'traktor_saat', tank: 80, fuelPerKm: 1.8 },
  maehdrescher: { name: 'Mähdrescher', price: 120000, actions: ['ernten'], haPerDay: 1.0, roadSpeed: 45, sprite: 'maehdrescher', tank: 220, fuelPerKm: 5 },
  roder: { name: 'Kartoffelroder', price: 35000, actions: ['roden'], haPerDay: 1.0, roadSpeed: 45, sprite: 'roder', tank: 180, fuelPerKm: 4 },
  haecksler: { name: 'Maishäcksler', price: 60000, actions: ['haeckseln'], haPerDay: 1.0, roadSpeed: 45, sprite: 'haecksler', tank: 200, fuelPerKm: 4.5 },
  traktor_maehwerk: { name: 'Traktor mit Mähwerk', price: 22000, actions: ['maehen'], haPerDay: 1.0, roadSpeed: 55, sprite: 'traktor_maehwerk', tank: 50, fuelPerKm: 1.2 },
  harvester: { name: 'Forst-Harvester', price: 35000, actions: ['abholzen'], haPerDay: 0.2, roadSpeed: 30, sprite: 'harvester', tank: 140, fuelPerKm: 3 },
  lieferwagen: { name: 'Lieferwagen', price: 55000, actions: ['transport'], haPerDay: 2.0, roadSpeed: 60, sprite: 'lieferwagen', tank: 120, fuelPerKm: 2.4, loadT: 12 },
};
/** Fahrzeug, das beim Kauf eines Betriebs dabei ist; ein Lieferwagen gehört dann fest zu diesem Betrieb. */
export const BETRIEB_FAHRZEUG: Partial<Record<BuyerKind, MachineTypeId>> = {
  baeckerei: 'lieferwagen', brauerei: 'lieferwagen', obsthof: 'lieferwagen', viehzucht: 'lieferwagen', gemuesehof: 'roder',
};
/** Kraftstoff: Verbrauch je km Fahrt (bei Feldarbeit ×FUEL_WORK_FACTOR), Preis, Dauer des Tankens in Echtzeit-Sekunden bei 1×. */
export const FUEL_WORK_FACTOR = 2;
export const FUEL_PRICE_PER_L = 1.8;
export const REFUEL_SECONDS = 3;
/** Tankstellen: Der Besitzer tankt dort zum Einkaufspreis; an jedem anderen Liter (Mitspieler, Autofahrer aus dem Ort) verdient er die Spanne zum Spritpreis. */
export const TANKSTELLE = { price: 80000, einkaufPerL: 1.2, kundenLPerDay: 120 };

export const MACHINE_IDS = Object.keys(MACHINES) as MachineTypeId[];

/** Ab dieser Menge einer Ware im Lager fährt ein Transporter los. */
export const MIN_AUTO_LOAD_T = 2;
export const BLOCKED_REPEAT_DAYS = 90; // so oft wird eine Sackgasse höchstens gemeldet

/** Arbeitsgeschwindigkeit im Feld in m/s (Echtzeit bei 1×). */
export function workSpeed(type: MachineTypeId): number {
  return (MACHINES[type].haPerDay * 10000) / DAY_SECONDS / LANE_SPACING;
}

/**
 * Energie: Solarfelder und Windkraft erzeugen Strom, der an den Netzbetreiber verkauft wird.
 * Die Leistung der Anlagen ist gegenüber der Wirklichkeit verkleinert (Spielgröße, siehe scripts/build-map.ts).
 */
export type EnergieKind = 'solar' | 'wind';
export const ENERGIE = {
  /** Preis, den der Netzbetreiber zahlt. */
  feedInPricePerKwh: 0.3,
  /** Kaufpreise: € je kW Spielleistung. */
  pricePerKw: { solar: 3000, wind: 6000 } as Record<EnergieKind, number>,
  /** Ertrag je kWp und Monat (Maisach, PVGIS-Referenz), Januar bis Dezember. */
  solarKwhPerKwpMonth: [48, 69, 105, 126, 130, 137, 140, 131, 112, 85, 52, 45],
  /** Auslastung der Windanlage je Monat. */
  windCapacityFactor: [0.3, 0.28, 0.26, 0.2, 0.16, 0.14, 0.13, 0.14, 0.17, 0.22, 0.27, 0.3],
  kindName: { solar: 'Solarfeld', wind: 'Windkraftwerk' } as Record<EnergieKind, string>,
};

/**
 * Mehrspieler: Geschwindigkeit (im Warteraum wählbar, `speed` ist der Vorgabewert), Spielerzahl, Zeit bis zum Ausscheiden, Takt von Simulation und Zustandsübertragung.
 * startFristMinutes: Wer im Warteraum andere so lange auf sein „Start“ warten lässt, verliert den Platz.
 */
export const MP = { maxPlayers: 10, idleMinutes: 30, startFristMinutes: 5, speed: 4, speeds: [4, 6, 8], snapshotMs: 250, tickMs: 100 } as const;

/** Chat: höchste Länge einer Nachricht; so viele Nachrichten behält der Server für die laufende Runde. */
export const CHAT = { maxLength: 300, keep: 100 };
