import { GOOD_IDS, type GoodId } from '../config/balance';
import type { Stock } from './types';

export const emptyStock = (): Stock => ({ mais: 0, gerste: 0, weizen: 0, bier: 0, duenger: 0 });

export const stockTotal = (s: Stock): number => s.mais + s.gerste + s.weizen + s.bier + s.duenger;

/** Die Ware an Bord (der Anhänger lädt immer nur eine Sorte). */
export const cargoGood = (s: Stock): GoodId | null => GOOD_IDS.find((g) => s[g] > 0) ?? null;
