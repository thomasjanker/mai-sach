import {
  CROPS, CROP_IDS, MACHINES, MACHINE_IDS, type CropId, type MachineTypeId,
} from '../config/balance';
import { formatDate, formatMonths } from '../core/clock';
import { fieldStage, rentPerYear } from '../core/fields';
import { formatEuro, formatHa } from '../core/format';
import type { FieldKind } from '../core/mapTypes';
import { clearSave } from '../core/save';
import type { GameStore } from '../core/store';
import type { GameApi } from '../game';
import { getSpriteCanvas } from '../render/sprites';
import { append, button, el } from './dom';
import { helpContent } from './help';
import { ACTION_LABEL, KIND_LABEL, fuelText, machineLabel, machineStatus, stageLabel } from './labels';

export interface WindowContent {
  title: string;
  body: HTMLElement;
  dispose?: () => void;
}
export type WindowId = 'saatgut' | 'maschinen' | 'fuhrpark' | 'rathaus' | 'post' | 'einstellungen' | 'anleitung';

export interface Ctx {
  store: GameStore;
  api: GameApi;
  closeWindow: () => void;
}

const subs = (store: GameStore, list: [Parameters<GameStore['on']>[0], () => void][]): (() => void) => {
  const offs = list.map(([e, fn]) => store.on(e, fn));
  return () => offs.forEach((o) => o());
};

function feedback(ctx: Ctx, el_: HTMLElement, r: { ok: boolean; reason?: string }): void {
  if (r.ok) {
    ctx.api.playSfx('confirm');
    el_.textContent = '';
  } else {
    ctx.api.playSfx('error');
    el_.textContent = r.reason ?? '';
  }
}

// ---------------- Saatgut ----------------
export function seedWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  const msg = el('div', { class: 'err' });
  const stock: Record<string, HTMLElement> = {};
  const tbody = el('tbody');
  for (const id of CROP_IDS) {
    const c = CROPS[id];
    const input = el('input', { type: 'number', min: 1, max: 500, step: 1, value: 5 });
    const buy = button('', () => {
      feedback(ctx, msg, store.buySeed(id, Math.floor(Number(input.value))));
    });
    const sum = () => {
      const n = Math.floor(Number(input.value));
      buy.textContent = `Kaufen (${formatEuro((Number.isFinite(n) ? n : 0) * c.seedPricePerHa)})`;
    };
    input.addEventListener('input', sum);
    sum();
    stock[id] = el('td', { class: 'num' });
    tbody.appendChild(el('tr', {}, el('td', {}, c.name), el('td', {}, formatMonths(c.sowMonths)), el('td', { class: 'num' }, `${formatEuro(c.seedPricePerHa)}/ha`), stock[id], el('td', {}, input), el('td', {}, buy)));
  }
  const refresh = () => {
    for (const id of CROP_IDS) stock[id]!.textContent = `${formatHa(store.state.seeds[id])} ha`;
  };
  refresh();
  const body = el('div', {},
    el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Frucht'), el('th', {}, 'Aussaat'), el('th', { class: 'num' }, 'Preis'), el('th', { class: 'num' }, 'Bestand'), el('th', {}, 'Menge (ha)'), el('th', {}))), tbody),
    el('p', { class: 'muted' }, 'Saatgut darf auch im Dispo (bis −20.000 €) gekauft werden.'), msg);
  return { title: 'Saatgut-Laden', body, dispose: subs(store, [['seeds', refresh]]) };
}

