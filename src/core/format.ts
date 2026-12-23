import { BUYERS, BUYER_KINDS, type BuyerKind, type GoodId } from '../config/balance';

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const formatEuro = (v: number): string => eur.format(Math.round(v));

const num1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatHa = (v: number): string => num1.format(v);

const num2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatHa2 = (v: number): string => num2.format(v);

/** Preis je Liter, z. B. „1,80 €“. */
export const formatEuroL = (v: number): string => `${num2.format(v)} €`;

const num0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
export const formatKwh = (v: number): string => `${num0.format(Math.round(v))} kWh`;

/** „Mais, Heu und Gerste“ */
export const aufzaehlung = (list: string[]): string => (list.length > 1 ? `${list.slice(0, -1).join(', ')} und ${list.at(-1)}` : list[0] ?? '');

/** Wer diese Ware annimmt, z. B. „Gaststätten und Supermärkte“; mit `unter` nur die Arten, die darin vorkommen. */
export const abnehmerArten = (good: GoodId, unter?: { kind: BuyerKind }[]): string =>
  aufzaehlung(BUYER_KINDS.filter((k) => BUYERS[k].goods.includes(good) && (!unter || unter.some((b) => b.kind === k))).map((k) => BUYERS[k].plural));

/** Wohin man diese Waren bringt, im Dativ: „zu …“ „Gaststätten und Supermärkten“. */
export const abnehmerDativ = (goods: GoodId[]): string =>
  aufzaehlung(BUYER_KINDS.filter((k) => goods.some((g) => BUYERS[k].goods.includes(g))).map((k) => BUYERS[k].plural.replace(/([^ns])$/, '$1n')));
