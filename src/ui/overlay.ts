import { button, el } from './dom';

/** Sperrt die Oberfläche mit einem Hinweis, wahlweise mit einem Knopf. */
export function showOverlay(content: string | Node, action?: { label: string; run: () => void }): HTMLElement {
  const overlay = el('div', { id: 'netstate' }, el('div', { class: 'panel card' }, el('div', {}, content), action ? button(action.label, action.run, { class: 'primary' }) : null));
  (document.getElementById('ui') ?? document.body).appendChild(overlay);
  return overlay;
}