// ---------------- Maschinenhändler ----------------
export function machineShopWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  const msg = el('div', { class: 'err' });
  const buys: { btn: HTMLButtonElement; price: number }[] = [];
  const tbody = el('tbody');
  for (const id of MACHINE_IDS) {
    const spec = MACHINES[id as MachineTypeId];
    const preview = el('canvas', { class: 'preview' });
    const src = getSpriteCanvas(spec.sprite);
    if (src) {
      preview.width = src.width;
      preview.height = src.height;
      preview.getContext('2d')!.drawImage(src, 0, 0);
    }
    const btn = button(`Kaufen (${formatEuro(spec.price)})`, () => feedback(ctx, msg, store.buyMachine(id as MachineTypeId)));
    buys.push({ btn, price: spec.price });
    tbody.appendChild(el('tr', {},
      el('td', {}, preview),
      el('td', {}, el('div', {}, spec.name), el('div', { class: 'muted' }, `${ACTION_LABEL[spec.action]} · ${spec.haPerDay} ha/Tag · ${formatEuro(spec.costPerDay)}/Tag Betriebskosten`)),
      el('td', {}, btn)));
  }
  const refresh = () => {
    for (const b of buys) b.btn.disabled = store.state.money < b.price;
  };
  refresh();
  const body = el('div', {}, el('table', {}, tbody), msg,
    el('p', { class: 'muted' }, 'Maschinen verlangen Guthaben ≥ Preis. Verkauf zum halben Preis.'));
  return { title: 'Maschinenhändler', body, dispose: subs(store, [['money', refresh]]) };
}

// ---------------- Rathaus ----------------
const PAGE = 30;
export function townHallWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  let tab: 'verfuegbar' | 'meine' = 'verfuegbar';
  let filter: FieldKind | 'alle' = 'alle';
  let page = 0;
  const hof = store.map.hof;
  const sorted = store.map.fields
    .map((f) => ({ f, d: Math.hypot(f.cx - hof.x, f.cy - hof.y) }))
    .sort((a, b) => a.d - b.d);
  const msg = el('div', { class: 'err' });
  const content = el('div');
  const body = el('div', {}, content, msg);

  const show = (id: string) => {
    ctx.closeWindow();
    api.showField(id);
  };

  const render = () => {
    content.replaceChildren();
    const tabs = el('div', { class: 'tabs' },
      button('Verfügbare Felder', () => { tab = 'verfuegbar'; page = 0; render(); }, { class: tab === 'verfuegbar' ? 'active' : '' }),
      button('Meine Pachten', () => { tab = 'meine'; render(); }, { class: tab === 'meine' ? 'active' : '' }));
    content.appendChild(tabs);
    const day = store.state.day;
    if (tab === 'verfuegbar') {
      const sel = el('select', { onchange: (e: Event) => { filter = (e.target as HTMLSelectElement).value as typeof filter; page = 0; render(); } },
        el('option', { value: 'alle' }, 'Alle'), el('option', { value: 'acker' }, 'Acker'), el('option', { value: 'wiese' }, 'Wiese'), el('option', { value: 'wald' }, 'Wald'));
      sel.value = filter;
      content.appendChild(el('div', { class: 'filters' }, 'Art:', sel));
      const list = sorted.filter(({ f }) => !store.state.fields[f.id]?.owned && (filter === 'alle' || f.kind === filter));
      const pages = Math.max(1, Math.ceil(list.length / PAGE));
      page = Math.min(page, pages - 1);
      const tb = el('tbody');
      for (const { f, d } of list.slice(page * PAGE, page * PAGE + PAGE)) {
        tb.appendChild(el('tr', {},
          el('td', {}, el('div', {}, f.name), el('div', { class: 'muted' }, `${KIND_LABEL[f.kind]}${f.street ? ' · ' + f.street : ''}`)),
          el('td', { class: 'num' }, `${formatHa(f.areaHa)} ha`),
          el('td', { class: 'num' }, `${(d / 1000).toFixed(1).replace('.', ',')} km`),
          el('td', { class: 'num' }, `${formatEuro(rentPerYear(f))}/Jahr`),
          el('td', {}, el('div', { class: 'btnrow' },
            button('Zeigen', () => show(f.id)),
            button('Pachten', () => {
              const r = store.leaseField(f.id);
              feedback(ctx, msg, r);
              if (r.ok) render();
            })))));
      }
      content.appendChild(el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, 'Feld'), el('th', { class: 'num' }, 'Größe'), el('th', { class: 'num' }, 'Entfernung'), el('th', { class: 'num' }, 'Pacht'), el('th', {}))), tb));
      content.appendChild(el('div', { class: 'pager' },
        button('‹', () => { page--; render(); }, { disabled: page === 0 }),
        `Seite ${page + 1} / ${pages}`,
        button('›', () => { page++; render(); }, { disabled: page >= pages - 1 })));
    } else {
      const tb = el('tbody');
      const owned = Object.entries(store.state.fields).filter(([, fs]) => fs.owned);
      for (const [id, fs] of owned) {
        const def = store.fieldById.get(id);
        if (!def) continue;
        tb.appendChild(el('tr', {},
          el('td', {}, def.name),
          el('td', { class: 'num' }, `${formatHa(def.areaHa)} ha`),
          el('td', {}, stageLabel(def, fieldStage(def, fs, day), fs)),
          el('td', {}, `bis ${formatDate(fs.leasedUntil)}`),
          el('td', {}, el('div', { class: 'btnrow' },
            button('Zeigen', () => show(id)),
            button('Verlängern', () => { feedback(ctx, msg, store.renewLease(id)); render(); })))));
      }
      content.appendChild(owned.length ? el('table', {}, tb) : el('p', {}, 'Du hast noch nichts gepachtet.'));
      content.appendChild(el('p', { class: 'muted' }, 'Verlängern kostet nichts extra: die Jahrespacht wird weiter am Jahrestag abgebucht.'));
    }
  };
  render();
  return { title: 'Rathaus Maisach', body, dispose: subs(store, [['fields', () => { if (tab === 'meine') render(); }]]) };
}

