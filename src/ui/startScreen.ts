import { formatDate } from '../core/clock';
import { formatEuro, formatHa } from '../core/format';
import type { MapData } from '../core/mapTypes';
import type { GameState } from '../core/types';
import { button, el } from './dom';
import { helpContent } from './help';

export type StartChoice = { kind: 'weiter' } | { kind: 'neu'; hofId: string };

const NS = 'http://www.w3.org/2000/svg';
const svgNode = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

const pathOf = (pts: number[], close: boolean): string => {
  let d = '';
  for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : 'M'}${pts[i]!.toFixed(0)} ${pts[i + 1]!.toFixed(0)}`;
  return d + (close ? 'Z' : '');
};

function summary(state: GameState, map: MapData): string {
  let ha = 0;
  for (const [id, fs] of Object.entries(state.fields)) if (fs.owned) ha += map.fields.find((f) => f.id === id)?.areaHa ?? 0;
  return `${formatDate(state.day)} · ${formatEuro(Math.round(state.money))} · ${formatHa(ha)} ha`;
}

/** Startbildschirm: gespeichertes Spiel fortsetzen, neu beginnen oder die Anleitung lesen. */
export function showStartScreen(root: HTMLElement, saved: GameState | null, map: MapData): Promise<StartChoice> {
  return new Promise((resolve) => {
    root.replaceChildren();
    const screen = el('div', { id: 'start' });
    root.appendChild(screen);

    const showMenu = () => {
      const menu = el('div', { class: 'menu' });
      const confirmBox = el('div');
      const startNew = () => showHofs();
      if (saved) {
        menu.appendChild(button(el('span', {}, 'Weiterspielen', el('span', { class: 'detail' }, summary(saved, map))), () => resolve({ kind: 'weiter' }), { class: 'primary' }));
        menu.appendChild(button('Neues Spiel', () => {
          confirmBox.replaceChildren(el('div', { class: 'confirm' },
            'Dein gespeichertes Spiel geht dabei verloren. Wirklich von vorne anfangen?',
            el('div', { class: 'buttons' }, button('Ja, neu beginnen', startNew), button('Abbrechen', () => confirmBox.replaceChildren()))));
        }));
      } else {
        menu.appendChild(button('Spiel starten', startNew, { class: 'primary' }));
      }
      menu.appendChild(button('Anleitung', showHelp));
      screen.replaceChildren(el('div', { class: 'panel card' },
        el('img', { class: 'crest-big', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }),
        el('h1', {}, 'Maisacher Leben'),
        el('div', { class: 'sub' }, 'Wirtschaft in Maisach'),
        menu, confirmBox,
        el('div', { class: 'author' }, 'Von Fabian Janker')));
    };

    const showHelp = () => {
      screen.replaceChildren(el('div', { class: 'panel card helpcard' },
        el('div', { class: 'head' }, el('h2', {}, 'Anleitung'), button('Zurück', showMenu)),
        el('div', { class: 'scroll' }, helpContent())));
    };

    /** Hof wählen: Liste mit Startfeldern und Übersichtskarte der Gemeinde. */
    const showHofs = () => {
      let chosen = map.hoefe[0]!.id;
      const b = map.bounds;
      const svg = svgNode('svg', { viewBox: `${b.minX} ${b.minY} ${b.maxX - b.minX} ${b.maxY - b.minY}`, class: 'hofmap', role: 'img', 'aria-label': 'Karte der Höfe' });
      for (const ring of map.boundary) svg.appendChild(svgNode('path', { d: pathOf(ring, true), fill: '#f4ecd2', stroke: '#8a7550', 'stroke-width': 25 }));
      for (const r of map.roads) if (r.cls === 'major') svg.appendChild(svgNode('path', { d: pathOf(r.pts, false), fill: 'none', stroke: '#d9b865', 'stroke-width': 30, 'stroke-linejoin': 'round' }));
      const dots = new Map<string, SVGElement>();
      const rows = new Map<string, HTMLElement>();
      const names: SVGElement[] = [];
      const choose = (id: string) => {
        chosen = id;
        for (const [k, d] of dots) d.setAttribute('class', k === id ? 'dot sel' : 'dot');
        for (const [k, r] of rows) r.classList.toggle('sel', k === id);
        for (const n of names) n.setAttribute('visibility', n.dataset.id === id ? 'visible' : 'hidden');
        rows.get(id)?.scrollIntoView({ block: 'nearest' });
      };
      const th = map.townhall;
      const list = el('div', { class: 'hoflist' });
      for (const h of map.hoefe) {
        const ha = h.startFieldIds.map((id) => map.fields.find((f) => f.id === id)?.areaHa ?? 0);
        const km = Math.hypot(h.x - th.x, h.y - th.y) / 1000;
        const row = el('button', { type: 'button', class: 'hofopt', onclick: () => choose(h.id) },
          el('span', { class: 'name' }, `Hof in ${h.place}`),
          el('span', { class: 'detail' }, `Startfelder ${formatHa(ha[0]!)} und ${formatHa(ha[1]!)} ha · ${formatHa(km)} km zum Rathaus`));
        rows.set(h.id, row);
        list.appendChild(row);
        const dot = svgNode('circle', { cx: h.x, cy: h.y, r: 90, class: 'dot' });
        dot.addEventListener('click', () => choose(h.id));
        dots.set(h.id, dot);
        svg.appendChild(dot);
      }
      for (const h of map.hoefe) {
        const t = svgNode('text', { x: h.x, y: h.y - 150, 'text-anchor': 'middle', class: 'dotname', visibility: 'hidden' });
        t.dataset.id = h.id;
        t.textContent = h.place;
        names.push(t);
        svg.appendChild(t);
      }
      screen.replaceChildren(el('div', { class: 'panel card hofcard' },
        el('div', { class: 'head' }, el('h2', {}, 'Wähle deinen Hof'), button('Zurück', showMenu)),
        el('div', { class: 'sub' }, 'Jeder Ort hat einen Hof in der Nähe, mit zwei Äckern zum Start.'),
        el('div', { class: 'hofbody' }, list, svg),
        el('div', { class: 'menu' }, button('Hier starten', () => resolve({ kind: 'neu', hofId: chosen }), { class: 'primary' }))));
      choose(chosen);
    };

    showMenu();
  });
}
