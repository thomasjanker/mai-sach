import { CROPS, MONTHS_PER_YEAR, type CropId } from '../config/balance';
import { monthName } from '../core/clock';
import { occupancy } from '../core/plan';

const NS = 'http://www.w3.org/2000/svg';
const SIZE = 210;
const C = SIZE / 2;
const R_OUT = 72;
const R_LABEL = 96;

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

const point = (month: number, r: number, frac = 0.5): [number, number] => {
  const a = ((month + frac) / MONTHS_PER_YEAR) * Math.PI * 2 - Math.PI / 2;
  return [C + Math.cos(a) * r, C + Math.sin(a) * r];
};

/**
 * Kuchendiagramm des Anbauplans: zwölf Monate im Uhrzeigersinn, Januar oben.
 * Ein geplanter Aussaatmonat (kräftige Farbe, Anfangsbuchstabe der Frucht) belegt das Feld gleich bis zum Erntemonat (E);
 * freie Monate sind hell und können jederzeit verplant werden.
 */
export function planPie(
  plan: (CropId | null)[], year: number, currentMonth: number | null, selected: number | null, onPick: (month: number) => void,
): SVGSVGElement {
  const svg = node('svg', { viewBox: `0 0 ${SIZE} ${SIZE}`, class: 'pie', role: 'img', 'aria-label': 'Anbauplan nach Monaten' });
  const occ = occupancy(plan);
  const base = year * MONTHS_PER_YEAR;
  for (let m = 0; m < MONTHS_PER_YEAR; m++) {
    const o = occ[base + m] ?? null;
    const sowing = !!plan[base + m];
    const [x0, y0] = point(m, R_OUT, 0);
    const [x1, y1] = point(m, R_OUT, 1);
    const slice = node('path', {
      d: `M ${C} ${C} L ${x0} ${y0} A ${R_OUT} ${R_OUT} 0 0 1 ${x1} ${y1} Z`,
      fill: o ? CROPS[o.crop].planColor : '#f1e8cc',
      'fill-opacity': o && !sowing ? 0.55 : 1,
      stroke: '#4a3b28', 'stroke-width': 1.5, 'stroke-linejoin': 'round', class: 'slice' + (selected === m ? ' sel' : ''),
    });
    slice.addEventListener('click', () => onPick(m));
    const title = node('title', {});
    title.textContent = !o ? `${monthName(m)}: frei`
      : sowing ? `${monthName(m)}: ${CROPS[o.crop].name} säen`
      : `${monthName(m)}: ${CROPS[o.crop].name} wächst${o.harvest ? ', Ernte' : ''}`;
    slice.appendChild(title);
    svg.appendChild(slice);

    const mark = sowing ? CROPS[plan[base + m]!].name[0]! : o?.harvest ? 'E' : '';
    if (mark) {
      const [tx, ty] = point(m, R_OUT * 0.62);
      const t = node('text', { x: tx, y: ty, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: sowing ? 'crop' : 'crop harvest' });
      t.textContent = mark;
      svg.appendChild(t);
    }
    const [lx, ly] = point(m, R_LABEL);
    const label = node('text', { x: lx, y: ly, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'month' + (m === currentMonth ? ' now' : '') });
    label.textContent = monthName(m).slice(0, 1);
    svg.appendChild(label);
  }
  // Markierung des aktuellen Monats (nur im laufenden Planjahr)
  if (currentMonth !== null) {
    const [mx, my] = point(currentMonth, R_OUT + 2);
    const [bx, by] = point(currentMonth, R_OUT + 8);
    svg.appendChild(node('line', { x1: mx, y1: my, x2: bx, y2: by, stroke: '#b8322a', 'stroke-width': 3, 'stroke-linecap': 'round' }));
  }
  // selected slice outline last so it is not covered by neighbours
  if (selected !== null) {
    const [x0, y0] = point(selected, R_OUT, 0);
    const [x1, y1] = point(selected, R_OUT, 1);
    svg.appendChild(node('path', {
      d: `M ${C} ${C} L ${x0} ${y0} A ${R_OUT} ${R_OUT} 0 0 1 ${x1} ${y1} Z`,
      fill: 'none', stroke: '#b8322a', 'stroke-width': 3, 'stroke-linejoin': 'round', 'pointer-events': 'none',
    }));
  }
  return svg;
}