// ---------------- Postfach ----------------
export function mailWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  const list = el('div');
  let marking = false;
  const render = () => {
    list.replaceChildren();
    if (store.state.mail.length === 0) list.appendChild(el('p', {}, 'Keine Nachrichten.'));
    for (const m of store.state.mail) {
      const btns = el('div', { class: 'btns' });
      if (m.fieldId && (m.action === 'zeigen' || m.action === 'verlaengern'))
        btns.appendChild(button('Zeigen', () => { ctx.closeWindow(); api.showField(m.fieldId!); }));
      if (m.action === 'verlaengern' && !m.done && m.fieldId)
        btns.appendChild(button('Verlängern', () => { ctx.api.playSfx('confirm'); store.renewLease(m.fieldId!); }));
      list.appendChild(el('div', { class: 'mail' + (m.read ? '' : ' unread') },
        el('div', { class: 'date' }, formatDate(m.day)), el('div', {}, m.text), btns.childNodes.length ? btns : null));
    }
    if (!marking) {
      marking = true;
      store.markMailRead();
      marking = false;
    }
  };
  render();
  return { title: 'Postfach', body: el('div', {}, list), dispose: subs(store, [['mail', render]]) };
}

// ---------------- Einstellungen ----------------
export function settingsWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  const s = store.state.settings;
  const check = (label: string, value: boolean, onChange: (v: boolean) => void) =>
    el('label', { class: 'setting' }, el('input', { type: 'checkbox', checked: value, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }), label);
  const body = el('div', {},
    check('Hintergrundmusik', s.music, (v) => store.updateSettings({ music: v })),
    el('label', { class: 'setting' }, 'Lautstärke',
      el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.musicVolume, oninput: (e: Event) => store.updateSettings({ musicVolume: Number((e.target as HTMLInputElement).value) }) })),
    check('Klickgeräusche', s.sfx, (v) => store.updateSettings({ sfx: v })),
    check('Maschinengeräusche', s.machineSounds, (v) => store.updateSettings({ machineSounds: v })),
    el('div', { class: 'setting' }, button('Neues Spiel', () => {
      if (confirm('Wirklich neu beginnen? Der Spielstand wird gelöscht.')) {
        clearSave();
        location.reload();
      }
    })),
    el('div', { class: 'credits' },
      el('div', {}, 'Kartendaten © OpenStreetMap-Mitwirkende, Lizenz ODbL (https://www.openstreetmap.org/copyright). Straßennamen und Grundstücksformen stammen aus OpenStreetMap.'),
      el('div', {}, 'Musik: „Soft Piano Emotional 1“ von Tozan (CC0); „First Light Particles“ von Yoiyami (CC0).'),
      el('div', {}, 'Geräusch: „Lawn tractor loop“ von ursenfuns, Freesound #440591 (CC0).'),
      el('div', {}, 'Klick- und Benachrichtigungstöne: Kenney „Interface Sounds“ (CC0).'),
      el('div', {}, 'Schrift: Patrick Hand (OFL).')));
  append(body, []);
  return { title: 'Einstellungen', body };
}

