import { MACHINES, START_DAY, START_MONEY } from '../config/balance';
import { newFieldState } from './fields';
import type { MapData } from './mapTypes';
import { parkPosition } from './sim';
import type { GameState } from './types';

export function createNewGame(map: MapData): GameState {
  const [f1, f2] = map.startFieldIds;
  const s1 = newFieldState(START_DAY);
  s1.crop = 'weizen';
  s1.sownAt = -120; // reif am 1. Juli (Tag 180)
  const s2 = newFieldState(START_DAY);
  const name1 = map.fields.find((f) => f.id === f1)?.name ?? 'Acker Nr. 1';
  const [p0x, p0y] = parkPosition(map.hof, 0);
  const [p1x, p1y] = parkPosition(map.hof, 1);
  return {
    version: 1,
    day: START_DAY,
    dayFrac: 0,
    speed: 1,
    money: START_MONEY,
    totalRevenue: 0,
    overdrawnWarned: false,
    seeds: { weizen: 0, gerste: 5, raps: 0, mais: 0 },
    fields: { [f1]: s1, [f2]: s2 },
    machines: [
      { id: 'm1', type: 'traktor_saat_klein', x: p0x, y: p0y, heading: 0, status: 'bereit', job: null, path: [], parkSlot: 0, fuel: MACHINES.traktor_saat_klein.tank, tankStop: null, tankLeft: 0 },
      { id: 'm2', type: 'maehdrescher_klein', x: p1x, y: p1y, heading: 0, status: 'bereit', job: null, path: [], parkSlot: 1, fuel: MACHINES.maehdrescher_klein.tank, tankStop: null, tankLeft: 0 },
    ],
    nextMachineId: 3,
    mail: [
      {
        id: 1, day: START_DAY, read: false,
        text: `Willkommen auf deinem Hof in Maisach! Dein Weizen auf ${name1} wird im Juli reif. Gerste kannst du im März und April säen.`,
      },
    ],
    nextMailId: 2,
    settings: { music: true, musicVolume: 0.35, sfx: true, machineSounds: true },
    camera: { x: map.hof.x, y: map.hof.y, zoom: 1.5 },
  };
}
