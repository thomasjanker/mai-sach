import {
  BETRIEB_PRICE, BUYERS, BUYER_KINDS, CROPS, ENERGIE, CROP_IDS, GOODS, GOOD_IDS, GRAS, HOLZBETRIEB, MACHINES, MACHINE_IDS, OBSTHOF,
  FUEL_PRICE_PER_L, RAW_GOOD_IDS, TANKSTELLE, type ActionId, type BuyerKind, type CropId, type MachineTypeId,
} from '../config/balance';
import { kaufSperre } from '../core/betriebe';
import { formatDate, formatMonths, monthName, yearOf } from '../core/clock';
import { EXPENSE_KEYS, INCOME_KEYS, LEDGER_LABEL, ledgerTotals, type LedgerKey } from '../core/ledger';
import { anbauSperre, fieldStage, leaseYearEnd, relevantActions, rentPerYear } from '../core/fields';
import { abnehmerArten, aufzaehlung, formatEuro, formatEuroL, formatHa, formatKwh } from '../core/format';
import { dailyYield, plantPrice, yearlyYield } from '../core/energy';
import { stockTotal } from '../core/stock';
import type { FieldKind } from '../core/mapTypes';
import { scoreOf } from '../core/score';
import type { GameStore } from '../core/store';
import type { Result } from '../core/types';
import type { GameApi } from '../game';
import { QUELLEN } from './credits';
import { append, button, el } from './dom';
import { helpContent } from './help';
import { legalLinks } from './legal';
import { usageView } from './usage';
import { verteilungForm } from './verteilung';
import { ACTION_LABEL, KIND_LABEL, betriebInfo, cargoText, fuelText, machineLabel, machinePreview, machineStatus, stageLabel } from './labels';

export interface WindowContent {
  title: string;
  body: HTMLElement;
  dispose?: () => void;
}
export type WindowId = 'saatgut' | 'maschinen' | 'fuhrpark' | 'felder' | 'lager' | 'rathaus' | 'statistik' | 'auswertung' | 'post' | 'einstellungen' | 'anleitung' | 'strom' | 'kraftwerke' | 'verteilung';

/** Wie gespielt wird: mit anderen über den Server oder allein im Browser. */
export type Sitzung =
  /** `leave`: Spiel verlassen (Hof, Felder und Besitz werden frei); `endAll`: die Runde für alle beenden. */
  | { art: 'mehr'; name: string; leave(): void; endAll(): void }
  /** `leave`: zurück zur Startseite, der Spielstand bleibt. */
  | { art: 'einzel'; leave(): void };

export interface Ctx {
  store: GameStore;
  api: GameApi;
  closeWindow: () => void;
  session: Sitzung;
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
  const rows = new Map<CropId, { stock: HTMLElement; hint: HTMLElement; input: HTMLInputElement; buy: HTMLButtonElement }>();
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
    const row = { stock: el('td', { class: 'num' }), hint: el('div', { class: 'muted' }), input, buy };
    rows.set(id, row);
    tbody.appendChild(el('tr', {}, el('td', {}, c.name, row.hint), el('td', {}, formatMonths(c.sowMonths)), el('td', { class: 'num' }, `${formatEuro(c.seedPricePerHa)}/ha`), row.stock, el('td', {}, input), el('td', {}, buy)));
  }
  const refresh = () => {
    for (const [id, { stock, hint, input, buy }] of rows) {
      stock.textContent = `${formatHa(store.state.seeds[id])} ha`;
      const locked = anbauSperre(store.state.machines, id);
      hint.textContent = locked ?? '';
      input.disabled = buy.disabled = locked !== null;
    }
  };
  refresh();
  const body = el('div', {},
    el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Frucht'), el('th', {}, 'Aussaat'), el('th', { class: 'num' }, 'Preis'), el('th', { class: 'num' }, 'Bestand'), el('th', {}, 'Menge (ha)'), el('th', {}))), tbody),
    el('p', { class: 'muted' }, 'Saatgut darf auch im Dispo (bis −20.000 €) gekauft werden.'), msg);
  return { title: 'Saatgut-Laden', body, dispose: subs(store, [['seeds', refresh], ['machines', refresh]]) };
}

// ---------------- Maschinenhandel ----------------
export function machineShopWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  const msg = el('div', { class: 'err' });
  const buys: { btn: HTMLButtonElement; price: number }[] = [];
  const owned = new Map<MachineTypeId, HTMLElement>();
  const tbody = el('tbody');
  for (const id of MACHINE_IDS) {
    const spec = MACHINES[id as MachineTypeId];
    const preview = machinePreview(id as MachineTypeId);
    const btn = button(`Kaufen (${formatEuro(spec.price)})`, () => feedback(ctx, msg, store.buyMachine(id as MachineTypeId)));
    buys.push({ btn, price: spec.price });
    const count = el('div');
    owned.set(id, count);
    tbody.appendChild(el('tr', {},
      el('td', {}, preview),
      el('td', {}, el('div', {}, spec.name), el('div', { class: 'muted' }, `${spec.actions.map((a) => ACTION_LABEL[a]).join(', ')} · ${spec.loadT ? `Ladung ${spec.loadT} t` : `${spec.haPerDay.toLocaleString('de-DE')} ha/Tag`} · Tank ${spec.tank} l`), count),
      el('td', {}, btn)));
  }
  const refresh = () => {
    for (const b of buys) b.btn.disabled = store.state.money < b.price;
    for (const [type, count] of owned) {
      const n = store.state.machines.filter((m) => m.type === type).length;
      count.textContent = `Im Besitz: ${n}`;
      count.className = n ? 'good' : 'muted';
    }
  };
  refresh();
  const body = el('div', {}, el('table', {}, tbody), msg,
    el('p', { class: 'muted' }, 'Maschinen verlangen Guthaben ≥ Preis. Verkaufen lassen sie sich nicht.'),
    el('p', { class: 'muted' }, 'Ein neuer Lieferwagen gehört zuerst zum Hof; ändern kannst du das in seinem Auswahlfeld.'));
  return { title: 'Maschinenhandel', body, dispose: subs(store, [['money', refresh], ['machines', refresh]]) };
}

