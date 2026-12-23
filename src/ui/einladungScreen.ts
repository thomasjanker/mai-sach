import { einladungAus } from '../net/einladung';
import { button, el } from './dom';
import { legalLinks } from './legal';

/**
 * Steht statt der Startseite, wenn die Einladung fehlt oder (`ungueltig`) nicht gilt. Der Link lässt sich auch einfügen,
 * weil ein auf dem iPad zum Home-Bildschirm gelegtes Spiel einen eigenen Speicher hat und keine Links öffnen kann.
 */
export function showEinladungNoetig(root: HTMLElement, ungueltig: boolean): void {
  const fehler = el('div', { class: 'err' }, ungueltig ? 'Diese Einladung gilt nicht oder nicht mehr.' : '');
  const input = el('input', { type: 'text', class: 'namefield', autocomplete: 'off', 'aria-label': 'Einladungslink einfügen' });
  const go = () => {
    const code = einladungAus(input.value);
    if (code) location.hash = `einladung=${code}`; // lädt die Seite neu (hashchange)
    else fehler.textContent = 'Das ist kein Einladungslink.';
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  root.replaceChildren(el('div', { id: 'start' },
    el('div', { class: 'panel card' },
      el('img', { class: 'crest-big', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }),
      el('h1', {}, 'Maisacher Leben'),
      el('div', { class: 'sub' }, 'Wirtschaft in Maisach'),
      fehler,
      el('p', {}, 'Zum Spielen brauchst du einen Einladungslink, allein wie mit anderen. Öffne ihn einmal in diesem Browser, danach kommst du auch direkt über die Hauptseite ins Spiel.'),
      el('div', { class: 'menu' },
        el('label', { class: 'namerow' }, el('span', {}, 'Einladungslink einfügen'), input),
        button('Weiter', go, { class: 'primary' })),
      el('div', { class: 'legal' }, 'Du hast keinen Link? Schreib an ', el('a', { href: 'mailto:info@maisacher-leben.de' }, 'info@maisacher-leben.de'), '.'),
      legalLinks())));
  input.focus();
}
