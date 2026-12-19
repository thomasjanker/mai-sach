import { formatDate } from '../core/clock';
import { formatEuro, formatHa } from '../core/format';
import type { MapData } from '../core/mapTypes';
import type { GameState } from '../core/types';
import { button, el } from './dom';
import { helpContent } from './help';

export type StartChoice = 'weiter' | 'neu';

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
      const startNew = () => resolve('neu');
      if (saved) {
        menu.appendChild(button(el('span', {}, 'Weiterspielen', el('span', { class: 'detail' }, summary(saved, map))), () => resolve('weiter'), { class: 'primary' }));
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
        el('h1', {}, 'Mai-Sach'),
        el('div', { class: 'sub' }, 'Landwirtschaftssimulator rund um Maisach'),
        menu, confirmBox));
    };

    const showHelp = () => {
      screen.replaceChildren(el('div', { class: 'panel card helpcard' },
        el('div', { class: 'head' }, el('h2', {}, 'Anleitung'), button('Zurück', showMenu)),
        el('div', { class: 'scroll' }, helpContent())));
    };

    showMenu();
  });
}