// ---------------- Rathaus ----------------
const PAGE = 30;
export function townHallWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  let tab: 'verfuegbar' | 'meine' | 'betriebe' = 'verfuegbar';
  let filter: FieldKind | 'alle' = 'alle';
  let betriebFilter: BuyerKind | 'tankstelle' | 'kraftwerk' | 'alle' = 'alle';
  let page = 0;
  const hof = store.hof;
  const distance = (f: { cx: number; cy: number }) => Math.hypot(f.cx - hof.x, f.cy - hof.y);
  const km = (m: number) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  // vom eigenen Hof aus: das nächste Feld zuerst, bei gleicher Entfernung das günstigere
  const sorted = store.map.fields
    .map((f) => ({ f, d: distance(f), rent: rentPerYear(f) }))
    .sort((a, b) => a.d - b.d || a.rent - b.rent);
  const msg = el('div', { class: 'err' });
  const content = el('div');
  const body = el('div', {}, content, msg);

  const show = (id: string) => {
    ctx.closeWindow();
    api.showField(id);
  };

  /** Besitz und Bezahlbarkeit je Betrieb, Kraftwerk und Tankstelle: nur bei Änderung neu zeichnen (nicht bei jeder Übertragung). */
  const kaufSig = (own: boolean, holder: { id: string } | null, price: number): string =>
    own ? 'x' : holder?.id ?? (store.state.money >= price ? '+' : '-');
  const betriebSig = (): string => [
    ...store.map.abnehmer.map((b) => kaufSig(!!store.state.betriebe[b.id], store.world.betriebOwner(b.id), BETRIEB_PRICE[b.kind])),
    ...store.map.kraftwerke.map((k) => kaufSig(store.state.energie.plants.includes(k.id), store.world.kraftwerkOwner(k.id), plantPrice(k))),
    ...store.map.stations.map((s) => kaufSig(store.state.tankstellen.includes(s.id), store.world.tankstelleOwner(s.id), TANKSTELLE.price)),
  ].join();
  let shownBetriebe = '';
  const onBetriebe = () => {
    if (tab === 'betriebe' && betriebSig() !== shownBetriebe) render();
  };

  /** Zeile mit Besitzer, „Zeigen“ und, solange zu haben, „Kaufen“. */
  const kaufZeile = (o: {
    label: string; sub: string; own: boolean; holder: { name: string } | null; price: number; locked?: string | null; show: () => void; buy: () => Result;
  }): HTMLElement => {
    const poor = store.state.money < o.price;
    return el('tr', {},
      el('td', {}, el('div', {}, o.label), el('div', { class: 'muted' }, o.sub)),
      el('td', {}, o.own ? el('span', { class: 'good' }, 'Gehört dir') : o.holder ? `Gehört ${o.holder.name}` : `Frei · ${formatEuro(o.price)}`),
      el('td', {}, el('div', { class: 'btnrow' },
        button('Zeigen', () => { ctx.closeWindow(); o.show(); }),
        o.own || o.holder ? null : button('Kaufen', () => {
          if (!confirm(`${o.label} für ${formatEuro(o.price)} kaufen?`)) return;
          feedback(ctx, msg, o.buy());
          render();
        }, { disabled: poor || !!o.locked, title: o.locked ?? (poor ? 'Nicht genug Geld' : '') }))));
  };

  const betriebeTab = () => {
    shownBetriebe = betriebSig();
    const sel = el('select', { onchange: (e: Event) => { betriebFilter = (e.target as HTMLSelectElement).value as typeof betriebFilter; render(); } },
      el('option', { value: 'alle' }, 'Alle'), ...BUYER_KINDS.map((k) => el('option', { value: k }, BUYERS[k].plural)),
      el('option', { value: 'kraftwerk' }, 'Solar und Windkraft'), el('option', { value: 'tankstelle' }, 'Tankstellen'));
    sel.value = betriebFilter;
    content.appendChild(el('div', { class: 'filters' }, 'Art:', sel));
    const shown = (kind: typeof betriebFilter) => betriebFilter === 'alle' || betriebFilter === kind;
    const section = (title: string, info: string, locked: string | null, rows: HTMLElement[]) =>
      content.append(el('h3', {}, title), el('p', { class: 'muted' }, info), ...(locked ? [el('p', { class: 'muted' }, `${locked}.`)] : []), el('table', {}, el('tbody', {}, ...rows)));

    for (const kind of BUYER_KINDS) {
      if (!shown(kind)) continue;
      const locked = kaufSperre(store.state, store.map, kind);
      section(BUYERS[kind].plural, betriebInfo(kind), locked, store.map.abnehmer.filter((b) => b.kind === kind).map((b) => kaufZeile({
        label: b.label,
        sub: b.address + (b.produkt ? ` · stellt ${HOLZBETRIEB.produkte[b.produkt].name} her` : b.obst ? ` · ${OBSTHOF.sorten[b.obst].name}` : ''),
        own: !!store.state.betriebe[b.id], holder: store.world.betriebOwner(b.id), price: BETRIEB_PRICE[kind], locked,
        show: () => { api.centerOn(b.x, b.y, 1.6); store.select({ type: 'abnehmer', id: b.id }); },
        buy: () => store.buyBetrieb(b.id),
      })));
    }
    if (shown('kraftwerk')) section('Solar und Windkraft',
      `Der Strom wird jeden Tag an den Netzbetreiber verkauft (${Math.round(ENERGIE.feedInPricePerKwh * 100)} ct je kWh). Solar liefert im Sommer viel, Wind im Winter.`, null,
      store.map.kraftwerke.map((k) => kaufZeile({
        label: k.label, sub: `${ENERGIE.kindName[k.kind]} · ${k.kw} kW · ca. ${formatKwh(yearlyYield(k))} im Jahr`,
        own: store.state.energie.plants.includes(k.id), holder: store.world.kraftwerkOwner(k.id), price: plantPrice(k),
        show: () => { api.centerOn(k.x, k.y, 1.2); store.select({ type: 'kraftwerk', id: k.id }); },
        buy: () => store.buyKraftwerk(k.id),
      })));
    if (shown('tankstelle')) section('Tankstellen',
      `Der Besitzer tankt dort für ${formatEuroL(TANKSTELLE.einkaufPerL)} je Liter und verdient an allen anderen, die dort tanken, ${formatEuroL(FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL)} je Liter.`, null,
      store.map.stations.map((s) => kaufZeile({
        label: `Tankstelle ${s.name}`, sub: s.address,
        own: store.state.tankstellen.includes(s.id), holder: store.world.tankstelleOwner(s.id), price: TANKSTELLE.price,
        show: () => { api.centerOn(s.x, s.y, 1.8); store.select({ type: 'tankstelle', id: s.id }); },
        buy: () => store.buyTankstelle(s.id),
      })));
  };

  const render = () => {
    content.replaceChildren();
    const tabs = el('div', { class: 'tabs' },
      button('Verfügbare Felder', () => { tab = 'verfuegbar'; page = 0; render(); }, { class: tab === 'verfuegbar' ? 'active' : '' }),
      button('Meine Pachten', () => { tab = 'meine'; render(); }, { class: tab === 'meine' ? 'active' : '' }),
      button('Betriebe', () => { tab = 'betriebe'; render(); }, { class: tab === 'betriebe' ? 'active' : '' }));
    content.appendChild(tabs);
    const day = store.state.day;
    if (tab === 'betriebe') betriebeTab();
    else if (tab === 'verfuegbar') {
      const sel = el('select', { onchange: (e: Event) => { filter = (e.target as HTMLSelectElement).value as typeof filter; page = 0; render(); } },
        el('option', { value: 'alle' }, 'Alle'), el('option', { value: 'acker' }, 'Acker'), el('option', { value: 'wiese' }, 'Wiese'), el('option', { value: 'wald' }, 'Wald'));
      sel.value = filter;
      content.appendChild(el('div', { class: 'filters' }, 'Art:', sel));
      const list = sorted.filter(({ f }) => !store.state.fields[f.id]?.owned && !store.world.fieldOwner(f.id) && (filter === 'alle' || f.kind === filter));
      const pages = Math.max(1, Math.ceil(list.length / PAGE));
      page = Math.min(page, pages - 1);
      const tb = el('tbody');
      for (const { f, d } of list.slice(page * PAGE, page * PAGE + PAGE)) {
        tb.appendChild(el('tr', {},
          el('td', {}, el('div', {}, f.name), el('div', { class: 'muted' }, `${KIND_LABEL[f.kind]}${f.street ? ' · ' + f.street : ''}`)),
          el('td', { class: 'num' }, `${formatHa(f.areaHa)} ha`),
          el('td', { class: 'num' }, km(d)),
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
      const owned = Object.entries(store.state.fields)
        .flatMap(([id, fs]) => {
          const def = fs.owned ? store.fieldById.get(id) : undefined;
          return def ? [{ id, fs, def, d: distance(def) }] : [];
        })
        .sort((a, b) => a.d - b.d);
      for (const { id, fs, def, d } of owned) {
        tb.appendChild(el('tr', {},
          el('td', {}, el('div', {}, def.name), fs.endsAt !== null ? el('div', { class: 'neg small' }, `gekündigt zum ${formatDate(fs.endsAt)}`) : null),
          el('td', { class: 'num' }, `${formatHa(def.areaHa)} ha`),
          el('td', { class: 'num' }, km(d)),
          el('td', {}, stageLabel(def, fieldStage(def, fs, day), fs)),
          el('td', { class: 'num' }, `${formatEuro(rentPerYear(def))}/Jahr`),
          el('td', {}, el('div', { class: 'btnrow' },
            button('Zeigen', () => show(id)),
            fs.endsAt !== null
              ? button('Zurücknehmen', () => { feedback(ctx, msg, store.revokeCancellation(id)); render(); }, { title: 'Kündigung zurücknehmen' })
              : button('Kündigen', () => {
                if (!confirm(`Pacht für ${def.name} kündigen? Sie endet am ${formatDate(leaseYearEnd(fs, store.state.day))}. Bis dahin kannst du das Feld weiter nutzen, danach gehört es wieder der Gemeinde. Was dann noch wächst, geht verloren.`)) return;
                feedback(ctx, msg, store.cancelLease(id));
                render();
              })))));
      }
      content.appendChild(owned.length ? el('table', {}, tb) : el('p', {}, 'Du hast noch nichts gepachtet.'));
      content.appendChild(el('p', { class: 'muted' }, 'Die Pacht läuft unbefristet. Die Jahrespacht wird jedes Jahr am Jahrestag der Pachtung abgebucht. Du kannst sie jederzeit zum Ende des Pachtjahres kündigen.'));
    }
  };
  render();
  return {
    title: 'Rathaus Maisach', body,
    dispose: subs(store, [
      ['fields', (e?: { ownership?: boolean }) => { if (tab === 'meine' || e?.ownership) render(); }],
      ['storage', onBetriebe], ['money', onBetriebe], ['rivals', onBetriebe], ['energy', onBetriebe],
    ]),
  };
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
      if (m.fieldId && m.action === 'zeigen')
        btns.appendChild(button('Zeigen', () => { ctx.closeWindow(); api.showField(m.fieldId!); }));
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
  const { store, session } = ctx;
  const s = store.state.settings;
  const check = (label: string, value: boolean, onChange: (v: boolean) => void) =>
    el('label', { class: 'setting' }, el('input', { type: 'checkbox', checked: value, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }), label);
  const body = el('div', {},
    check('Hintergrundmusik', s.music, (v) => store.updateSettings({ music: v })),
    el('label', { class: 'setting' }, 'Lautstärke',
      el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.musicVolume, oninput: (e: Event) => store.updateSettings({ musicVolume: Number((e.target as HTMLInputElement).value) }) })),
    check('Klickgeräusche', s.sfx, (v) => store.updateSettings({ sfx: v })),
    check('Maschinengeräusche', s.machineSounds, (v) => store.updateSettings({ machineSounds: v })),
    ...(session.art === 'einzel'
      ? [
        el('div', { class: 'setting' }, button('Zur Startseite', () => session.leave())),
        el('div', { class: 'muted' }, 'Dein Spiel wird gespeichert.'),
      ]
      : [
        el('div', { class: 'setting' }, button('Spiel verlassen', () => {
          if (confirm('Wirklich das Spiel verlassen? Hof, Felder, Maschinen, Kraftwerke und Betriebe werden für andere frei.')) session.leave();
        })),
        el('div', { class: 'setting' }, button('Spiel für alle beenden', () => {
          if (confirm('Spiel für alle beenden? Die Runde endet sofort für alle Spieler.')
            && confirm('Wirklich? Alle Höfe, Felder, Maschinen und Betriebe werden gelöscht, und alle sehen, dass du beendet hast.')) session.endAll();
        })),
      ]),
    el('div', { class: 'credits' }, ...QUELLEN.map((q) => el('div', {}, q)), legalLinks()));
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
  const fuelLine = (m: (typeof store.state.machines)[number]): string => {
    const cargo = stockTotal(m.cargo) > 0 ? ` · Ladung: ${cargoText(m.cargo)}` : '';
    return `Tank: ${fuelText(m)}${cargo}${MACHINES[m.type].actions.includes('transport') ? ' · liefert nach deiner Verteilung' : ''}`;
  };
  /** Maschinen und ihr Standort: ändert sich daran etwas, wird neu gezeichnet. */
  const fleetSig = (): string => store.state.machines.map((m) => `${m.id}:${m.betrieb ?? ''}`).join(',');
  const statusEls = new Map<string, HTMLElement>();
  const fuelEls = new Map<string, HTMLElement>();
  const usageEls = new Map<string, ReturnType<typeof usageView>>();

  const render = () => {
    content.replaceChildren();
    statusEls.clear();
    fuelEls.clear();
    usageEls.clear();
    const machines = store.state.machines;
    shownIds = fleetSig();
    if (!machines.length) content.appendChild(el('p', {}, 'Du besitzt keine Maschinen. Im Maschinenhandel kannst du welche kaufen.'));
    const stationList = el('div', { class: 'fleetfields' });
    for (const m of machines) {
      const spec = MACHINES[m.type];
      const preview = machinePreview(m.type);
      const status = el('div', { class: 'muted' }, machineStatus(store, m));
      statusEls.set(m.id, status);
      const fuel = el('div', { class: 'muted' }, fuelLine(m));
      fuelEls.set(m.id, fuel);
      const usage = usageView(m);
      usageEls.set(m.id, usage);
      const fields = store.fieldsOfMachine(m.id);
      const list = el('div', { class: 'fleetfields' });
      if (spec.actions.includes('transport')) list.appendChild(el('div', { class: 'muted' }, `Gehört zu: ${m.betrieb === null ? 'Hof' : store.abnehmerById(m.betrieb)?.label ?? 'Hof'}`));
      else if (!fields.length) list.appendChild(el('div', { class: 'muted' }, 'Keinem Feld dauerhaft zugeordnet'));
      for (const f of fields) {
        const fs = store.state.fields[f.id]!;
        const acts = (Object.entries(fs.assigned) as [ActionId, string][]).filter(([, id]) => id === m.id).map(([a]) => a);
        const detail = f.kind === 'acker' && acts.includes('saeen') ? ` · ${fs.anbau ? CROPS[fs.anbau].name : 'keine Frucht gewählt'}` : '';
        list.appendChild(el('div', { class: 'fleetfield' },
          el('span', {}, `${f.name} (${formatHa(f.areaHa)} ha, ${acts.map((a) => ACTION_LABEL[a]).join(', ')})${detail}`),
          el('div', { class: 'btnrow' },
            button('Zeigen', () => { ctx.closeWindow(); api.showField(f.id); }),
            button('Lösen', () => {
              for (const a of acts) store.assignMachine(f.id, a, null);
              api.playSfx('confirm');
            }, { title: 'Zuordnung aufheben' }))));
      }
      /** Zur Detailansicht: Karte auf die Maschine richten und sie auswählen (Auswahlfeld rechts). */
      const details = () => { ctx.closeWindow(); api.centerOn(m.x, m.y, 1.5); store.select({ type: 'machine', id: m.id }); api.playSfx('select'); };
      preview.classList.add('clickable');
      preview.addEventListener('click', details);
      content.appendChild(el('div', { class: 'fleetrow' },
        el('div', {}, preview),
        el('div', { class: 'fleetinfo' },
          el('div', { class: 'fleethead' },
            el('b', {}, machineLabel(m)),
            el('span', { class: 'muted' }, spec.actions.map((a) => ACTION_LABEL[a]).join(' · ')),
            button('Details', details, { title: 'Maschine auf der Karte zeigen und Details öffnen' })),
          status, fuel, usage.el, list)));
    }
    for (const s of store.map.stations) {
      stationList.appendChild(el('div', { class: 'fleetfield' },
        el('span', {}, `${s.name} – ${s.address}${store.state.tankstellen.includes(s.id) ? ' (deine)' : ''}`),
        el('div', { class: 'btnrow' }, button('Zeigen', () => { ctx.closeWindow(); api.centerOn(s.x, s.y, 1.8); }))));
    }
    content.appendChild(el('div', { class: 'fleetrow stations' },
      el('div', { class: 'fleetinfo' },
        el('b', {}, 'Tankstellen in Maisach'),
        el('div', { class: 'muted' }, 'Ist der Tank leer, fährt die Maschine selbst zur Tankstelle, tankt voll und macht dort weiter. Welche, stellst du in der Verteilung ein (sonst die nächste).'),
        stationList)));
  };
  render();
  const refreshStatus = () => {
    if (fleetSig() !== shownIds) return render();
    for (const m of store.state.machines) {
      const e = statusEls.get(m.id);
      if (e) e.textContent = machineStatus(store, m);
      const f = fuelEls.get(m.id);
      if (f) f.textContent = fuelLine(m);
      usageEls.get(m.id)?.update(m);
    }
  };
  return { title: 'Fuhrpark', body: content, dispose: subs(store, [['fields', render], ['machines', refreshStatus]]) };
}

