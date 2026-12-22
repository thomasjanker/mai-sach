import { GOOD_IDS, type GoodId } from '../config/balance';
import type { Stock } from './types';

export const emptyStock = (): Stock => ({ mais: 0, gras: 0, gerste: 0, weizen: 0, holz: 0, bier: 0, brot: 0 });

export const stockTotal = (s: Stock): number => {
  let sum = 0;
  for (const g of GOOD_IDS) sum += s[g];
  return sum;
};

/** Die Ware an Bord (der Anhänger lädt immer nur eine Sorte). */
export const cargoGood = (s: Stock): GoodId | null => GOOD_IDS.find((g) => s[g] > 0) ?? null;
