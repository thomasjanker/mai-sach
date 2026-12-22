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