// ---------------- Feldübersicht ----------------
/** Alle gepachteten Felder mit Zustand und Angabe, ob und womit sie automatisch bewirtschaftet werden. */
export function fieldOverviewWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  let filter: 'alle' | 'auto' | 'hand' = 'alle';
  const content = el('div');
  const hof = store.hof;

  /** Neuzeichnen nie unter einer offenen Auswahlliste weg und bei unverändertem Inhalt gar nicht (schnelle Zeit). */
  let pending = false;
  const editing = () => content.contains(document.activeElement) && document.activeElement?.tagName === 'SELECT';
  const refresh = (force: boolean) => {
    if (editing()) { pending = true; return; }
    render(force);
  };
  content.addEventListener('change', (e) => (e.target as HTMLElement).blur(), true);
  content.addEventListener('focusout', () => {
    if (pending) { pending = false; setTimeout(() => refresh(true), 0); }
  });

  const render = (force = true) => {
    const out = el('div');
    const commit = () => {
      if (force || out.innerHTML !== content.innerHTML) content.replaceChildren(...out.childNodes);
    };
    const day = store.state.day;
    const rows = Object.entries(store.state.fields)
      .filter(([, fs]) => fs.owned)
      .flatMap(([id, fs]) => {
        const def = store.fieldById.get(id);
        return def ? [{ def, fs, d: Math.hypot(def.cx - hof.x, def.cy - hof.y) }] : [];
      })
      .sort((a, b) => a.d - b.d);
    const isAuto = (fs: (typeof rows)[number]['fs']) => Object.keys(fs.assigned).length > 0;
    const autoCount = rows.filter((r) => isAuto(r.fs)).length;
    out.appendChild(el('p', {}, rows.length
      ? `${rows.length} ${rows.length === 1 ? 'Feld' : 'Felder'} gepachtet, davon ${autoCount} mit Automatik.`
      : 'Du hast noch nichts gepachtet. Im Rathaus findest du freie Felder.'));
    if (!rows.length) return commit();
    const select = el('select', { onchange: (e: Event) => { filter = (e.target as HTMLSelectElement).value as typeof filter; render(); } },
      el('option', { value: 'alle' }, 'Alle'), el('option', { value: 'auto' }, 'Mit Automatik'), el('option', { value: 'hand' }, 'Ohne Zuordnung'));
    select.value = filter;
    out.appendChild(el('div', { class: 'filters' }, 'Anzeigen:', select));

    const tb = el('tbody');
    for (const { def, fs } of rows) {
      if ((filter === 'auto' && !isAuto(fs)) || (filter === 'hand' && isAuto(fs))) continue;
      const auto = el('div', { class: 'autolist' });
      for (const action of relevantActions(def.kind, fs)) {
        const m = store.state.machines.find((x) => x.id === fs.assigned[action]);
        auto.appendChild(el('div', {}, el('span', { class: 'muted' }, `${ACTION_LABEL[action]}: `), m ? machineLabel(m) : el('span', { class: 'muted' }, 'keine Maschine')));
      }
      if (def.kind === 'acker') {
        auto.appendChild(el('div', { class: fs.anbau || !fs.assigned.saeen ? 'muted' : 'neg' },
          fs.anbau ? `Anbau: ${CROPS[fs.anbau].name}` : fs.assigned.saeen ? 'Keine Frucht gewählt, es wird nicht gesät' : 'Keine Frucht gewählt'));
      }
      tb.appendChild(el('tr', {},
        el('td', { class: 'nowrap' }, el('div', {}, def.name), el('div', { class: 'muted' }, `${KIND_LABEL[def.kind]} · ${formatHa(def.areaHa)} ha`),
          fs.endsAt !== null ? el('div', { class: 'neg small' }, `Pacht endet ${formatDate(fs.endsAt)}`) : null),
        el('td', {}, stageLabel(def, fieldStage(def, fs, day), fs)),
        el('td', {}, el('span', { class: 'chip-auto' + (isAuto(fs) ? ' on' : '') }, isAuto(fs) ? 'Automatik' : 'nicht zugeordnet'), auto),
        el('td', {}, button('Zeigen', () => { ctx.closeWindow(); api.showField(def.id); }))));
    }
    out.appendChild(el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Feld'), el('th', {}, 'Zustand'), el('th', {}, 'Bewirtschaftung'), el('th', {}))), tb));
    commit();
  };

  render();
  return { title: 'Feldübersicht', body: content, dispose: subs(store, [['fields', () => refresh(true)], ['day', () => refresh(false)]]) };
}

