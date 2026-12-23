import { button, el } from './dom';
import { legalLinks } from './legal';

/** Fragt vor der Startseite nach dem Spiel-Passwort; `fehler` steht darüber, wenn es beim letzten Mal nicht ging. */
export function askPassword(root: HTMLElement, fehler: string | null): Promise<string> {
  return new Promise((resolve) => {
    const input = el('input', { type: 'password', class: 'namefield', autocomplete: 'current-password', 'aria-label': 'Spiel-Passwort' });
    const go = () => { if (input.value.trim()) resolve(input.value.trim()); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    root.replaceChildren(el('div', { id: 'start' },
      el('div', { class: 'panel card' },
        el('img', { class: 'crest-big', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }),
        el('h1', {}, 'Maisacher Leben'),
        el('div', { class: 'sub' }, 'Wirtschaft in Maisach'),
        fehler ? el('div', { class: 'err' }, fehler) : null,
        el('div', { class: 'menu' },
          el('label', { class: 'namerow' }, el('span', {}, 'Spiel-Passwort'), input),
          button('Weiter', go, { class: 'primary' })),
        el('div', { class: 'legal' }, 'Du kennst das Passwort nicht? Frag nach bei ', el('a', { href: 'mailto:info@maisacher-leben.de' }, 'info@maisacher-leben.de'), '.'),
        legalLinks())));
    input.focus();
  });
}
