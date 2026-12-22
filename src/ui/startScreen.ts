import { formatHa } from '../core/format';
import type { MapData } from '../core/mapTypes';
import type { LobbyMsg } from '../net/protocol';
import type { Chat } from './chat';
import { QUELLEN, TECHNIK } from './credits';
import { button, el, svgNode } from './dom';
import { helpContent } from './help';
import { icon } from './icons';

export type StartChoice = { kind: 'weiter' } | { kind: 'neu'; name: string; hofId: string };

const link = (href: string, label: string): HTMLAnchorElement => el('a', { href, target: '_blank', rel: 'noopener' }, label);

const pathOf = (pts: number[], close: boolean): string => {
  let d = '';
  for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : 'M'}${pts[i]!.toFixed(0)} ${pts[i + 1]!.toFixed(0)}`;
  return d + (close ? 'Z' : '');
};

/**
 * Startbildschirm: im laufenden Spiel weitermachen, mit Namen und Hof mitspielen oder die Anleitung lesen.
 * `lobby` liefert den aktuellen Stand der Anmeldungen; `onLobby` meldet jede Änderung.
 */
export function showStartScreen(
  root: HTMLElement,
  map: MapData,
  lobby: () => LobbyMsg,
  onLobby: (fn: () => void) => () => void,
  opts: { name: string; notice: string | null },
  chat: Chat,
): Promise<StartChoice> {
  return new Promise((resolve) => {
    root.replaceChildren();
    const screen = el('div', { id: 'start' });
    root.appendChild(screen);

    let view: 'menu' | 'help' | 'hofs' = 'menu';
    let name = opts.name;
    let nameError = '';
    let chosen: string | null = null;

    const hofName = (id: string): string => `Hof in ${map.hoefe.find((h) => h.id === id)?.place ?? id}`;
    const takenBy = (hofId: string): string | null => lobby().players.find((p) => p.hofId === hofId)?.name ?? null;
    // Karte und Chat nebeneinander; nur die Karte wird neu gezeichnet, so behält der Chat Eingabe und Fokus
    const holder = el('div', { class: 'startcard' });
    const slot = el('div', { class: 'startchat' });
    screen.appendChild(el('div', { class: 'startrow' }, holder, slot));
    const dockChat = () => chat.dock(slot, !lobby().resume);
    // Technik und Quellen als Fenster über der Startseite; es hängt neben der Karte und übersteht deren Neuzeichnen
    const info = el('dialog', { class: 'panel infobox', 'aria-label': 'Technik und Quellen', onclick: (e: Event) => { if (e.target === info) info.close(); } },
      el('div', { class: 'about' },
        el('div', { class: 'head' }, el('h2', {}, 'Technik und Quellen'), button('✕', () => info.close(), { title: 'Schließen' })),
        el('h3', {}, 'Technik'), el('ul', {}, ...TECHNIK.map((t) => el('li', {}, t)),
          el('li', {}, 'Entwickelt mit ', link('https://claude.com/', 'Claude'), ' (KI von Anthropic) und ', link('https://omp.sh/', 'oh my pi'), ' (Coding-Agent im Terminal).')),
        el('h3', {}, 'Quellen'), el('ul', {}, ...QUELLEN.map((t) => el('li', {}, t))),
        el('div', {}, 'Quellcode (GPL-3.0): ', link('https://github.com/thomasjanker/mai-sach', 'github.com/thomasjanker/mai-sach'))));
    screen.appendChild(info);
    const done = (c: StartChoice) => {
      off();
      chat.undock();
      resolve(c);
    };

    const showMenu = () => {
      view = 'menu';
      const l = lobby();
      const menu = el('div', { class: 'menu' });
      if (l.resume) {
        const label = l.phase === 'warten' ? 'Zum Warteraum' : 'Weiterspielen';
        menu.appendChild(button(el('span', {}, label, el('span', { class: 'detail' }, `${l.resume.name} · ${hofName(l.resume.hofId)}`)), () => done({ kind: 'weiter' }), { class: 'primary' }));
      } else if (l.phase === 'laeuft') {
        menu.appendChild(el('div', { class: 'muted' }, 'Gerade läuft eine Runde. Neue Spieler können erst mitspielen, wenn sie beendet ist.'));
      } else if (l.full) {
        menu.appendChild(el('div', { class: 'muted' }, 'Das Spiel ist voll (10 von 10 Spielern).'));
      } else {
        const input = el('input', { type: 'text', class: 'namefield', maxlength: 20, placeholder: 'Dein Name', value: name, 'aria-label': 'Dein Name' });
        input.addEventListener('input', () => { name = input.value; });
        const go = () => {
          name = input.value.trim();
          if (!name) { nameError = 'Bitte einen Namen eingeben'; showMenu(); return; }
          nameError = '';
          showHofs();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        menu.appendChild(el('label', { class: 'namerow' }, el('span', {}, 'Dein Name'), input));
        menu.appendChild(button('Mitspielen', go, { class: 'primary' }));
      }
      menu.appendChild(button('Anleitung', showHelp));
      const others = l.players.map((p) => `${p.name} (${hofName(p.hofId)})`);
      holder.replaceChildren(el('div', { class: 'panel card' },
        button(icon('info'), () => info.showModal(), { title: 'Technik und Quellen', class: 'iconbtn infobtn' }),
        el('img', { class: 'crest-big', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }),
        el('h1', {}, 'Maisacher Leben'),
        el('div', { class: 'sub' }, 'Wirtschaft in Maisach'),
        opts.notice ? el('div', { class: 'err' }, opts.notice) : null,
        nameError ? el('div', { class: 'err' }, nameError) : null,
        menu,
        others.length ? el('div', { class: 'players muted' }, `Schon dabei: ${others.join(', ')}`) : null,
        el('div', { class: 'author' },
          el('div', {}, 'Von Fabian Janker'),
          el('div', {}, 'Sponsor: ', link('https://janker-solutions.de/', 'Janker Solutions')))));
      const field = holder.querySelector<HTMLInputElement>('.namefield');
      if (slot.contains(document.activeElement)) return; // beim Chatten nicht in das Namensfeld springen
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    };

    const showHelp = () => {
      view = 'help';
      holder.replaceChildren(el('div', { class: 'panel card helpcard' },
        el('div', { class: 'head' }, el('h2', {}, 'Anleitung'), button('Zurück', showMenu)),
        el('div', { class: 'scroll' }, helpContent())));
    };

    /** Hof wählen: Liste mit Startfeldern und Übersichtskarte der Gemeinde; vergebene Höfe sind gesperrt. */
    const showHofs = () => {
      view = 'hofs';
      if (!chosen || takenBy(chosen)) chosen = map.hoefe.find((h) => !takenBy(h.id))?.id ?? null;
      const b = map.bounds;
      const svg = svgNode('svg', { viewBox: `${b.minX} ${b.minY} ${b.maxX - b.minX} ${b.maxY - b.minY}`, class: 'hofmap', role: 'img', 'aria-label': 'Karte der Höfe' });
      for (const ring of map.boundary) svg.appendChild(svgNode('path', { d: pathOf(ring, true), fill: '#f4ecd2', stroke: '#8a7550', 'stroke-width': 25 }));
      for (const r of map.roads) if (r.cls === 'major') svg.appendChild(svgNode('path', { d: pathOf(r.pts, false), fill: 'none', stroke: '#d9b865', 'stroke-width': 30, 'stroke-linejoin': 'round' }));
      const dots = new Map<string, SVGElement>();
      const rows = new Map<string, HTMLElement>();
      const names: SVGElement[] = [];
      const choose = (id: string) => {
        if (takenBy(id)) return;
        chosen = id;
        for (const [k, d] of dots) d.setAttribute('class', dotClass(k));
        for (const [k, r] of rows) r.classList.toggle('sel', k === id);
        for (const n of names) n.setAttribute('visibility', n.dataset.id === id ? 'visible' : 'hidden');
        rows.get(id)?.scrollIntoView({ block: 'nearest' });
      };
      const dotClass = (id: string) => (takenBy(id) ? 'dot taken' : id === chosen ? 'dot sel' : 'dot');
      const th = map.townhall;
      const list = el('div', { class: 'hoflist' });
      for (const h of map.hoefe) {
        const ha = h.startFieldIds.map((id) => map.fields.find((f) => f.id === id)?.areaHa ?? 0);
        const km = Math.hypot(h.x - th.x, h.y - th.y) / 1000;
        const owner = takenBy(h.id);
        const row = el('button', { type: 'button', class: 'hofopt', disabled: !!owner, onclick: () => choose(h.id) },
          el('span', { class: 'name' }, `Hof in ${h.place}`),
          el('span', { class: 'detail' }, owner ? `vergeben an ${owner}` : `Startfelder ${formatHa(ha[0]!)} und ${formatHa(ha[1]!)} ha · ${formatHa(km)} km zum Rathaus`));
        rows.set(h.id, row);
        list.appendChild(row);
        const dot = svgNode('circle', { cx: h.x, cy: h.y, r: 90, class: dotClass(h.id) });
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
      holder.replaceChildren(el('div', { class: 'panel card hofcard' },
        el('div', { class: 'head' }, el('h2', {}, 'Wähle deinen Hof'), button('Zurück', showMenu)),
        el('div', { class: 'sub' }, 'Jeder Ort hat einen Hof in der Nähe, mit zwei Äckern zum Start.'),
        el('div', { class: 'hofbody' }, list, svg),
        el('div', { class: 'menu' }, button('Hier starten', () => chosen && done({ kind: 'neu', name, hofId: chosen }), { class: 'primary', disabled: !chosen }))));
      if (chosen) choose(chosen);
    };

    const off = onLobby(() => {
      dockChat();
      const closed = !lobby().resume && lobby().phase === 'laeuft'; // die Runde hat ohne uns begonnen
      if (view === 'menu' || (view === 'hofs' && closed)) showMenu();
      else if (view === 'hofs') showHofs();
    });
    showMenu();
    dockChat();
  });
}