// ---------------- Lager ----------------
/** Lager am Hof (Ernten), Vorräte der eigenen Betriebe und die Abnehmer, bei denen die Ware bezahlt wird. */
export function storageWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  const cells = new Map<string, HTMLElement>();
  const cell = (key: string): HTMLElement => { const b = el('b'); cells.set(key, b); return b; };
  const betriebe = el('div', { class: 'fleetfields' });
  const showBuyer = (b: (typeof store.map.abnehmer)[number]) =>
    button('Zeigen', () => { ctx.closeWindow(); api.centerOn(b.x, b.y, 1.6); store.select({ type: 'abnehmer', id: b.id }); });
  const refresh = () => {
    for (const [key, b] of cells) b.textContent = `${formatHa(store.state.storage[key as keyof typeof store.state.storage])} t`;
    const mine = store.map.abnehmer.filter((b) => store.state.betriebe[b.id]);
    const rows = mine.flatMap((b) => {
      const stock = store.state.betriebe[b.id]!.stock;
      const text = GOOD_IDS.filter((g) => (stock[g] ?? 0) > 0).map((g) => `${formatHa(stock[g]!)} t ${GOODS[g].name}`).join(', ');
      return text
        ? [el('div', { class: 'fleetfield' }, el('span', {}, el('b', {}, b.label), el('div', { class: 'muted' }, text)), el('div', { class: 'btnrow' }, showBuyer(b)))]
        : [];
    });
    betriebe.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted' }, mine.length
      ? 'In deinen Betrieben liegt gerade keine Ware.'
      : 'Du hast noch keinen Betrieb. Kaufen kannst du sie im Rathaus unter „Betriebe“.')]));
  };
  const vans = store.state.machines.filter((m) => MACHINES[m.type].actions.includes('transport') && m.betrieb === null).length;
  const buyerSection = (kind: BuyerKind): HTMLElement[] => [
    el('h3', {}, BUYERS[kind].plural),
    el('div', { class: 'fleetfields' }, ...store.map.abnehmer.filter((b) => b.kind === kind).map((b) =>
      el('div', { class: 'fleetfield' },
        el('span', {}, el('b', {}, b.label), el('div', { class: 'muted' }, `${b.name}, ${b.address}`)),
        el('div', { class: 'btnrow' }, showBuyer(b))))),
    el('p', {}, `Hier bekommst du ${aufzaehlung(BUYERS[kind].goods.map((g) => `${formatEuro(GOODS[g].pricePerT)} je t ${GOODS[g].name}`))}.`),
  ];
  const body = el('div', {},
    el('table', {},
      el('tbody', {},
        ...RAW_GOOD_IDS.map((g) => el('tr', {}, el('td', {}, GOODS[g].name), el('td', { class: 'num' }, cell(g)),
          el('td', { class: 'muted' }, g === 'holz'
            ? 'Der Harvester bringt es direkt zum Holzbetrieb. Nur wenn es dort niemand annimmt, kommt es ins Lager, und der Lieferwagen fährt es später hin.'
            : g === 'heu'
              ? `Trocknet nach dem Mähen ${GRAS.dryDays} Tage auf der Wiese, kommt dann ins Lager und wird erst beim Pferdehof bezahlt.`
              : `Bringt beim Ernten kein Geld, kommt ins Lager und wird erst beim Abnehmer bezahlt: ${abnehmerArten(g)}.`))))),
    el('h3', {}, 'In deinen Betrieben'),
    betriebe,
    ...BUYER_KINDS.filter((k) => BUYERS[k].goods.length).flatMap(buyerSection),
    el('p', { class: 'muted' }, vans
      ? `Dem Hof ${vans === 1 ? 'ist ein Lieferwagen' : `sind ${vans} Lieferwagen`} zugeordnet. ${vans === 1 ? 'Er holt' : 'Jeder holt'} die Ernte mit dem größten Vorrat und fährt sie nach deiner Verteilung zu den Abnehmern.`
      : 'Dem Hof ist kein Lieferwagen zugeordnet: Die Ernten bleiben liegen.'));
  refresh();
  return { title: 'Lager am Hof', body, dispose: subs(store, [['storage', refresh]]) };
}

