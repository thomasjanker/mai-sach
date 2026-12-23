import { MP, START_DAY, START_MONEY } from '../config/balance';
import { formatDate } from './clock';
import { newEnergie } from './energy';
import { newFieldState, ripeDay } from './fields';
import { hofOf } from './hof';
import type { MapData } from './mapTypes';
import { createMachine } from './sim';
import { emptyStock } from './stock';
import type { FieldState, GameState } from './types';

/** Besitz der Mitspieler, der dem neuen Spieler nicht mehr zusteht. */
export interface Taken { fields: ReadonlySet<string> }

export function createNewGame(
  map: MapData,
  hofId: string = map.hoefe[0]!.id,
  day: number = START_DAY,
  taken: Taken = { fields: new Set<string>() },
): GameState {
  const hof = hofOf(map, hofId);
  const [f1, f2] = hof.startFieldIds;
  const fields: Record<string, FieldState> = {};
  let welcomeWheat = '';
  if (!taken.fields.has(f1)) {
    const s1 = newFieldState(day);
    s1.crop = 'weizen';
    s1.sownAt = day - 180; // reif nach 180 Tagen
    fields[f1] = s1;
    const name1 = map.fields.find((f) => f.id === f1)?.name ?? 'Acker Nr. 1';
    welcomeWheat = `Dein Weizen auf ${name1} wird am ${formatDate(ripeDay(s1))} reif. `;
  }
  if (!taken.fields.has(f2)) fields[f2] = newFieldState(day);
  return {
    version: 1,
    hofId: hof.id,
    day,
    dayFrac: 0,
    speed: MP.speed,
    money: START_MONEY,
    totalRevenue: 0,
    ledger: {},
    betriebe: {},
    verteilung: {},
    guthaben: {},
    gemeindeZuletzt: {},
    verteilungOffen: [],
    energie: newEnergie(),
    tankstellen: [],
    tankwahl: null,
    overdrawnWarned: false,
    // Saatgut reicht für das zweite Startfeld, mindestens 5.
    seeds: { weizen: 0, gerste: Math.max(5, Math.ceil(map.fields.find((f) => f.id === f2)?.areaHa ?? 5)), raps: 0, mais: 0, kartoffel: 0 },
    fields,
    machines: [
      createMachine('traktor_saat', 'm1', 0, hof),
      createMachine('maehdrescher', 'm2', 1, hof),
      createMachine('lieferwagen', 'm3', 2, hof), // gratis zum Start
    ],
    storage: emptyStock(),
    nextMachineId: 4,
    mail: [
      {
        id: 1, day, read: false,
        text: `Willkommen auf deinem Hof in ${hof.place}! ${welcomeWheat}Gerste kannst du im März und April säen. Auf dem Hof steht ein Lieferwagen für dich bereit. Der Lieferwagen gehört zum Hof und fährt die Ernten: Mais, Heu, Gerste, Weizen, Raps und Kartoffeln aus dem Lager zu Biogasanlagen, Pferdehöfen, Brauerei, Bäckereien, Viehzuchtbetrieben, Gemüsehöfen und Supermärkten. Erst dort wird die Ernte bezahlt. Biogasanlagen, Pferdehöfe, Bäckereien, die Brauerei, Viehzuchtbetriebe, Metzger, Gaststätten, Holzbetriebe, Gemüsehöfe, Obsthöfe, Getränkemärkte, Supermärkte, Tankstellen und Kraftwerke kannst du kaufen: Dann verarbeitest du die Ware selbst und verdienst, wenn das fertige Produkt verkauft ist. Wie die Warenketten zusammenhängen, steht in der Anleitung (?).`,
      },
    ],
    nextMailId: 2,
    settings: { music: true, musicVolume: 0.35, sfx: true, machineSounds: true },
    camera: { x: hof.x, y: hof.y, zoom: 1.5 },
  };
}