// ---------------- Anleitung ----------------
export function helpWindow(): WindowContent {
  return { title: 'Anleitung', body: helpContent() };
}

// ---------------- Fuhrpark ----------------
/** Alle eigenen Maschinen mit Status und den Feldern, die ihnen dauerhaft zugeordnet sind. */
export function fleetWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  const content = el('div');
  let shownIds = '';
  const statusEls = new Map<string, HTMLElement>();
  const fuelEls = new Map<string, HTMLElement>();

  const render = () => {
    content.replaceChildren();
    statusEls.clear();
    fuelEls.clear();
    const machines = store.state.machines;
    shownIds = machines.map((m) => m.id).join(',');
    if (!machines.length) content.appendChild(el('p', {}, 'Du besitzt keine Maschinen. Beim Maschinenhändler kannst du welche kaufen.'));
    const stationList = el('div', { class: 'fleetfields' });
    for (const m of machines) {
      const spec = MACHINES[m.type];
      const preview = el('canvas', { class: 'preview' });
      const src = getSpriteCanvas(spec.sprite);
      if (src) {
        preview.width = src.width;
        preview.height = src.height;
        preview.getContext('2d')!.drawImage(src, 0, 0);
      }
      const status = el('div', { class: 'muted' }, machineStatus(store, m));
      statusEls.set(m.id, status);
      const fuel = el('div', { class: 'muted' }, `Tank: ${fuelText(m)}`);
      fuelEls.set(m.id, fuel);
      const fields = store.fieldsOfMachine(m.id);
      const list = el('div', { class: 'fleetfields' });
      if (!fields.length) list.appendChild(el('div', { class: 'muted' }, 'Keinem Feld dauerhaft zugeordnet'));
      for (const f of fields) {
        const fs = store.state.fields[f.id]!;
        const detail = f.kind === 'acker' && ACTION_LABEL[spec.action] === 'Säen'
          ? ` · ${fs.plan.filter((c) => c).length} von 12 Monaten verplant`
          : '';
        list.appendChild(el('div', { class: 'fleetfield' },
          el('span', {}, `${f.name} (${formatHa(f.areaHa)} ha)${detail}`),
          el('div', { class: 'btnrow' },
            button('Zeigen', () => { ctx.closeWindow(); api.showField(f.id); }),
            button('Lösen', () => {
              const r = store.assignMachine(f.id, spec.action, null);
              api.playSfx(r.ok ? 'confirm' : 'error');
            }, { title: 'Zuordnung aufheben' }))));
      }
      content.appendChild(el('div', { class: 'fleetrow' },
        el('div', {}, preview),
        el('div', { class: 'fleetinfo' },
          el('div', { class: 'fleethead' }, el('b', {}, machineLabel(m)), el('span', { class: 'muted' }, `${ACTION_LABEL[spec.action]} · ${formatEuro(spec.costPerDay)}/Tag`)),
          status, fuel, list)));
    }
    for (const s of store.map.stations) {
      stationList.appendChild(el('div', { class: 'fleetfield' },
        el('span', {}, `${s.name} – ${s.address}`),
        el('div', { class: 'btnrow' }, button('Zeigen', () => { ctx.closeWindow(); api.centerOn(s.x, s.y, 1.8); }))));
    }
    content.appendChild(el('div', { class: 'fleetrow stations' },
      el('div', { class: 'fleetinfo' },
        el('b', {}, 'Tankstellen in Maisach'),
        el('div', { class: 'muted' }, 'Ist der Tank leer, fährt die Maschine selbst zur nächsten Tankstelle, tankt voll und macht dort weiter.'),
        stationList)));
  };
  render();
  const refreshStatus = () => {
    if (store.state.machines.map((m) => m.id).join(',') !== shownIds) return render();
    for (const m of store.state.machines) {
      const e = statusEls.get(m.id);
      if (e) e.textContent = machineStatus(store, m);
      const f = fuelEls.get(m.id);
      if (f) f.textContent = `Tank: ${fuelText(m)}`;
    }
  };
  return { title: 'Fuhrpark', body: content, dispose: subs(store, [['fields', render], ['machines', refreshStatus]]) };
}