// ---------------- Verteilung ----------------
/** Je Ware festlegen, welcher Anteil wohin geliefert wird. */
export function verteilungWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  const body = el('div');
  /** Nur neu zeichnen, wenn sich Besitz oder Einstellung ändern: sonst gingen Eingaben verloren. */
  const sig = (): string => JSON.stringify([store.state.verteilung, Object.keys(store.state.betriebe), store.state.tankstellen, store.world.rivals().map((r) => [r.name, r.betriebe.map((b) => b.id), r.tankstellen])]);
  let shown = '';
  /** Wo die eigenen Fahrzeuge tanken; wirkt sofort, ohne „Speichern“. */
  const tanken = (): HTMLElement => {
    const select = el('select', { 'aria-label': 'Tankstelle für deine Fahrzeuge', onchange: (e: Event) => {
      const r = store.setTankwahl((e.target as HTMLSelectElement).value || null);
      ctx.api.playSfx(r.ok ? 'confirm' : 'error');
    } },
    el('option', { value: '' }, 'Nächste Tankstelle'),
    ...store.map.stations.map((s) => {
      const own = store.state.tankstellen.includes(s.id);
      const owner = own ? 'deine' : store.world.tankstelleOwner(s.id)?.name;
      return el('option', { value: s.id }, `${s.name}, ${s.address.split(',')[0]} · ${formatEuroL(own ? TANKSTELLE.einkaufPerL : FUEL_PRICE_PER_L)}${owner ? ` (${owner})` : ''}`);
    }));
    select.value = store.state.tankwahl ?? '';
    return el('div', { class: 'tankwahl' }, el('h3', {}, 'Tanken'), el('label', {}, 'Deine Fahrzeuge tanken: ', select),
      el('p', { class: 'muted' }, 'Gilt sofort, ab dem nächsten leeren Tank.'));
  };
  const render = () => {
    shown = sig();
    body.replaceChildren(
      tanken(),
      el('h3', {}, 'Waren'),
      el('p', { class: 'muted' }, 'Je Ware: welcher Anteil wohin geht. Die Einstellung gilt für alle deine Fahrzeuge und ab der nächsten Abfahrt. Nimmt ein Ziel gerade nichts an, geht die Ladung an die anderen.'),
      verteilungForm(store, GOOD_IDS, () => { ctx.api.playSfx('confirm'); render(); }));
  };
  const onChange = () => { if (sig() !== shown) render(); };
  render();
  return { title: 'Verteilung', body, dispose: subs(store, [['verteilung', onChange], ['rivals', onChange]]) };
}

