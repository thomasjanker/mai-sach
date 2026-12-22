import { button, el } from './dom';

/** Fragt vor der Startseite nach dem Spiel-Passwort. */
export function askPassword(root: HTMLElement, wrong: boolean): Promise<string> {
  return new Promise((resolve) => {
    const input = el('input', { type: 'password', class: 'namefield', autocomplete: 'current-password', 'aria-label': 'Spiel-Passwort' });
    const go = () => { if (input.value.trim()) resolve(input.value.trim()); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    root.replaceChildren(el('div', { id: 'start' },
      el('div', { class: 'panel card' },
        el('img', { class: 'crest-big', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }),
        el('h1', {}, 'Maisacher Leben'),
        el('div', { class: 'sub' }, 'Wirtschaft in Maisach'),
        wrong ? el('div', { class: 'err' }, 'Das Passwort stimmt nicht') : null,
        el('div', { class: 'menu' },
          el('label', { class: 'namerow' }, el('span', {}, 'Spiel-Passwort'), input),
          button('Weiter', go, { class: 'primary' })))));
    input.focus();
  });
}
