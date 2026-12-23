import { CROP_IDS, GOOD_IDS, MACHINES, MACHINE_IDS } from '../src/config/balance';
import type { MapData } from '../src/core/mapTypes';
import type { ActionOp } from '../src/net/protocol';

type Check = (v: unknown) => boolean;

/** Nur diese Kennungen. Ohne die Prüfung träfe ein Name wie „__proto__“ beim Nachschlagen in Objekten etwas, das kein Eintrag ist. */
const eineVon = (ids: Iterable<string>): Check => {
  const set = new Set(ids);
  return (v) => typeof v === 'string' && set.has(v);
};
const oderNichts = (c: Check): Check => (v) => v === null || v === undefined || c(v);
const text: Check = (v) => typeof v === 'string';

/** Prüft die Argumente, die ein Client zu einer Aktion schickt; liefert die gültigen oder null. */
export function aktionsPruefer(map: MapData): (op: ActionOp, args: unknown[]) => unknown[] | null {
  const feld = eineVon(map.fields.map((f) => f.id));
  const betrieb = eineVon(map.abnehmer.map((b) => b.id));
  const kraftwerk = eineVon(map.kraftwerke.map((k) => k.id));
  const tankstelle = eineVon(map.stations.map((s) => s.id));
  const frucht = eineVon(CROP_IDS);
  const aufgabe = eineVon(Object.values(MACHINES).flatMap((m) => m.actions));
  const maschine = text; // wird nur mit den eigenen Maschinen verglichen
  const checks: Record<ActionOp, Check[]> = {
    leaseField: [feld],
    cancelLease: [feld],
    revokeCancellation: [feld],
    buySeed: [frucht, Number.isInteger],
    buyMachine: [eineVon(MACHINE_IDS)],
    buyBetrieb: [betrieb],
    setBetriebOpen: [betrieb, (v) => typeof v === 'boolean'],
    buyKraftwerk: [kraftwerk],
    buyTankstelle: [tankstelle],
    setTankwahl: [(v) => v === null || tankstelle(v)],
    setVerteilung: [eineVon(GOOD_IDS), (v) => typeof v === 'object' && v !== null], // die Ziele prüft der Store
    verteilungGesehen: [(v) => Array.isArray(v) && v.every(betrieb)],
    assignJob: [maschine, feld, oderNichts(frucht), oderNichts(aufgabe)],
    startTransport: [maschine],
    cancelJob: [maschine],
    assignMachine: [feld, aufgabe, (v) => v === null || maschine(v)],
    setAnbau: [feld, (v) => v === null || frucht(v)],
    setStandort: [maschine, (v) => v === null || betrieb(v)],
    markMailRead: [],
  };
  return (op, args) => (checks[op].every((c, i) => c(args[i])) ? args.slice(0, checks[op].length) : null);
}
