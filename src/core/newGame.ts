import { START_DAY, START_MONEY } from '../config/balance';
import { newEnergie } from './energy';
import { newFieldState } from './fields';
import { hofOf } from './hof';
import type { MapData } from './mapTypes';
import { createMachine } from './sim';
import { emptyStock } from './stock';
import type { GameState } from './types';

export function createNewGame(map: MapData, hofId: string = map.hoefe[0]!.id): GameState {
  const hof = hofOf(map, hofId);
  const [f1, f2] = hof.startFieldIds;
  const s1 = newFieldState(START_DAY);
  s1.crop = 'weizen';
  s1.sownAt = -120; // reif am 1. Juli (Tag 180)
  const s2 = newFieldState(START_DAY);
  const name1 = map.fields.find((f) => f.id === f1)?.name ?? 'Acker Nr. 1';
  return {
    version: 1,
    hofId: hof.id,
    day: START_DAY,
    dayFrac: 0,
    speed: 1,
    money: START_MONEY,
    totalRevenue: 0,
    ledger: {},
    brauerei: { owned: false },
    energie: newEnergie(map, hof),
    overdrawnWarned: false,
    seeds: { weizen: 0, gerste: 5, raps: 0, mais: 0 },
    fields: { [f1]: s1, [f2]: s2 },
    machines: [
      createMachine('traktor_saat_klein', 'm1', 0, hof, map.abnehmer),
      createMachine('maehdrescher_klein', 'm2', 1, hof, map.abnehmer),
      createMachine('traktor_anhaenger', 'm3', 2, hof, map.abnehmer), // gratis zum Start
    ],
    storage: emptyStock(),
    nextMachineId: 4,
    mail: [
      {
        id: 1, day: START_DAY, read: false,
        text: `Willkommen auf deinem Hof in ${hof.place}! Dein Weizen auf ${name1} wird im Juli reif. Gerste kannst du im März und April säen. Auf dem Hof steht ein Traktor mit Anhänger für dich bereit: Er fährt Weizen, Gerste und Mais aus dem Lager zu Bäckerei, Brauerei und Biogasanlage: Erst dort wird die Ernte bezahlt. Bäckerei und Brauerei brauchen Strom: Dein Solarfeld in der Energie-Ansicht (links oben umschalten) liefert ihn, fehlender Strom kommt teuer aus dem Netz.`,
      },
    ],
    nextMailId: 2,
    settings: { music: true, musicVolume: 0.35, sfx: true, machineSounds: true },
    camera: { x: hof.x, y: hof.y, zoom: 1.5 },
  };
}
