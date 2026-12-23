import { svgNode } from './dom';

/** Gezeichnete Symbole (24×24, nur Linien) für die eingeklappten Menüs, den Chat und die Startseite. */
const PATHS = {
  hof: 'M3 21V10l9-6 9 6v11H3z M9 21v-7h6v7 M9 14l6 7 M15 14l-6 7',
  verwaltung: 'M3 9l9-6 9 6H3z M5 9v9 M10 9v9 M14 9v9 M19 9v9 M3 18h18v3H3v-3z',
  energie: 'M13 2L4 14h7l-1 8 10-13h-7l0-7z',
  statistik: 'M3 21h18 M5 21v-7h3v7 M10.500 21V5h3v16 M16 21V10h3v11',
  auswertung: 'M7 3h10v6a5 5 0 0 1-10 0V3z M7 5H4c0 3 1 5 3.500 5.500 M17 5h3c0 3-1 5-3.500 5.500 M12 14v4 M9 18h6v3H9v-3z',
  post: 'M3 6h18v13H3V6z M3 7l9 7 9-7',
  chat: 'M3 4h18v12H11l-5 5v-5H3V4z M7 8h10 M7 12h6',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 11v6 M12 7.500v0.500',
  karte: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z M9 4v14 M15 6v14',
  pause: 'M8 5v14 M16 5v14',
};
export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = svgNode('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' });
  svg.appendChild(svgNode('path', { d: PATHS[name] }));
  return svg;
}
