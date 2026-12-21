// Alle Spielwerte zentral. Nichts davon anderswo hartkodieren.
export const DAY_SECONDS = 10; // 1 Spieltag = 10 s Echtzeit bei 1×
export const DAYS_PER_MONTH = 30; // 12 Monate, Spieljahr = 360 Tage = 60 min
export const START_DAY = 60; // 1. März, Jahr 1
export const START_MONEY = 30000;
export const LANE_SPACING = 15; // m, Spurabstand bei Feldarbeit
export const LEASE_YEAR_DAYS = 360; // Pachtjahr = Spieljahr; Jahrespacht und Kündigungstermin
export const RENT_PER_HA_YEAR = { acker: 400, wiese: 250, wald: 150 };
export const DISPO_LIMIT = -20000; // Kontostand-Untergrenze für Saatgutkauf und Pachtzahlung
export const SELL_FACTOR = 0.5; // Maschinenverkauf zu 50 % des Kaufpreises
export const OVERRIPE_AFTER_DAYS = 60; // so lange nach Reife voller Ertrag
export const OVERRIPE_DECAY_DAYS = 60; // danach linearer Abfall über diese Dauer
export const OVERRIPE_MIN_FACTOR = 0.3; // Ertrag sinkt höchstens auf 30 %
export const HARVEST_REMINDER_DAYS = 50; // Erinnerung 10 Tage vor Beginn des Verlusts

export type CropId = 'weizen' | 'gerste' | 'raps' | 'mais';
/** pricePerT: nur für Früchte, die beim Ernten gleich verkauft werden (Raps); Lagerwaren (GOODS) werden erst beim Abnehmer bezahlt. */
export const CROPS: Record<
  CropId,
  { name: string; sowMonths: number[]; growDays: number; seedPricePerHa: number; yieldT: number; pricePerT?: number; ripeColor: string; planColor: string }
> = {
  weizen: { name: 'Weizen', sowMonths: [8, 9], growDays: 300, seedPricePerHa: 120, yieldT: 7.5, ripeColor: '#e2c25a', planColor: '#d9962b' },
  gerste: { name: 'Gerste', sowMonths: [2, 3], growDays: 120, seedPricePerHa: 100, yieldT: 6.5, ripeColor: '#ead57f', planColor: '#9ccb62' },
  raps: { name: 'Raps', sowMonths: [7, 8], growDays: 330, seedPricePerHa: 150, yieldT: 3.8, pricePerT: 450, ripeColor: '#f2e23a', planColor: '#f4d41c' },
  mais: { name: 'Mais', sowMonths: [3, 4], growDays: 150, seedPricePerHa: 200, yieldT: 10, ripeColor: '#5f8f3a', planColor: '#d4682d' },
}; // Monate 0-basiert (0 = Januar)
export const MONTHS_PER_YEAR = 12;
export const CROP_IDS = Object.keys(CROPS) as CropId[];

