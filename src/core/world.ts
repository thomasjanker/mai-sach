import type { GoodId, MachineTypeId } from '../config/balance';

export interface RivalMachine { id: string; type: MachineTypeId; x: number; y: number; heading: number }

export interface Score {
  vermoegen: number;
  geld: number;
  einnahmen: number;
  flaecheHa: number;
  maschinen: number;
  kraftwerke: number;
  betriebe: number;
}

/** Betrieb eines Mitspielers: ob er Lieferungen und Strom annimmt, und sein Lager. */
export interface RivalBetrieb { id: string; open: boolean; stock: Partial<Record<GoodId, number>> }

export type DeliveryOutcome = { ok: true; paid: number; owner: string } | { ok: false; reason: string };

/** Ein anderer Spieler, wie ihn die Mitspieler sehen. */
export interface Rival {
  id: string;
  name: string;
  hofId: string;
  /** null: verbunden; sonst ganze Minuten seit der Trennung. */
  awayMinutes: number | null;
  machines: RivalMachine[];
  fields: string[];
  betriebe: RivalBetrieb[];
  plants: string[];
  score: Score;
}

/** Blick auf die Mitspieler: Besitz, den man selbst nicht pachten oder kaufen kann. */
export interface WorldLink {
  rivals(): readonly Rival[];
  fieldOwner(fieldId: string): Rival | null;
  betriebOwner(abnehmerId: string): Rival | null;
  /** Lieferung an den Betrieb eines Mitspielers: er zahlt den Festpreis und verarbeitet die Ware. null = gehört keinem Mitspieler. Nur auf dem Server wirksam. */
  deliver(abnehmerId: string, good: GoodId, tonnes: number): DeliveryOutcome | null;
  /** Strom an den Betrieb eines Mitspielers; liefert die angenommenen kWh. Nur auf dem Server wirksam. */
  sellPower(abnehmerId: string, kwh: number): number;
  kraftwerkOwner(id: string): Rival | null;
}

export const NO_RIVALS: WorldLink = {
  rivals: () => [],
  fieldOwner: () => null,
  betriebOwner: () => null,
  deliver: () => null,
  sellPower: () => 0,
  kraftwerkOwner: () => null,
};

/** Mitspieler auf dem Client, mit Nachschlagetabellen für Felder, Kraftwerke und Betriebe. */
export class RivalIndex implements WorldLink {
  private list: Rival[] = [];
  private byField = new Map<string, Rival>();
  private byPlant = new Map<string, Rival>();
  private byBetrieb = new Map<string, Rival>();

  set(list: Rival[]): void {
    this.list = list;
    this.byField.clear();
    this.byPlant.clear();
    this.byBetrieb.clear();
    for (const r of list) {
      for (const f of r.fields) this.byField.set(f, r);
      for (const p of r.plants) this.byPlant.set(p, r);
      for (const b of r.betriebe) this.byBetrieb.set(b.id, r);
    }
  }
  rivals(): readonly Rival[] { return this.list; }
  fieldOwner(fieldId: string): Rival | null { return this.byField.get(fieldId) ?? null; }
  betriebOwner(abnehmerId: string): Rival | null { return this.byBetrieb.get(abnehmerId) ?? null; }
  // Der Client rechnet keine Simulation: Lieferungen und Stromverkauf laufen nur auf dem Server.
  deliver(): null { return null; }
  sellPower(): number { return 0; }
  kraftwerkOwner(id: string): Rival | null { return this.byPlant.get(id) ?? null; }
}
