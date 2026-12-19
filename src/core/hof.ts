import type { HofDef, MapData } from './mapTypes';

/** Der Hof eines Spiels; unbekannte Kennung (Karte neu gebaut) fällt auf den ersten Hof zurück. */
export const hofOf = (map: Pick<MapData, 'hoefe'>, id: string): HofDef => map.hoefe.find((h) => h.id === id) ?? map.hoefe[0]!;