/** Lagerwaren: kommen beim Ernten ins Lager am Hof und werden erst beim passenden Abnehmer bezahlt (€ je t). */
export type GoodId = 'mais' | 'gerste' | 'weizen' | 'bier';
export type BuyerKind = 'biogas' | 'brauerei' | 'baeckerei' | 'gaststaette';
export const GOODS: Record<GoodId, { name: string; buyer: BuyerKind; pricePerT: number; color: string }> = {
  mais: { name: 'Mais', buyer: 'biogas', pricePerT: 200, color: '#f0cd5c' },
  gerste: { name: 'Gerste', buyer: 'brauerei', pricePerT: 240, color: '#ead57f' },
  weizen: { name: 'Weizen', buyer: 'baeckerei', pricePerT: 260, color: '#d9962b' },
  bier: { name: 'Bier', buyer: 'gaststaette', pricePerT: 450, color: '#e8a317' },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
/** Ernten, die ins Lager kommen (Mais, Gerste, Weizen); Bier entsteht erst in der Brauerei. */
export const isGood = (crop: CropId): crop is CropId & GoodId => crop in GOODS;
export const BUYERS: Record<BuyerKind, { name: string; plural: string; good: GoodId }> = {
  biogas: { name: 'Biogasanlage', plural: 'Biogasanlagen', good: 'mais' },
  brauerei: { name: 'Brauerei', plural: 'Brauereien', good: 'gerste' },
  baeckerei: { name: 'Bäckerei', plural: 'Bäckereien', good: 'weizen' },
  gaststaette: { name: 'Gaststätte', plural: 'Gaststätten', good: 'bier' },
};

/** Eigene Brauerei: Kaufpreis; geliefert Gerste wird dort zu Bier (t Bier je t Gerste), das der Kühllaster zu den Gaststätten fährt. */
export const BRAUEREI = { price: 250000, bierPerTGerste: 3 };
export const BUYER_KINDS = Object.keys(BUYERS) as BuyerKind[];

export const GRAS = { regrowDays: 60, mowMonths: [4, 5, 6, 7, 8], yieldT: 2.5, pricePerT: 150 };
export const WALD = { youngAfterDays: 360, regrowDays: 1080, yieldFm: 100, pricePerFm: 60 };

export type ActionId = 'saeen' | 'ernten' | 'maehen' | 'abholzen' | 'duengen' | 'transport';
export type MachineTypeId =
  | 'traktor_saat_klein'
  | 'traktor_saat_gross'
  | 'maehdrescher_klein'
  | 'maehdrescher_gross'
  | 'traktor_maehwerk_klein'
  | 'traktor_maehwerk'
  | 'harvester_klein'
  | 'harvester'
  | 'traktor_anhaenger'
  | 'kuehllaster';
export const MACHINES: Record<
  MachineTypeId,
  { name: string; price: number; actions: ActionId[]; haPerDay: number; roadSpeed: number; sprite: string; tank: number; fuelPerKm: number; loadT?: number; hauls?: GoodId[] }
> = {
  traktor_saat_klein: { name: 'Kleiner Traktor mit Sämaschine', price: 45000, actions: ['saeen'], haPerDay: 1.0, roadSpeed: 60, sprite: 'traktor_klein', tank: 80, fuelPerKm: 1.8 },
  traktor_saat_gross: { name: 'Großer Traktor mit Sämaschine', price: 140000, actions: ['saeen'], haPerDay: 3.0, roadSpeed: 50, sprite: 'traktor_gross', tank: 200, fuelPerKm: 4.5 },
  maehdrescher_klein: { name: 'Kleiner Mähdrescher', price: 120000, actions: ['ernten'], haPerDay: 1.0, roadSpeed: 45, sprite: 'maehdrescher_klein', tank: 220, fuelPerKm: 5 },
  maehdrescher_gross: { name: 'Großer Mähdrescher', price: 320000, actions: ['ernten'], haPerDay: 3.0, roadSpeed: 40, sprite: 'maehdrescher_gross', tank: 400, fuelPerKm: 9 },
  traktor_maehwerk_klein: { name: 'Kleiner Traktor mit Mähwerk', price: 22000, actions: ['maehen'], haPerDay: 1.0, roadSpeed: 55, sprite: 'traktor_maehwerk_klein', tank: 50, fuelPerKm: 1.2 },
  traktor_maehwerk: { name: 'Großer Traktor mit Mähwerk', price: 38000, actions: ['maehen'], haPerDay: 2.0, roadSpeed: 60, sprite: 'traktor_maehwerk', tank: 80, fuelPerKm: 1.8 },
  harvester_klein: { name: 'Kleiner Forst-Harvester', price: 110000, actions: ['abholzen'], haPerDay: 0.2, roadSpeed: 30, sprite: 'harvester_klein', tank: 140, fuelPerKm: 3 },
  harvester: { name: 'Großer Forst-Harvester', price: 210000, actions: ['abholzen'], haPerDay: 0.4, roadSpeed: 35, sprite: 'harvester', tank: 240, fuelPerKm: 5.5 },
  traktor_anhaenger: { name: 'Traktor mit Anhänger', price: 55000, actions: ['transport', 'duengen'], haPerDay: 2.0, roadSpeed: 50, sprite: 'traktor_anhaenger', tank: 100, fuelPerKm: 2.2, loadT: 12, hauls: ['mais', 'gerste', 'weizen'] },
  kuehllaster: { name: 'Kühllaster', price: 90000, actions: ['transport'], haPerDay: 2.0, roadSpeed: 70, sprite: 'kuehllaster', tank: 150, fuelPerKm: 2.8, loadT: 10, hauls: ['bier'] },
};
/** Kraftstoff: Verbrauch je km Fahrt (bei Feldarbeit ×FUEL_WORK_FACTOR), Preis, Dauer des Tankens in Echtzeit-Sekunden bei 1×. */
export const FUEL_WORK_FACTOR = 2;
export const FUEL_PRICE_PER_L = 1.8;
export const REFUEL_SECONDS = 3;

/** Dünger: Düngergabe je ha, Ertragsbonus, Gärrest-Abgabe der Biogasanlage (begrenzt je Anlieferung). */
export const FERT_PER_HA = 1; // t Dünger je ha
export const FERT_YIELD_BONUS = 1.25;
export const FERT_PER_T_MAIS = 0.5; // t Dünger je angelieferter t Mais
export const FERT_MAX_PER_DELIVERY = 5; // t Dünger höchstens je Anlieferung

export const MACHINE_IDS = Object.keys(MACHINES) as MachineTypeId[];

/** Arbeitsgeschwindigkeit im Feld in m/s (Echtzeit bei 1×). */
export function workSpeed(type: MachineTypeId): number {
  return (MACHINES[type].haPerDay * 10000) / DAY_SECONDS / LANE_SPACING;
}

/**
 * Energie: Solarfelder und Windkraft erzeugen Strom, Bäckereien und Brauerei brauchen ihn für Brot und Bier.
 * Fehlender Strom wird aus dem Netz zugekauft (kostet), Überschuss ins Netz eingespeist (bringt wenig).
 * Die Leistung der Anlagen ist gegenüber der Wirklichkeit verkleinert (Spielgröße, siehe scripts/build-map.ts).
 */
export type EnergieKind = 'solar' | 'wind';
export type EnergieBuyerKind = 'baeckerei' | 'brauerei';
export const ENERGIE = {
  /** Strombedarf je angelieferte Tonne (kWh). */
  kwhPerT: { baeckerei: 120, brauerei: 200 } as Record<EnergieBuyerKind, number>,
  gridPricePerKwh: 0.3,
  feedInPricePerKwh: 0.08,
  /** Verlust beim Einspeichern ins Stromlager. */
  storeLoss: 0.15,
  baseStoreKwh: 2000,
  moduleKwh: 5000,
  modulePrice: 30000,
  /** Strom, den ein Abnehmer direkt von den Kraftwerken zugeteilt bekommt, kann er bis zu dieser Menge vorhalten (ohne Verlust). */
  accountCapKwh: 3000,
  /** Kaufpreise: € je kW Spielleistung. */
  pricePerKw: { solar: 1500, wind: 12500 } as Record<EnergieKind, number>,
  /** Ertrag je kWp und Monat (Maisach, PVGIS-Referenz), Januar bis Dezember. */
  solarKwhPerKwpMonth: [48, 69, 105, 126, 130, 137, 140, 131, 112, 85, 52, 45],
  /** Auslastung der Windanlage je Monat. */
  windCapacityFactor: [0.3, 0.28, 0.26, 0.2, 0.16, 0.14, 0.13, 0.14, 0.17, 0.22, 0.27, 0.3],
  kindName: { solar: 'Solarfeld', wind: 'Windkraftwerk' } as Record<EnergieKind, string>,
};

/** Mehrspieler: feste Geschwindigkeit, Spielerzahl, Zeit bis zum Ausscheiden, Takt von Simulation und Zustandsübertragung. */
export const MP = { maxPlayers: 10, idleMinutes: 30, speed: 4, snapshotMs: 250, tickMs: 100 } as const;