// ---------------- Statistik ----------------
/** Einnahmen und Ausgaben nach Quelle, je Spieljahr oder insgesamt. */
export function statsWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  let year: number | 'gesamt' = yearOf(store.state.day);
  const tables = el('div');
  const summary = el('div', { class: 'statsum' });
  const euro = (v: number): string => formatEuro(Math.round(v) || 0); // || 0: kein „−0 €“

  const block = (title: string, keys: readonly LedgerKey[], totals: Record<LedgerKey, number>, sign: 1 | -1, cls: string): HTMLElement => {
    const rows = keys.map((k) => ({ k, v: totals[k] * sign })).sort((a, b) => b.v - a.v);
    const max = Math.max(1, ...rows.map((r) => r.v));
    return el('div', {},
      el('h3', {}, title),
      el('table', {}, el('tbody', {}, ...rows.map((r) => el('tr', { class: r.v === 0 ? 'muted' : '' },
        el('td', {}, LEDGER_LABEL[r.k]),
        el('td', { class: 'barcell' }, el('span', { class: `statbar ${cls}` }, el('i', { style: `width:${Math.round((Math.max(0, r.v) / max) * 100)}%` }))),
        el('td', { class: 'num' }, euro(r.v)))))));
  };

  const render = () => {
    const totals = ledgerTotals(store.state, year === 'gesamt' ? undefined : year);
    const income = INCOME_KEYS.reduce((a, k) => a + totals[k], 0);
    const expense = -EXPENSE_KEYS.reduce((a, k) => a + totals[k], 0);
    const result = income - expense;
    summary.replaceChildren(
      el('div', { class: 'row' }, el('span', {}, 'Einnahmen'), el('b', {}, euro(income))),
      el('div', { class: 'row' }, el('span', {}, 'Ausgaben'), el('b', {}, euro(expense))),
      el('div', { class: 'row' }, el('span', {}, 'Ergebnis'), el('b', { class: result < 0 ? 'neg' : 'good' }, euro(result))));
    tables.replaceChildren(
      block('Einnahmen', INCOME_KEYS, totals, 1, 'in'),
      // Allein kauft niemand Ware bei Mitspielern: Die Zeile entfällt, die Summe bleibt
      block('Ausgaben', ctx.session.art === 'einzel' ? EXPENSE_KEYS.filter((k) => k !== 'wareneinkauf') : EXPENSE_KEYS, totals, -1, 'out'));
  };

  const years = yearOf(store.state.day);
  const select = el('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; year = v === 'gesamt' ? v : Number(v); render(); } },
    ...Array.from({ length: years }, (_, i) => el('option', { value: String(i + 1) }, `Jahr ${i + 1}`)),
    el('option', { value: 'gesamt' }, 'Gesamt'));
  select.value = String(year);
  render();
  const body = el('div', {},
    el('div', { class: 'filters' }, 'Zeitraum:', select),
    summary, tables,
    el('p', { class: 'muted' }, 'Mais, Heu, Gerste, Weizen, Raps, Kartoffeln und Holz zählen erst, wenn sie beim Abnehmer abgeliefert sind, Brot, Bier, Fruchtsaft, Milch und Fleisch erst beim Verkauf. Gebucht wird im Spieljahr der Lieferung oder des Verkaufs.'));
  return { title: 'Wirtschaft', body, dispose: subs(store, [['money', render]]) };
}

