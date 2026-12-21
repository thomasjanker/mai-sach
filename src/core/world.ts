import type { MachineTypeId } from '../config/balance';

export interface RivalMachine { id: string; type: MachineTypeId; x: number; y: number; heading: number }

export interface Score {
  vermoegen: number;
  geld: number;
  einnahmen: number;
  flaecheHa: number;
  maschinen: number;
  kraftwerke: number;
}

/** Ein anderer Spieler, wie ihn die Mitspieler sehen. */
export interface Rival {
  id: string;
  name: string;
  hofId: string;
  /** null: verbunden; sonst ganze Minuten seit der Trennung. */
  awayMinutes: number | null;
  machines: RivalMachine[];
  fields: string[];
  brauerei: boolean;
  plants: string[];
  score: Score;
}

/** Blick auf die Mitspieler: Besitz, den man selbst nicht pachten oder kaufen kann. */
export interface WorldLink {
  rivals(): readonly Rival[];
  fieldOwner(fieldId: string): Rival | null;
  brauereiOwner(): Rival | null;
  kraftwerkOwner(id: string): Rival | null;
}

export const NO_RIVALS: WorldLink = {
  rivals: () => [],
  fieldOwner: () => null,
  brauereiOwner: () => null,
  kraftwerkOwner: () => null,
};

/** Mitspieler auf dem Client, mit Nachschlagetabellen für Felder und Kraftwerke. */
export class RivalIndex implements WorldLink {
  private list: Rival[] = [];
  private byField = new Map<string, Rival>();
  private byPlant = new Map<string, Rival>();
  private brau: Rival | null = null;

  set(list: Rival[]): void {
    this.list = list;
    this.byField.clear();
    this.byPlant.clear();
    this.brau = null;
    for (const r of list) {
      for (const f of r.fields) this.byField.set(f, r);
      for (const p of r.plants) this.byPlant.set(p, r);
      if (r.brauerei) this.brau = r;
    }
  }
  rivals(): readonly Rival[] { return this.list; }
  fieldOwner(fieldId: string): Rival | null { return this.byField.get(fieldId) ?? null; }
  brauereiOwner(): Rival | null { return this.brau; }
  kraftwerkOwner(id: string): Rival | null { return this.byPlant.get(id) ?? null; }
}
