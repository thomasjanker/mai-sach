import { DAY_SECONDS, MP } from '../config/balance';
import type { MapData } from '../core/mapTypes';
import type { LobbyMsg } from '../net/protocol';
import { button, el } from './dom';
import { helpContent } from './help';
import { legalLinks } from './legal';

const zahl = (v: number): string => v.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/**
 * Warteraum: alle, die mitspielen wollen, live aufgelistet. Die Runde beginnt, sobald jeder „Start“ gedrückt hat;
 * dann wird das Versprechen eingelöst.
 */
export function showWaitingRoom(
  root: HTMLElement,
  map: MapData,
  lobby: () => LobbyMsg,
  onLobby: (fn: () => void) => () => void,
  actions: { setReady(ready: boolean): void; setSpeed(speed: number): void; leave(): void },
): Promise<void> {
  return new Promise((resolve) => {
    root.replaceChildren();
    const screen = el('div', { id: 'start' });
    root.appendChild(screen);
    let view: 'room' | 'help' = 'room';

    const showRoom = () => {
      view = 'room';
      const l = lobby();
      const me = l.resume;
      const ready = l.players.filter((p) => p.ready).length;
      const rows = l.players.map((p) => el('tr', {},
        el('td', {}, p.name === me?.name ? el('b', {}, p.name) : p.name),
        el('td', {}, `Hof in ${map.hoefe.find((h) => h.id === p.hofId)?.place ?? p.hofId}`),
        el('td', {}, `${p.ready ? 'bereit ✓' : 'wartet'}${p.online ? '' : ' (getrennt)'}`)));
      const speedButtons = MP.speeds.map((s) => {
        const b = button(`${s}×`, () => actions.setSpeed(s), { class: s === l.speed ? 'primary' : '' });
        b.setAttribute('aria-pressed', String(s === l.speed));
        return b;
      });
      screen.replaceChildren(el('div', { class: 'panel card' },
        el('h1', {}, 'Warteraum'),
        el('div', { class: 'sub' }, 'Es geht los, sobald alle auf „Start“ gedrückt haben.'),
        el('table', { class: 'lobbylist' }, ...rows),
        el('div', { class: 'muted' }, `${ready} von ${l.players.length} bereit`),
        ready && !me?.ready ? el('div', { class: 'muted' }, `Die anderen warten auf dich. Wer ${MP.startFristMinutes} Minuten nicht „Start“ drückt, verliert seinen Platz.`) : null,
        el('div', { class: 'speedrow' }, 'Geschwindigkeit:', ...speedButtons),
        el('div', { class: 'muted speedinfo' },
          `Ein Spieltag dauert ${zahl(DAY_SECONDS / l.speed)} Sekunden, ein Spieljahr ${zahl(60 / l.speed)} Minuten. Jeder kann das ändern, bis die Runde beginnt.`),
        el('div', { class: 'menu' },
          ...(me?.ready
            ? [el('div', {}, 'Du bist bereit.'), button('Doch noch nicht', () => actions.setReady(false))]
            : [button('Start', () => actions.setReady(true), { class: 'primary' })]),
          button('Anleitung', showHelp),
          button('Spiel verlassen', () => {
            if (confirm('Wirklich aus dem Warteraum gehen? Dein Hof wird wieder frei.')) actions.leave();
          })),
        legalLinks()));
    };

    const showHelp = () => {
      view = 'help';
      screen.replaceChildren(el('div', { class: 'panel card helpcard' },
        el('div', { class: 'head' }, el('h2', {}, 'Anleitung'), button('Zurück', showRoom)),
        el('div', { class: 'scroll' }, helpContent())));
    };

    const update = () => {
      if (lobby().phase === 'laeuft') {
        off();
        resolve();
      } else if (view === 'room') showRoom();
    };
    const off = onLobby(update);
    update();
  });
}
