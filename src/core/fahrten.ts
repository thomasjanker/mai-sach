// Flüssige Anzeige der Fahrzeuge: Der Server schickt die gefahrenen Wege mit Zeitstempeln,
// hier werden sie mit kleiner Verzögerung gleichmäßig abgespielt.
import type { GameState } from './types';
import type { Rival } from './world';

/** So weit läuft die Anzeige dem Server hinterher, damit immer schon der nächste Punkt da ist. */
export const PUFFER_MS = 400;
/** Ältere Punkte werden nicht mehr gebraucht; größere Zeitsprünge setzen die Anzeige neu auf. */
const BEHALTEN_MS = 2000;

/** Angezeigte Position (Ausrichtung h, abgearbeitete Feldstrecke w). */
export interface Lage { x: number; y: number; h: number; w: number }
interface Punkt { t: number; x: number; y: number; w: number }
export interface FahrtenStand { zeit: number; wege: Record<string, number[]>; you: Pick<GameState, 'machines'>; rivals: Rival[] }

export class Fahrten {
  /** Angezeigte Position je Maschine (eigene unter ihrer Kennung, fremde unter „Spieler/Maschine“). */
  readonly lage = new Map<string, Lage>();
  private spuren = new Map<string, Punkt[]>();
  private zeit: number | null = null;
  private seitMs = 0;
  /** Abspielzeitpunkt in Server-Millisekunden. */
  private kopf = 0;

  receive(msg: FahrtenStand): void {
    let vorher = this.zeit;
    if (vorher === null || msg.zeit < vorher || msg.zeit > vorher + BEHALTEN_MS) {
      this.spuren.clear();
      this.kopf = msg.zeit - PUFFER_MS;
      vorher = null;
    }
    const da = new Set<string>();
    const nimm = (key: string, m: { x: number; y: number; heading: number }, w: number): void => {
      da.add(key);
      const weg = msg.wege[key];
      let spur = this.spuren.get(key);
      if (spur && weg) {
        // stand die Maschine, fährt sie erst ab jetzt los und kriecht nicht seit dem letzten Punkt
        const letzter = spur[spur.length - 1]!;
        if (vorher !== null && letzter.t < vorher) spur.push({ ...letzter, t: vorher });
      }
      if (!spur) this.spuren.set(key, (spur = []));
      if (weg) {
        for (let i = 0; i < weg.length; i += 4) {
          if (spur.length && weg[i]! <= spur[spur.length - 1]!.t) continue;
          spur.push({ t: weg[i]!, x: weg[i + 1]!, y: weg[i + 2]!, w: weg[i + 3]! });
        }
      }
      if (!spur.length) spur.push({ t: msg.zeit, x: m.x, y: m.y, w });
      let alt = 0;
      while (alt < spur.length - 1 && spur[alt + 1]!.t < msg.zeit - BEHALTEN_MS) alt++;
      if (alt) spur.splice(0, alt);
      if (!this.lage.has(key)) this.lage.set(key, { x: spur[0]!.x, y: spur[0]!.y, h: m.heading, w: spur[0]!.w });
    };
    for (const m of msg.you.machines) nimm(m.id, m, m.job?.workDone ?? 0);
    for (const r of msg.rivals) for (const m of r.machines) nimm(`${r.id}/${m.id}`, m, 0);
    for (const key of this.lage.keys()) {
      if (!da.has(key)) {
        this.lage.delete(key);
        this.spuren.delete(key);
      }
    }
    this.zeit = msg.zeit;
    this.seitMs = 0;
  }

  update(dt: number): void {
    if (this.zeit === null) return;
    this.seitMs += dt * 1000;
    this.kopf += dt * 1000;
    // sanft an die Serverzeit angleichen, nur große Abweichungen sofort
    const fehler = this.zeit + this.seitMs - PUFFER_MS - this.kopf;
    this.kopf += Math.abs(fehler) > 1000 ? fehler : fehler * Math.min(1, 0.5 * dt);
    const dreh = 1 - Math.exp(-12 * dt);
    for (const [key, spur] of this.spuren) {
      const l = this.lage.get(key)!;
      let i = spur.length;
      while (i > 0 && spur[i - 1]!.t > this.kopf) i--;
      if (i === 0 || i === spur.length) {
        const p = spur[i === 0 ? 0 : i - 1]!;
        l.x = p.x;
        l.y = p.y;
        l.w = p.w;
        continue;
      }
      const a = spur[i - 1]!, b = spur[i]!;
      const f = (this.kopf - a.t) / (b.t - a.t);
      const dx = b.x - a.x, dy = b.y - a.y;
      l.x = a.x + dx * f;
      l.y = a.y + dy * f;
      l.w = b.w < a.w ? b.w : a.w + (b.w - a.w) * f; // neuer Auftrag beginnt wieder bei 0
      if (dx * dx + dy * dy > 0.0001) {
        const dh = Math.atan2(dy, dx) - l.h;
        l.h += Math.atan2(Math.sin(dh), Math.cos(dh)) * dreh;
      }
    }
  }
}
