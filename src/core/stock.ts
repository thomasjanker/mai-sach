import { GOOD_IDS, type GoodId } from '../config/balance';
import type { Stock } from './types';

export const emptyStock = (): Stock => ({
  mais: 0, heu: 0, gerste: 0, weizen: 0, raps: 0, kartoffel: 0, holz: 0, bier: 0, brot: 0, saft: 0, milch: 0, fleisch: 0,
});

export const stockTotal = (s: Stock): number => {
  let sum = 0;
  for (const g of GOOD_IDS) sum += s[g];
  return sum;
};

/** Die Ware an Bord (geladen wird immer nur eine Sorte). */
export const cargoGood = (s: Stock): GoodId | null => GOOD_IDS.find((g) => s[g] > 0) ?? null;
