// Textchat aller Mitspieler: Symbol unten rechts, im Warteraum und im Spiel.
import { CHAT } from '../config/balance';
import type { Connection } from '../net/client';
import { savePrefs, type Prefs } from '../net/prefs';
import type { ChatLine } from '../net/protocol';
import { button, el } from './dom';
import { icon } from './icons';

export interface Chat {
  /** Offen in den Startbildschirm setzen; `guest`: spielt noch nicht mit und nennt sich selbst. */
  dock(slot: HTMLElement, guest: boolean): void;
  /** Zurück zum Symbol unten rechts. */
  undock(): void;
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
  const nameInput = el('input', { type: 'text', class: 'chatname', maxlength: 20, placeholder: 'Dein Name', value: prefs.name, 'aria-label': 'Dein Name im Chat' });
  nameInput.hidden = true;
  const form = el('form', {}, input, el('button', { type: 'submit' }, 'Senden'));
  const box = el('div', { id: 'chatbox', class: 'panel' },
    el('div', { class: 'head' }, el('h3', {}, 'Chat'), button('✕', () => show(false))), lines, nameInput, form);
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
    lines.appendChild(el('div', { class: own ? 'line own' : 'line' }, el('div', { class: 'meta' }, `${l.name}${l.gast ? ' (Gast)' : ''} · ${time}`), el('div', {}, l.text)));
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
    if (nameInput.hidden) conn.send({ t: 'chat', text: input.value });
    else {
      const name = nameInput.value.trim();
      if (!name) return nameInput.focus();
      prefs.name = name;
      savePrefs(prefs);
      conn.send({ t: 'chat', text: input.value, name });
    }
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
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.focus();
  });

  return {
    dock(slot, guest) {
      nameInput.hidden = !guest;
      if (box.parentElement === slot) return;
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
      nameInput.hidden = true;
      chat.hidden = false;
      mark();
    },
  };
}