// ---------------- Energie ----------------
/** Erzeugter Strom und Erlös vom Netzbetreiber, eigene Kraftwerke. */
export function stromWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  const body = el('div');
  const render = () => {
    const e = store.state.energie;
    const f = e.flows;
    const flowRow = (label: string, get: (x: typeof f.today) => number, fmt: (v: number) => string): HTMLElement =>
      el('tr', {}, el('td', {}, label), el('td', { class: 'num' }, fmt(get(f.today))), el('td', { class: 'num' }, fmt(get(f.yesterday))), el('td', { class: 'num' }, fmt(get(f.total))));
    const plants = store.map.kraftwerke.filter((k) => e.plants.includes(k.id));
    body.replaceChildren(
      el('p', {}, `Der Strom deiner Kraftwerke wird jeden Tag an den Netzbetreiber verkauft: ${Math.round(ENERGIE.feedInPricePerKwh * 100)} ct je kWh.`),
      el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, ''), el('th', { class: 'num' }, 'Heute'), el('th', { class: 'num' }, 'Gestern'), el('th', { class: 'num' }, 'Gesamt'))),
        el('tbody', {},
          flowRow('Erzeugt und verkauft', (x) => x.produced, formatKwh),
          flowRow('Erlös', (x) => x.income, formatEuro))),
      el('h3', {}, 'Deine Kraftwerke'),
      el('div', { class: 'fleetfields' }, ...(plants.length ? plants.map((k) =>
        el('div', { class: 'fleetfield' },
          el('span', {}, el('b', {}, k.label), el('div', { class: 'muted' }, `${k.kw} kW · heute ${formatKwh(dailyYield(k, store.state.day))}`)),
          el('div', { class: 'btnrow' }, button('Zeigen', () => { ctx.closeWindow(); api.centerOn(k.x, k.y, 1.2); store.select({ type: 'kraftwerk', id: k.id }); }))))
        : [el('p', { class: 'muted' }, 'Du hast noch kein Kraftwerk. Kaufen kannst du eines unter „Kraftwerke“.')])));
  };
  render();
  return { title: 'Strom', body, dispose: subs(store, [['energy', render]]) };
}

