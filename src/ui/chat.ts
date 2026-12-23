// Textchat aller Mitspieler: Symbol unten rechts, im Warteraum und im Spiel.
import { CHAT } from '../config/balance';
import type { Connection } from '../net/client';
import { savePrefs, type Prefs } from '../net/prefs';
import type { ChatLine } from '../net/protocol';
import { button, el } from './dom';
import { icon } from './icons';

export interface Chat {
  /** Offen in den Startbildschirm setzen. */
  dock(slot: HTMLElement): void;
  /** Zurück zum Symbol unten rechts. */
  undock(): void;
  /** Ganz entfernen: Im Einzelspieler gibt es niemanden zum Schreiben. */
  remove(): void;
}

/** Hängt den Chat an `root`; das Symbol erscheint, sobald der Server den bisherigen Verlauf schickt. */
export function createChat(conn: Connection, root: HTMLElement, prefs: Prefs): Chat {
  let you = '';
  /** Zeit der neuesten Nachricht eines Mitspielers: daran hängt das Blinken. */
  let fremdBis = 0;
  let bis = 0;
  let docked = false;

  const lines = el('div', { class: 'lines' });
  const input = el('input', { type: 'text', maxlength: CHAT.maxLength, placeholder: 'Nachricht …', autocomplete: 'off', 'aria-label': 'Nachricht' });
  const form = el('form', {}, input, el('button', { type: 'submit' }, 'Senden'));
  const box = el('div', { id: 'chatbox', class: 'panel' },
    el('div', { class: 'head' }, el('h3', {}, 'Chat'), button('✕', () => show(false))), lines, form);
  box.hidden = true;
  const toggle = button(icon('chat'), () => show(box.hidden), { class: 'iconbtn', title: 'Chat' });
  toggle.id = 'chatbtn';
  toggle.setAttribute('aria-label', 'Chat');
  const chat = el('div', { id: 'chat' }, box, toggle);
  chat.hidden = true;
  root.appendChild(chat);

  /** Offener Chat gilt als gelesen; sonst blinkt das Symbol, solange Ungelesenes von anderen da ist. */
  const mark = (): void => {
    if (!box.hidden && bis > prefs.chatGelesen) {
      prefs.chatGelesen = bis;
      savePrefs(prefs);
    }
    toggle.classList.toggle('blink', box.hidden && fremdBis > prefs.chatGelesen);
  };

  const toEnd = (): void => {
    lines.scrollTop = lines.scrollHeight;
  };

  function show(open: boolean): void {
    if (docked) return; // auf der Startseite bleibt er offen
    box.hidden = !open;
    toggle.classList.toggle('active', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      toEnd();
      input.focus();
    }
    mark();
  }

  const add = (l: ChatLine): void => {
    const own = l.from === you;
    bis = l.zeit;
    if (!own) fremdBis = l.zeit;
    const time = new Date(l.zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    lines.appendChild(el('div', { class: own ? 'line own' : 'line' }, el('div', { class: 'meta' }, `${l.gast ? '(Gast)' : l.name} · ${time}`), el('div', {}, l.text)));
    while (lines.childElementCount > CHAT.keep) lines.firstElementChild!.remove();
  };

  conn.on('chatlog', (m) => {
    you = m.you;
    bis = fremdBis = 0;
    lines.replaceChildren();
    m.lines.forEach(add);
    chat.hidden = docked;
    toEnd();
    mark();
  });
  conn.on('chat', (m) => {
    // wer weiter oben liest, bleibt dort
    const atEnd = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 40;
    add(m.line);
    if (atEnd || m.line.from === you) toEnd();
    mark();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    conn.send({ t: 'chat', text: input.value });
    input.value = '';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation(); // sonst schlösse Esc auch Fenster und Auswahl
    show(false);
  });
  // Ein Klick auf die Karte nimmt dem Feld den Fokus nicht von selbst; sonst tippten W, A, S, D weiter in den Chat.
  window.addEventListener('pointerdown', (e) => {
    if (!chat.contains(e.target as Node) && !box.contains(e.target as Node)) input.blur();
  }, true);

  return {
    dock(slot) {
      docked = true;
      chat.hidden = true;
      slot.appendChild(box);
      box.classList.add('dock');
      box.hidden = false;
      toEnd();
      mark();
    },
    undock() {
      docked = false;
      chat.prepend(box);
      box.classList.remove('dock');
      box.hidden = true;
      chat.hidden = false;
      mark();
    },
    remove() {
      box.remove();
      chat.remove();
    },
  };
}