/** Alle Kraftwerke der Gemeinde: kaufen und anzeigen. */
export function kraftwerkeWindow(ctx: Ctx): WindowContent {
  const { store, api } = ctx;
  const list = el('div', { class: 'fleetfields' });
  const msg = el('div', { class: 'err' });
  const render = () => {
    list.replaceChildren(...store.map.kraftwerke.map((k) => {
      const owned = store.state.energie.plants.includes(k.id);
      const price = plantPrice(k);
      const holder = store.world.kraftwerkOwner(k.id);
      return el('div', { class: 'fleetfield' },
        el('span', {}, el('b', {}, k.label),
          el('div', { class: 'muted' }, `${ENERGIE.kindName[k.kind]} · ${k.kw} kW · ca. ${formatKwh(yearlyYield(k))} im Jahr`),
          el('div', {}, owned ? el('span', { class: 'good' }, 'Gehört dir') : holder ? `Gehört ${holder.name}` : `Kaufpreis ${formatEuro(price)}`)),
        el('div', { class: 'btnrow' },
          button('Zeigen', () => { ctx.closeWindow(); api.centerOn(k.x, k.y, 1.2); store.select({ type: 'kraftwerk', id: k.id }); }),
          owned || holder ? null : button('Kaufen', () => {
            if (!confirm(`${k.label} für ${formatEuro(price)} kaufen?`)) return;
            const r = store.buyKraftwerk(k.id);
            api.playSfx(r.ok ? 'confirm' : 'error');
            msg.textContent = r.ok ? '' : r.reason ?? '';
          }, { disabled: store.state.money < price })));
    }));
  };
  render();
  const body = el('div', {},
    el('p', {}, 'Solarfelder und das Windkraftwerk stehen an echten Standorten in der Gemeinde. Sie sind für das Spiel verkleinert. Solar liefert im Sommer, Wind im Winter.'),
    list, msg,
    el('p', { class: 'muted' }, `Der Strom eines gekauften Kraftwerks wird jeden Tag an den Netzbetreiber verkauft (${Math.round(ENERGIE.feedInPricePerKwh * 100)} ct je kWh).`));
  const holders = () => store.map.kraftwerke.map((k) => store.world.kraftwerkOwner(k.id)?.id ?? '').join();
  let shownHolders = holders();
  const onRivals = () => {
    const h = holders();
    if (h === shownHolders) return;
    shownHolders = h;
    render();
  };
  return { title: 'Kraftwerke', body, dispose: subs(store, [['energy', render], ['money', render], ['rivals', onRivals]]) };
}

// ---------------- Auswertung ----------------
/** Vergleich aller Spieler nach Vermögen. */
export function auswertungWindow(ctx: Ctx): WindowContent {
  const { store } = ctx;
  const body = el('div');
  const hofName = (id: string) => `Hof in ${store.map.hoefe.find((h) => h.id === id)?.place ?? id}`;
  const render = () => {
    const rows = [
      { me: true, name: ctx.session.art === 'mehr' ? ctx.session.name : '', hofId: store.state.hofId, score: scoreOf(store), away: null as number | null },
      ...store.world.rivals().map((r) => ({ me: false, name: r.name, hofId: r.hofId, score: r.score, away: r.awayMinutes })),
    ].sort((a, b) => b.score.vermoegen - a.score.vermoegen);
    const tb = el('tbody');
    rows.forEach((r, i) => {
      tb.appendChild(el('tr', { class: r.me ? 'me' : '' },
        el('td', { class: 'num' }, `${i + 1}.`),
        el('td', {}, r.name),
        el('td', {}, hofName(r.hofId)),
        el('td', { class: 'num' }, formatEuro(r.score.vermoegen)),
        el('td', { class: 'num' }, formatEuro(r.score.geld)),
        el('td', { class: 'num' }, formatEuro(r.score.einnahmen)),
        el('td', { class: 'num' }, formatHa(r.score.flaecheHa)),
        el('td', { class: 'num' }, String(r.score.maschinen)),
        el('td', { class: 'num' }, String(r.score.kraftwerke)),
        el('td', { class: 'num' }, String(r.score.betriebe)),
        el('td', {}, r.away === null ? 'online' : `getrennt seit ${r.away} min`)));
    });
    body.replaceChildren(
      el('table', { class: 'auswertung' },
        el('thead', {}, el('tr', {},
          el('th', { class: 'num' }, 'Platz'), el('th', {}, 'Spieler'), el('th', {}, 'Hof'), el('th', { class: 'num' }, 'Vermögen'), el('th', { class: 'num' }, 'Geld'),
          el('th', { class: 'num' }, 'Einnahmen gesamt'), el('th', { class: 'num' }, 'Fläche (ha)'), el('th', { class: 'num' }, 'Maschinen'), el('th', { class: 'num' }, 'Kraftwerke'), el('th', { class: 'num' }, 'Betriebe'), el('th', {}, 'Status'))),
        tb),
      el('p', { class: 'muted' }, 'Vermögen: Geld plus Wert von Maschinen, Kraftwerken, Betrieben, Lager und Saatgut. Wer 30 Minuten getrennt ist, scheidet aus.'));
  };
  render();
  return { title: 'Auswertung', body, dispose: subs(store, [['rivals', render]]) };
}
