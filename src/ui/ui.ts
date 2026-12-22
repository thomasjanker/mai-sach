import {
  BETRIEB_PRICE, BUYERS, BUYER_KINDS, CROPS, CROP_IDS, ENERGIE, FERT_PER_HA, FERT_YIELD_BONUS, GASTSTAETTE, GOODS, MACHINES, OVERRIPE_AFTER_DAYS, PRODUCT_IDS,
  RAW_GOOD_IDS, SELL_FACTOR, VERARBEITUNG, type ActionId, type CropId,
} from '../config/balance';
import { deliveryAccepted, ownsVerarbeiter } from '../core/betriebe';
import { stockTotal } from '../core/stock';
import { formatDate, formatMonths, monthName, monthOf } from '../core/clock';
import type { FieldState } from '../core/types';
import { actionsForKind, checkAction, fieldStage, leaseYearEnd, ripeDay, rentPerYear, yieldFactor } from '../core/fields';
import { formatEuro, formatHa, formatKwh } from '../core/format';
import { consumersOf, dailyYield, plantPrice, shareSum, storeCapacity, yearlyYield } from '../core/energy';
import { seedShortages } from '../core/auto';
import type { GameStore } from '../core/store';
import type { FieldKind } from '../core/mapTypes';
import type { GameApi } from '../game';
import { button, el, setClickHook } from './dom';
import { icon, type IconName } from './icons';
import { ACTION_LABEL, KIND_LABEL, betriebInfo, cargoText, fuelText, growTitle, machineLabel, machineStatus, stageLabel } from './labels';
import { checkPlan, occupancy, planIndex, planYears } from '../core/plan';
import { utilization } from '../core/usage';
import { planPie } from './pie';
import { usageMini, usageView } from './usage';
import {
  auswertungWindow, fieldOverviewWindow, fleetWindow, helpWindow, kraftwerkeWindow, stromWindow, machineShopWindow, statsWindow, storageWindow, mailWindow, seedWindow, settingsWindow, townHallWindow,
  type Ctx, type WindowContent, type WindowId,
} from './windows';

export function createUI(store: GameStore, api: GameApi, root: HTMLElement, session: { name: string; leave(): void; endAll(): void }): void {
  root.replaceChildren();
  setClickHook(() => api.playSfx('click'));

  // ---------- Fenster ----------
  let win: { id: WindowId; el: HTMLElement; content: WindowContent } | null = null;
  const ctx: Ctx = { store, api, closeWindow: () => closeWindow(), me: session.name, leave: () => session.leave(), endAll: () => session.endAll() };

  function closeWindow(): boolean {
    if (!win) return false;
    win.content.dispose?.();
    win.el.remove();
    win = null;
    return true;
  }
  function openWindow(id: WindowId): void {
    closePopup();
    const was = win?.id;
    closeWindow();
    if (was === id) return;
    const content = { saatgut: seedWindow, maschinen: machineShopWindow, fuhrpark: fleetWindow, lager: storageWindow, felder: fieldOverviewWindow, rathaus: townHallWindow, statistik: statsWindow, auswertung: auswertungWindow, post: mailWindow, einstellungen: settingsWindow, anleitung: helpWindow, strom: stromWindow, kraftwerke: kraftwerkeWindow }[id](ctx);
    const w = el('div', { class: 'window' },
      el('div', { class: 'head' }, el('h2', {}, content.title), button('✕', () => closeWindow())),
      el('div', { class: 'body' }, content.body));
    root.appendChild(w);
    win = { id, el: w, content };
  }

  // ---------- Oberleiste ----------
  const dateEl = el('span', { class: 'date' });
  const areaEl = el('span');
  const revEl = el('span');
  const moneyEl = el('span', { class: 'money' });
  const rivalEl = el('span', { class: 'rival', title: 'Vermögen: Geld plus Wert von Maschinen, Kraftwerken, Betrieben, Lager und Saatgut' });
  root.appendChild(el('div', { id: 'topbar', class: 'panel' },
    el('span', { class: 'title' }, el('img', { class: 'crest', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }), 'Maisacher Leben'),
    el('div', { class: 'mid' }, dateEl, rivalEl),
    el('div', { class: 'right' }, areaEl, revEl, moneyEl, button('?', () => openWindow('anleitung'), { title: 'Anleitung' }), button('⚙', () => openWindow('einstellungen'), { title: 'Einstellungen' }))));
  const refreshBar = () => {
    const s = store.state;
    dateEl.textContent = formatDate(s.day);
    areaEl.textContent = `Fläche: ${formatHa(store.ownedAreaHa())} ha`;
    revEl.textContent = `Einnahmen gesamt: ${formatEuro(s.totalRevenue)}`;
    const m = Math.round(s.money);
    moneyEl.textContent = formatEuro(m) + (m < 0 ? ' (Dispo)' : '');
    moneyEl.classList.toggle('neg', m < 0);
  };
  const refreshRival = () => {
    const best = [...store.world.rivals()].sort((a, b) => b.score.vermoegen - a.score.vermoegen)[0];
    rivalEl.textContent = best ? `Bester Konkurrent: ${best.name} · ${formatEuro(best.score.vermoegen)}` : 'Noch keine Mitspieler';
  };
  for (const e of ['day', 'money', 'fields'] as const) store.on(e, refreshBar);
  store.on('rivals', refreshRival);
  refreshRival();
  refreshBar();

  // ---------- Linke Leiste: Symbole, die Menüs klappen beim Klick auf ----------
  /** Knopf, der nur ein Symbol zeigt; der Name steht im Mouse-Over. */
  const iconButton = (name: IconName, label: string, onClick: () => void): HTMLButtonElement => {
    const b = button(icon(name), onClick, { class: 'iconbtn', title: label });
    b.setAttribute('aria-label', label);
    return b;
  };
  type MenuId = 'hof' | 'energie';
  let openMenu: MenuId | null = null;
  const menuButtons: Record<MenuId, HTMLButtonElement> = {
    hof: iconButton('hof', 'Bauernhofverwaltung', () => showMenu(openMenu === 'hof' ? null : 'hof')),
    energie: iconButton('energie', 'Energieverwaltung', () => showMenu(openMenu === 'energie' ? null : 'energie')),
  };
  const badge = el('span', { class: 'badge' });
  const stockCells = new Map<CropId, HTMLElement>();
  const stockGrid = el('span', { class: 'stock' }, ...CROP_IDS.map((id) => {
    const cell = el('span', { class: 'cell' });
    stockCells.set(id, cell);
    return cell;
  }));
  const seedBtn = button(el('span', {}, 'Saatgut', stockGrid), () => openWindow('saatgut'));
  const storeItems = [
    ...RAW_GOOD_IDS.map((g) => ({ key: g, short: GOODS[g].short, name: GOODS[g].name, color: GOODS[g].color })),
    { key: 'duenger' as const, short: 'D', name: 'Dünger', color: '#8a6f3d' },
  ];
  const storeCells = storeItems.map(() => el('span', { class: 'cell' }));
  const storageBtn = button(el('span', {}, 'Lager', el('span', { class: 'stock' }, ...storeCells)), () => openWindow('lager'));
  const refreshStorage = () => {
    const st = store.state.storage;
    storeItems.forEach((it, i) => storeCells[i]!.replaceChildren(el('i', { style: `background:${it.color}` }), `${it.short} ${formatHa(st[it.key])}`));
    storageBtn.title = `Lager am Hof\n${storeItems.map((it) => `${it.name}: ${formatHa(st[it.key])} t`).join('\n')}`;
  };
  store.on('storage', refreshStorage);
  refreshStorage();
  /** Vorrat anzeigen; blinkt, wenn ein Feld bestellt werden soll und das Saatgut nicht reicht. */
  const refreshSeed = () => {
    const short = seedShortages(store);
    const missing = new Set(short.map((s) => s.crop));
    for (const id of CROP_IDS) {
      const cell = stockCells.get(id)!;
      cell.replaceChildren(el('i', { style: `background:${CROPS[id].planColor}` }), `${CROPS[id].name[0]} ${formatHa(store.state.seeds[id])}`);
      cell.classList.toggle('short', missing.has(id));
    }
    const names = (ids: string[]) => ids.map((f) => store.fieldById.get(f)?.name ?? f).join(', ');
    seedBtn.classList.toggle('blink', short.length > 0);
    menuButtons.hof.classList.toggle('blink', short.length > 0); // auch bei zugeklapptem Menü sichtbar
    seedBtn.title = short.length
      ? short.map((s) => `Saatgut fehlt: ${CROPS[s.crop].name} für ${names(s.fieldIds)} (${formatHa(s.need)} ha nötig, ${formatHa(s.have)} ha vorhanden)`).join('\n')
      : CROP_IDS.map((id) => `${CROPS[id].name}: ${formatHa(store.state.seeds[id])} ha`).join('\n');
  };
  for (const e of ['seeds', 'fields', 'day', 'machines'] as const) store.on(e, refreshSeed);
  refreshSeed();
  // Strom-Anzeige der Energie-Ansicht
  const powerCells = [el('span', { class: 'cell' }), el('span', { class: 'cell' })];
  const powerBtn = button(el('span', {}, 'Strom', el('span', { class: 'stock one' }, ...powerCells)), () => openWindow('strom'));
  const refreshPower = () => {
    const e = store.state.energie;
    powerCells[0]!.replaceChildren(el('i', { style: 'background:#f2b632' }), `Lager ${formatKwh(e.stored)}`);
    powerCells[1]!.replaceChildren(el('i', { style: 'background:#8bbf4a' }), `Heute ${formatKwh(e.flows.today.produced)}`);
    powerBtn.title = `Stromlager ${formatKwh(e.stored)} von ${formatKwh(storeCapacity(e))}\nErzeugung heute ${formatKwh(e.flows.today.produced)}\nGestern ${formatKwh(e.flows.yesterday.produced)}`;
  };
  store.on('energy', refreshPower);
  refreshPower();
  const menu = el('div', { id: 'menu', class: 'panel' });
  menu.hidden = true;
  const menus: Record<MenuId, { title: string; items: HTMLElement[] }> = {
    hof: {
      title: 'Bauernhofverwaltung',
      items: [
        seedBtn,
        storageBtn,
        button('Maschinen', () => openWindow('maschinen')),
        button('Felder', () => openWindow('felder')),
        button('Fuhrpark', () => openWindow('fuhrpark')),
        button('Rathaus', () => openWindow('rathaus')),
      ],
    },
    energie: { title: 'Energieverwaltung', items: [powerBtn, button('Kraftwerke', () => openWindow('kraftwerke'))] },
  };
  /** Ein Menü aufklappen (das andere schließt sich) oder mit null beide zuklappen. */
  function showMenu(id: MenuId | null): void {
    openMenu = id;
    menu.hidden = !id;
    for (const [key, b] of Object.entries(menuButtons)) {
      b.classList.toggle('active', key === id);
      b.setAttribute('aria-expanded', String(key === id));
    }
    if (id) menu.replaceChildren(el('h3', {}, menus[id].title), ...menus[id].items);
  }
  showMenu(null);
  const mailBtn = iconButton('post', 'Postfach', () => openWindow('post'));
  mailBtn.appendChild(badge);
  root.append(el('div', { id: 'iconbar' },
    menuButtons.hof, menuButtons.energie,
    iconButton('statistik', 'Statistik', () => openWindow('statistik')),
    iconButton('auswertung', 'Auswertung', () => openWindow('auswertung')),
    mailBtn), menu);
  const refreshBadge = () => {
    const n = store.unreadCount();
    badge.textContent = n > 0 ? String(n) : '';
  };
  store.on('mail', refreshBadge);
  refreshBadge();

  // ---------- Kartennavigation ----------
  const b = store.map.bounds;
  const mini = document.createElement('canvas');
  mini.width = 240;
  mini.height = Math.round((240 * (b.maxY - b.minY)) / (b.maxX - b.minX));
  mini.getContext('2d')!.drawImage(api.l0Canvas, 0, 0, mini.width, mini.height);
  const viewBox = el('div', { class: 'view' });
  const miniWrap = el('div', { class: 'mini' }, mini, viewBox);
  const miniMove = (ev: PointerEvent) => {
    const r = miniWrap.getBoundingClientRect();
    const x = b.minX + ((ev.clientX - r.left) / r.width) * (b.maxX - b.minX);
    const y = b.minY + ((ev.clientY - r.top) / r.height) * (b.maxY - b.minY);
    api.centerOn(x, y);
  };
  miniWrap.addEventListener('pointerdown', (ev) => {
    miniWrap.setPointerCapture(ev.pointerId);
    miniMove(ev);
  });
  miniWrap.addEventListener('pointermove', (ev) => {
    if (miniWrap.hasPointerCapture(ev.pointerId)) miniMove(ev);
  });
  const nav = el('div', { id: 'nav', class: 'panel' }, miniWrap,
    el('div', { class: 'buttons' },
      button('+', () => api.zoomBy(1.4)), button('−', () => api.zoomBy(1 / 1.4)),
      button('Hof', () => api.centerOn(store.hof.x, store.hof.y, 1.5))));
  const navButton = iconButton('karte', 'Karte', () => showNav(nav.hidden));
  navButton.id = 'navtoggle';
  function showNav(open: boolean): void {
    nav.hidden = !open;
    navButton.classList.toggle('active', open);
    navButton.setAttribute('aria-expanded', String(open));
  }
  showNav(false);
  root.append(nav, navButton);
  const tickView = () => {
    requestAnimationFrame(tickView);
    if (nav.hidden) return;
    const v = api.getView();
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const x0 = Math.max(0, (v.minX - b.minX) / w), y0 = Math.max(0, (v.minY - b.minY) / h);
    const x1 = Math.min(1, (v.maxX - b.minX) / w), y1 = Math.min(1, (v.maxY - b.minY) / h);
    Object.assign(viewBox.style, {
      left: `${x0 * mini.width}px`, top: `${y0 * mini.height}px`,
      width: `${Math.max(4, (x1 - x0) * mini.width - 4)}px`, height: `${Math.max(4, (y1 - y0) * mini.height - 4)}px`,
    });
  };
  requestAnimationFrame(tickView);

  root.appendChild(el('div', { id: 'attribution' }, 'Kartendaten © OpenStreetMap-Mitwirkende (ODbL)'));

  // ---------- Auswahlpanel ----------
  const sel = el('div', { id: 'selpanel', class: 'panel', style: 'display:none' });
  root.appendChild(sel);
  let machineStatusEl: HTMLElement | null = null;
  let ripeEl: HTMLElement | null = null;
  const ripeText = (fs: FieldState): string => {
    const day = store.state.day;
    const left = ripeDay(fs) - day;
    const days = (n: number): string => `${n} ${n === 1 ? 'Tag' : 'Tagen'}`;
    if (left > 0) {
      const pct = Math.round(Math.min(1, (day - fs.sownAt) / CROPS[fs.crop!].growDays) * 100);
      return `Reift in ${days(left)} (${pct} %), erntereif ab ${formatDate(ripeDay(fs))}`;
    }
    const full = OVERRIPE_AFTER_DAYS + left;
    return full > 0 ? `Erntereif seit ${days(-left)}, voller Ertrag noch ${days(full)}` : `Überreif seit ${days(-left - OVERRIPE_AFTER_DAYS)}`;
  };
  let machineFuelEl: HTMLElement | null = null;
  let machineUsage: ReturnType<typeof usageView> | null = null;
  let machineShown: { id: string; status: string } | null = null;
  let buyShown: { button: HTMLButtonElement; price: number } | null = null;
  /** Kaufknopf eines Betriebs an den Kontostand anpassen, ohne das Auswahlfeld neu zu zeichnen. */
  const refreshBuy = () => {
    if (!buyShown) return;
    const poor = store.state.money < buyShown.price;
    buyShown.button.disabled = poor;
    buyShown.button.title = poor ? 'Nicht genug Geld' : '';
  };

  const machineStatusText = (): string => {
    const s = store.selection;
    const m = s?.type === 'machine' ? store.state.machines.find((x) => x.id === s.id) : undefined;
    return m ? machineStatus(store, m) : '';
  };

  let planMonth: number | null = null; // im Anbauplan angewählter Monat
  let planYearView: number | null = null; // angezeigtes Planjahr der Fruchtfolge (null = laufendes)

  const planSection = (fieldId: string): HTMLElement => {
    const fs = store.state.fields[fieldId]!;
    const day = store.state.day;
    const years = planYears(fs.plan);
    const curYear = Math.floor(planIndex(fs, day) / 12);
    const view = Math.min(planYearView ?? curYear, years - 1);
    const base = view * 12;
    const multi = years > 1;
    const box = el('div', { class: 'plan' }, el('h4', {}, multi ? 'Fruchtfolge (Aussaat nach Monaten)' : 'Anbauplan (Aussaat nach Monaten)'));
    if (multi) {
      box.appendChild(el('div', { class: 'tabs small' }, ...Array.from({ length: years }, (_, y) =>
        button(`Jahr ${y + 1}${y === curYear ? ' (jetzt)' : ''}`, () => { planYearView = y; planMonth = null; renderSelection(); }, { class: y === view ? 'active' : '' }))));
    }
    box.appendChild(planPie(fs.plan, view, view === curYear ? monthOf(day) : null, planMonth, (m) => { planMonth = planMonth === m ? null : m; api.playSfx('select'); renderSelection(); }));
    box.appendChild(el('div', { class: 'chips' }, ...CROP_IDS.map((id) =>
      el('span', { class: 'chip', title: growTitle(id) }, el('i', { style: `background:${CROPS[id].planColor}` }), `${CROPS[id].name}: ${formatMonths(CROPS[id].sowMonths)}`))));
    box.appendChild(el('div', { class: 'muted' }, 'Kräftige Farbe: Aussaat · helle Farbe: belegt bis zur Ernte (E)'));
    if (planMonth === null) {
      box.appendChild(el('div', { class: 'muted' }, fs.plan.some((c) => c) ? 'Tippe einen Monat an, um den Plan zu ändern. Freie Monate kannst du jederzeit verplanen.' : 'Tippe einen Monat an und lege fest, was dann gesät wird. Das Feld ist dann gleich bis zur Ernte belegt.'));
    } else {
      const m = planMonth;
      const pos = base + m;
      const o = occupancy(fs.plan)[pos];
      const when = (i: number) => `${monthName(i % 12)}${multi ? `, Jahr ${Math.floor(i / 12) + 1}` : ''}`;
      if (o && fs.plan[pos] === null) {
        box.appendChild(el('div', {}, `${when(pos)}: ${CROPS[o.crop].name} wächst${o.harvest ? ', Ernte' : ''} (Aussaat ${when(o.sowMonth)})`));
        box.appendChild(button(`Aussaat ${when(o.sowMonth)} entfernen`, () => {
          const r = store.setPlanMonth(fieldId, o.sowMonth, null);
          api.playSfx(r.ok ? 'confirm' : 'error');
        }));
      } else {
        const options = CROP_IDS.filter((id) => CROPS[id].sowMonths.includes(m));
        const msg = el('div', { class: 'err' });
        const select = el('select', { onchange: (e: Event) => {
          const r = store.setPlanMonth(fieldId, pos, ((e.target as HTMLSelectElement).value || null) as CropId | null);
          api.playSfx(r.ok ? 'confirm' : 'error');
          if (!r.ok) { msg.textContent = r.reason; select.value = fs.plan[pos] ?? ''; }
        } }, el('option', { value: '' }, 'frei (noch offen)'), ...options.map((id) => {
          const fits = id === fs.plan[pos] || checkPlan(fs.plan, pos, id).ok;
          return el('option', { value: id, title: growTitle(id, { sowMonth: m }) }, `${CROPS[id].name} säen${fits ? '' : ' (belegt)'}`);
        }));
        select.value = fs.plan[pos] ?? '';
        select.title = options.map((id) => growTitle(id, { sowMonth: m })).join('\n\n');
        box.appendChild(el('label', {}, `${monthName(m)}:`, select));
        box.appendChild(msg);
        if (!options.length) box.appendChild(el('div', { class: 'muted' }, 'In diesem Monat kann nichts gesät werden.'));
      }
    }
    if (fs.assigned.saeen && !fs.plan.some((c) => c)) box.appendChild(el('div', { class: 'err' }, 'Ohne Plan wird nicht gesät.'));
    // Fruchtfolge: ein Jahr oder drei Jahre reihum
    if (!multi) {
      box.appendChild(el('div', { class: 'muted' }, 'Optional kannst du die Fruchtfolge um zwei Jahre erweitern: Jedes der drei Jahre bekommt dann seinen eigenen Anbau.'));
      box.appendChild(button('Fruchtfolge über 3 Jahre aktivieren', () => {
        const r = store.setPlanYears(fieldId, 3);
        api.playSfx(r.ok ? 'confirm' : 'error');
        planYearView = null;
        planMonth = null;
        renderSelection();
      }));
    } else {
      box.appendChild(el('div', { class: 'muted' }, `Die drei Jahre laufen reihum und wiederholen sich. Jetzt läuft Jahr ${curYear + 1}.`));
      box.appendChild(button('Auf ein Jahr verkürzen', () => {
        if (!confirm('Fruchtfolge auf ein Jahr verkürzen? Es bleibt nur der Plan des laufenden Jahres, die anderen beiden Jahre gehen verloren.')) return;
        const r = store.setPlanYears(fieldId, 1);
        api.playSfx(r.ok ? 'confirm' : 'error');
        planYearView = null;
        planMonth = null;
        renderSelection();
      }));
    }
    return box;
  };

  /** Pacht kündigen (zum Ende des Pachtjahres) oder die Kündigung zurücknehmen. */
  const leaseSection = (fieldId: string, name: string): HTMLElement => {
    const fs = store.state.fields[fieldId]!;
    const done = (r: { ok: boolean }) => api.playSfx(r.ok ? 'confirm' : 'error');
    if (fs.endsAt !== null) {
      return el('div', { class: 'leasebox' },
        el('div', { class: 'neg' }, `Pacht gekündigt, sie endet am ${formatDate(fs.endsAt)}`),
        el('div', { class: 'buttons' }, button('Kündigung zurücknehmen', () => done(store.revokeCancellation(fieldId)))));
    }
    return el('div', { class: 'leasebox' }, el('div', { class: 'buttons' }, button('Pacht kündigen', () => {
      const end = leaseYearEnd(fs, store.state.day);
      if (confirm(`Pacht für ${name} kündigen? Sie endet am ${formatDate(end)}. Bis dahin kannst du das Feld weiter nutzen, danach gehört es wieder der Gemeinde. Was dann noch wächst, geht verloren.`)) done(store.cancelLease(fieldId));
    })));
  };

  const automationSection = (fieldId: string, kind: FieldKind): HTMLElement => {
    const fs = store.state.fields[fieldId]!;
    const box = el('div', { class: 'auto' }, el('h4', {}, 'Automatik'));
    const done = (r: { ok: boolean }) => api.playSfx(r.ok ? 'confirm' : 'error');
    for (const action of actionsForKind(kind)) {
      const machines = store.state.machines.filter((x) => MACHINES[x.type].actions.includes(action));
      if (!machines.length) {
        box.appendChild(el('div', { class: 'muted' }, `${ACTION_LABEL[action]}: keine passende Maschine`));
        continue;
      }
      // Auswahl als Liste mit Auslastung statt Dropdown: der Vergleich der Maschinen steht gleich daneben
      const current = fs.assigned[action] ?? '';
      const option = (id: string, content: (Node | string)[]) =>
        button(el('span', { class: 'opt-row' }, el('span', { class: 'opt-mark' }, current === id ? '●' : '○'), ...content),
          () => done(store.assignMachine(fieldId, action, id || null)), { class: 'opt' + (current === id ? ' sel' : '') });
      box.appendChild(el('div', { class: 'picker' },
        el('div', { class: 'picker-label' }, `${ACTION_LABEL[action]}:`),
        option('', [el('span', { class: 'opt-name' }, 'keine Maschine')]),
        ...machines.map((x) => {
          const n = store.fieldsOfMachine(x.id).length;
          return option(x.id, [
            el('span', { class: 'opt-name' }, machineLabel(x), n ? el('span', { class: 'opt-sub' }, `${n} ${n === 1 ? 'Feld' : 'Felder'} zugeordnet`) : null),
            usageMini(x),
          ]);
        })));
    }
    if (kind === 'acker') box.appendChild(planSection(fieldId));
    return box;
  };

  /** Alles, was das Feld-Auswahlfeld anzeigt: ändert sich nichts, wird bei schneller Zeit nicht neu gezeichnet. */
  const selectionSig = (): string => {
    const s = store.selection;
    if (s?.type !== 'field') return '';
    const def = store.fieldById.get(s.id);
    if (!def) return '';
    const fs = store.state.fields[s.id];
    const day = store.state.day;
    return JSON.stringify([
      fieldStage(def, fs, day), fs ? Math.round(yieldFactor(fs, day) * 100) : 0, fs?.crop, fs?.fertilized, fs?.owned, fs?.endsAt, fs?.assigned, fs?.plan, fs?.planStart,
      monthOf(day), planMonth, planYearView,
      store.state.machines.map((m) => [m.id, Math.round(utilization(m).auslastung * 100), store.fieldsOfMachine(m.id).length]),
    ]);
  };
  let shownSig = '';
  let pendingRender = false;
  const editingSelect = () => sel.contains(document.activeElement) && document.activeElement?.tagName === 'SELECT';
  /** Neu zeichnen, aber nie unter einer offenen Auswahlliste weg: sonst schließt sie sich bei schneller Zeit sofort wieder. */
  const refreshSelection = () => {
    if (editingSelect()) { pendingRender = true; return; }
    renderSelection();
  };
  sel.addEventListener('change', (e) => (e.target as HTMLElement).blur(), true);
  sel.addEventListener('focusout', () => {
    if (pendingRender) { pendingRender = false; setTimeout(refreshSelection, 0); }
  });

  const renderSelection = () => {
    sel.replaceChildren();
    shownSig = selectionSig();
    machineStatusEl = null;
    ripeEl = null;
    machineFuelEl = null;
    machineUsage = null;
    machineShown = null;
    buyShown = null;
    const s = store.selection;
    if (!s) { sel.style.display = 'none'; return; }
    sel.style.display = 'flex';
    if (s.type === 'machine') {
      const m = store.state.machines.find((x) => x.id === s.id);
      if (!m) { sel.style.display = 'none'; return; }
      const spec = MACHINES[m.type];
      machineStatusEl = el('div', {}, machineStatusText());
      machineFuelEl = el('span', { class: m.fuel / spec.tank < 0.2 ? 'neg' : '' }, fuelText(m));
      machineShown = { id: m.id, status: m.status };
      const mine = store.fieldsOfMachine(m.id);
      sel.append(el('h3', {}, spec.name), machineStatusEl,
        el('div', { class: 'row' }, el('span', {}, 'Tank'), machineFuelEl),
        (machineUsage = usageView(m)).el,
        el('div', {}, mine.length ? `Automatisch auf: ${mine.map((f) => f.name).join(', ')}` : 'Keinem Feld dauerhaft zugeordnet'));
      const hauler = spec.actions.includes('transport');
      if (stockTotal(m.cargo) > 0) sel.appendChild(el('div', {}, `Ladung: ${cargoText(m.cargo)}`));
      const hauls = spec.hauls ?? [];
      const fieldWork = spec.actions.some((a) => a !== 'transport');
      sel.appendChild(el('div', { class: 'muted' }, hauler
        ? `${spec.name} liefert ${hauls.map((g) => GOODS[g].name).join(', ').replace(/, ([^,]*)$/, ' und $1')} von selbst.`
          + (fieldWork ? ' Klicke auf eines deiner Felder, um ihm das Düngen dauerhaft zuzuordnen.' : '')
        : 'Klicke auf eines deiner Felder, um die Maschine dem Feld dauerhaft zuzuordnen.'));
      if (hauler) {
        sel.appendChild(el('div', { class: 'targets' },
          el('div', { class: 'muted' }, 'Beliefert (je Art abwechselnd):'),
          ...BUYER_KINDS.filter((kind) => BUYERS[kind].goods.some((g) => hauls.includes(g))).flatMap((kind) => {
            const carried = BUYERS[kind].goods.filter((g) => hauls.includes(g));
            return [
              el('div', { class: 'muted kind' }, `${BUYERS[kind].plural} (${carried.map((g) => GOODS[g].name).join(', ')})`),
              ...store.map.abnehmer.filter((b) => b.kind === kind).map((b) => {
                const holder = store.world.betriebOwner(b.id);
                const owner = store.state.betriebe[b.id] ? ' (deine)' : holder ? ` (${holder.name})` : '';
                const refused = carried.every((g) => !deliveryAccepted(store, b, g)) ? ' – nimmt nichts an' : '';
                return el('label', { class: 'setting' },
                  el('input', {
                    type: 'checkbox', checked: m.deliverTo.includes(b.id),
                    onchange: (e: Event) => {
                      const on = (e.target as HTMLInputElement).checked;
                      const r = store.setDeliverTargets(m.id, on ? [...m.deliverTo, b.id] : m.deliverTo.filter((x) => x !== b.id));
                      api.playSfx(r.ok ? 'confirm' : 'error');
                      renderSelection();
                    },
                  }), b.label + owner + refused);
              }),
            ];
          })));
      }
      const btns = el('div', { class: 'buttons' });
      if (m.status === 'anfahrt' || m.status === 'arbeit')
        btns.appendChild(button('Abbrechen', () => { const r = store.cancelJob(m.id); api.playSfx(r.ok ? 'confirm' : 'error'); }));
      if (m.status === 'bereit')
        btns.appendChild(button(`Verkaufen (+${formatEuro(spec.price * SELL_FACTOR)})`, () => {
          if (confirm(`${spec.name} wirklich verkaufen?`)) { const r = store.sellMachine(m.id); api.playSfx(r.ok ? 'confirm' : 'error'); }
        }));
      sel.appendChild(btns);
    } else if (s.type === 'abnehmer') {
      const b = store.abnehmerById(s.id);
      if (!b) { sel.style.display = 'none'; return; }
      const own = store.state.betriebe[b.id];
      const holder = own ? null : store.world.betriebOwner(b.id);
      const row = (label: string, value: string) => el('div', { class: 'row' }, el('span', {}, label), el('span', {}, value));
      sel.append(el('h3', {}, b.label), el('div', {}, b.name), el('div', { class: 'muted' }, b.address));
      if (own) sel.appendChild(el('div', { class: 'good' }, 'Gehört dir.'));
      else if (holder) {
        const open = holder.betriebe.find((x) => x.id === b.id)!.open;
        sel.append(el('div', {}, `Gehört ${holder.name}.`),
          el('div', { class: 'muted' }, open ? 'Nimmt Lieferungen von Mitspielern an.' : 'Nimmt keine Lieferungen von Mitspielern an.'));
      } else sel.appendChild(el('div', {}, 'Gehört niemandem.'));
      for (const g of BUYERS[b.kind].goods) sel.appendChild(row(`${GOODS[g].name}-Preis`, `${formatEuro(GOODS[g].pricePerT)}/t`));
      sel.append(el('div', { class: 'muted' }, 'Das zahlt der Betrieb bei jeder Lieferung, außer an deinen eigenen.'), el('div', {}, betriebInfo(b.kind)));
      if (own) {
        if (b.kind === 'baeckerei' || b.kind === 'brauerei') {
          const v = VERARBEITUNG[b.kind];
          sel.append(row(`${GOODS[v.product].name}-Lager`, `${formatHa(own.stock[v.product] ?? 0)} t`),
            row('Zugeteilter Strom', formatKwh(store.state.energie.accounts[b.id] ?? 0)),
            el('div', { class: 'muted' }, 'Strom für die Verarbeitung: erst der Anteil, den du diesem Betrieb an einem Kraftwerk zugeteilt hast, dann das Stromlager, sonst teurer Netzstrom.'));
        } else if (b.kind === 'gaststaette') {
          for (const g of PRODUCT_IDS) sel.appendChild(row(`${GOODS[g].name}-Vorrat`, `${formatHa(own.stock[g] ?? 0)} von ${GASTSTAETTE.capT} t`));
        }
        sel.appendChild(el('label', { class: 'setting' },
          el('input', {
            type: 'checkbox', checked: own.open,
            onchange: (e: Event) => {
              const r = store.setBetriebOpen(b.id, (e.target as HTMLInputElement).checked);
              api.playSfx(r.ok ? 'confirm' : 'error');
            },
          }), 'Lieferungen und Strom von Mitspielern annehmen'));
      } else if (!holder) {
        const price = BETRIEB_PRICE[b.kind];
        const msg = el('div', { class: 'err' });
        const buy = button(`${b.label} kaufen (${formatEuro(price)})`, () => {
          if (!confirm(`${b.label} für ${formatEuro(price)} kaufen?`)) return;
          const r = store.buyBetrieb(b.id);
          api.playSfx(r.ok ? 'confirm' : 'error');
          if (!r.ok) msg.textContent = r.reason;
        });
        buyShown = { button: buy, price };
        refreshBuy();
        sel.appendChild(el('div', { class: 'buttons' }, buy));
        if (b.kind === 'brauerei') sel.appendChild(el('div', { class: 'muted' }, 'Ein Kühllaster ist im Preis enthalten.'));
        sel.appendChild(msg);
      }
      sel.appendChild(el('div', { class: 'muted' }, b.kind !== 'gaststaette'
        ? `Traktoren mit Anhänger bringen ${BUYERS[b.kind].goods.map((g) => GOODS[g].name).join(' und ')} aus dem Lager von selbst hierher, wenn du ${b.label} im Auswahlfeld des Traktors als Ziel wählst.`
        : ownsVerarbeiter(store.state, store.map)
          ? 'Der Kühllaster bringt Brot und Bier aus deinen Betrieben hierher, wenn du die Gaststätte im Auswahlfeld des Kühllasters als Ziel wählst.'
          : 'Brot und Bier gibt es erst mit einer eigenen Bäckerei oder Brauerei.'));
    } else if (s.type === 'kraftwerk') {
      const k = store.kraftwerkById(s.id);
      if (!k) { sel.style.display = 'none'; return; }
      const plant = store.state.energie.plants[k.id];
      sel.append(el('h3', {}, k.label), el('div', { class: 'muted' }, `${ENERGIE.kindName[k.kind]}, ${k.name}`),
        el('div', { class: 'row' }, el('span', {}, 'Leistung'), el('span', {}, `${k.kw} kW`)),
        el('div', { class: 'row' }, el('span', {}, 'Ertrag heute'), el('span', {}, formatKwh(dailyYield(k, store.state.day)))),
        el('div', { class: 'row' }, el('span', {}, 'Ertrag im Jahr'), el('span', {}, `ca. ${formatKwh(yearlyYield(k))}`)));
      const plantHolder = store.world.kraftwerkOwner(k.id);
      if (!plant && plantHolder) {
        sel.appendChild(el('div', { class: 'muted' }, `Gehört ${plantHolder.name}.`));
      } else if (!plant) {
        const price = plantPrice(k);
        const msg = el('div', { class: 'err' });
        sel.append(
          el('div', { class: 'row' }, el('span', {}, 'Kaufpreis'), el('b', {}, formatEuro(price))),
          el('div', { class: 'muted' }, 'Dieses Kraftwerk gehört dir noch nicht. Nach dem Kauf erzeugt es Strom für deine Bäckereien und Brauerei oder für die deiner Mitspieler; was nicht gebraucht wird, geht ins Stromlager.'),
          el('div', { class: 'buttons' }, button(`Kaufen (${formatEuro(price)})`, () => {
            if (!confirm(`${k.label} für ${formatEuro(price)} kaufen?`)) return;
            const r = store.buyKraftwerk(k.id);
            api.playSfx(r.ok ? 'confirm' : 'error');
            msg.textContent = r.ok ? '' : r.reason ?? '';
          }, { disabled: store.state.money < price, title: store.state.money < price ? 'Nicht genug Geld' : '' })),
          msg);
      } else {
        const restEl = el('span', {});
        const refreshRest = () => { restEl.textContent = `${100 - shareSum(plant.shares)} %`; };
        sel.append(el('div', { class: 'good' }, 'Das Kraftwerk gehört dir.'), el('h4', { class: 'sub' }, 'Wer bekommt wie viel Strom?'),
          el('div', { class: 'muted' }, 'Anteil der Erzeugung je Abnehmer. Direkt zugeteilter Strom kommt ohne Verlust an; der Rest geht ins Stromlager (Verlust ' + Math.round(ENERGIE.storeLoss * 100) + ' %).'));
        let listed = 0;
        for (const b of consumersOf(store.map)) {
          const own = !!store.state.betriebe[b.id];
          const holder = own ? null : store.world.betriebOwner(b.id);
          // Ein Anteil an einen Betrieb ohne Besitzer bleibt sichtbar, damit er sich zurücknehmen lässt.
          if (!own && !holder && !plant.shares[b.id]) continue;
          listed++;
          const who = own ? 'deine' : holder ? `${holder.name}, ${(ENERGIE.salePricePerKwh * 100).toFixed(0)} ct/kWh` : 'ohne Besitzer';
          const pctEl = el('span', { class: 'pct' });
          const slider = el('input', { type: 'range', min: 0, max: 100, step: 5, value: plant.shares[b.id] ?? 0 }) as HTMLInputElement;
          const show = () => { pctEl.textContent = `${plant.shares[b.id] ?? 0} %`; slider.value = String(plant.shares[b.id] ?? 0); refreshRest(); };
          slider.addEventListener('input', () => { store.setShare(k.id, b.id, Number(slider.value)); show(); });
          show();
          sel.appendChild(el('label', { class: 'share' }, el('span', { class: 'name' }, `${b.label} (${who})`), slider, pctEl));
        }
        if (!listed) sel.appendChild(el('div', { class: 'muted' }, 'Noch keine Bäckerei oder Brauerei in Spielerhand: Der Strom geht ins Stromlager.'));
        refreshRest();
        sel.appendChild(el('div', { class: 'row' }, el('span', {}, 'Ins Stromlager'), restEl));
      }
    } else {
      const def = store.fieldById.get(s.id);
      if (!def) { sel.style.display = 'none'; return; }
      const fs = store.state.fields[def.id];
      const day = store.state.day;
      const stage = fieldStage(def, fs, day);
      sel.append(el('h3', {}, def.name),
        el('div', { class: 'row' }, el('span', {}, KIND_LABEL[def.kind]), el('span', {}, `${formatHa(def.areaHa)} ha`)));
      if (def.street) sel.appendChild(el('div', { class: 'muted' }, `bei ${def.street}`));
      sel.appendChild(el('div', {}, `Zustand: ${stageLabel(def, stage, fs)}`));
      if (def.kind === 'acker' && fs?.owned && fs.crop) {
        ripeEl = el('div', {}, ripeText(fs));
        sel.appendChild(ripeEl);
        const f = yieldFactor(fs, day);
        if (f < 1) sel.appendChild(el('div', { class: 'neg' }, `Ertrag: ${Math.round(f * 100)} %`));
        if (fs.fertilized) sel.appendChild(el('div', { class: 'good' }, `Gedüngt: +${Math.round((FERT_YIELD_BONUS - 1) * 100)} % Ertrag`));
      }
      if (fs?.owned) {
        sel.appendChild(el('div', {}, `Pacht: ${formatEuro(rentPerYear(def))}/Jahr`));
        sel.appendChild(leaseSection(def.id, def.name));
        sel.appendChild(automationSection(def.id, def.kind));
      } else if (store.world.fieldOwner(def.id)) {
        sel.append(el('div', {}, `Pacht: ${formatEuro(rentPerYear(def))}/Jahr`), el('div', { class: 'neg' }, `Gepachtet von ${store.world.fieldOwner(def.id)!.name}`));
      } else {
        const msg = el('div', { class: 'err' });
        sel.append(el('div', {}, `Pacht: ${formatEuro(rentPerYear(def))}/Jahr`),
          el('div', { class: 'buttons' }, button(`Pachten (${formatEuro(rentPerYear(def))}/Jahr)`, () => {
            const r = store.leaseField(def.id);
            api.playSfx(r.ok ? 'confirm' : 'error');
            if (!r.ok) msg.textContent = r.reason;
          })), msg);
      }
    }
  };
  store.on('selection', () => { planMonth = null; planYearView = null; renderSelection(); });
  store.on('fields', () => { if (store.selection?.type === 'field') refreshSelection(); });
  store.on('day', () => {
    if (store.selection?.type !== 'field') return;
    if (selectionSig() !== shownSig) { refreshSelection(); return; }
    const fs = store.state.fields[store.selection.id];
    if (ripeEl && fs?.crop) ripeEl.textContent = ripeText(fs);
  });
  store.on('money', refreshBuy);
  store.on('energy', () => {
    const s = store.selection;
    if (s?.type === 'abnehmer' && store.state.betriebe[s.id]) renderSelection(); // zugeteilter Strom
  });
  store.on('storage', () => {
    const s = store.selection;
    if (s?.type === 'abnehmer') renderSelection(); // Lager des Betriebs
    if (s?.type === 'machine' && MACHINES[store.state.machines.find((x) => x.id === s.id)?.type ?? 'traktor_saat_klein'].actions.includes('transport')) renderSelection();
  });
  store.on('machines', () => {
    const s = store.selection;
    if (s?.type !== 'machine') return;
    const m = store.state.machines.find((x) => x.id === s.id);
    if (!m || !machineShown || machineShown.id !== m.id || machineShown.status !== m.status) renderSelection();
    else if (machineStatusEl) {
      machineStatusEl.textContent = machineStatusText();
      machineUsage?.update(m);
      if (machineFuelEl) {
        machineFuelEl.textContent = fuelText(m);
        machineFuelEl.className = m.fuel / MACHINES[m.type].tank < 0.2 ? 'neg' : '';
      }
    }
  });
  renderSelection();

  // ---------- Aktions-Popup ----------
  let popup: HTMLElement | null = null;
  let popupOff: (() => void) | null = null;
  function closePopup(): boolean {
    if (!popup) return false;
    popup.remove();
    popup = null;
    popupOff?.();
    popupOff = null;
    return true;
  }
  api.openTownhall = () => { if (win?.id !== 'rathaus') openWindow('rathaus'); };
  api.onActionRequest = (machineId, fieldId, cx, cy) => {
    closePopup();
    closeWindow();
    const m = store.state.machines.find((x) => x.id === machineId);
    if (!m) return;
    const spec = MACHINES[m.type];
    const msg = el('div', { class: 'err' });
    const def = store.fieldById.get(fieldId);
    if (!def) return;
    const fs = store.state.fields[fieldId];
    const p = el('div', { class: 'popup' }, el('h4', {}, def.name));
    if (!fs?.owned) {
      const holder = store.world.fieldOwner(fieldId);
      p.append(el('div', {}, holder ? `Gepachtet von ${holder.name}` : 'Feld gehört dir nicht'));
      if (!holder) p.append(el('div', { class: 'entry' }, button('Im Rathaus pachten', () => {
        closePopup();
        store.select({ type: 'field', id: fieldId });
      })));
    } else {
      const actions = spec.actions.filter((a) => actionsForKind(def.kind).includes(a));
      if (!actions.length) p.appendChild(el('div', {}, 'Diese Maschine kann hier nichts tun.'));
      if (actions.length) {
        p.appendChild(el('h4', { class: 'sub' }, 'Dauerhaft zuordnen'));
        const permanent = (label: string, run: () => { ok: boolean; reason?: string }) =>
          p.appendChild(el('div', { class: 'entry' }, button(label, () => {
            const r = run();
            if (r.ok) { api.playSfx('confirm'); closePopup(); }
            else { api.playSfx('error'); msg.textContent = r.reason ?? ''; }
          })));
        for (const action of actions) {
          const mine = fs.assigned[action] === m.id;
          const name = action === 'saeen' ? 'säen' : ACTION_LABEL[action].toLowerCase();
          permanent(mine ? `✓ Automatisch ${name} (zugeordnet)` : `Automatisch ${name}`, () => {
            const r = store.assignMachine(fieldId, action, m.id);
            if (r.ok && action === 'saeen' && !fs.plan.some((c) => c)) store.select({ type: 'field', id: fieldId }); // dort den Anbauplan festlegen
            return r;
          });
          if (mine) permanent(`Zuordnung (${ACTION_LABEL[action]}) aufheben`, () => store.assignMachine(fieldId, action, null));
        }
      }
      p.appendChild(msg);
    }
    root.appendChild(p);
    const r = p.getBoundingClientRect();
    p.style.left = `${Math.max(8, Math.min(cx + 8, innerWidth - r.width - 8))}px`;
    p.style.top = `${Math.max(56, Math.min(cy + 8, innerHeight - r.height - 8))}px`;
    popup = p;
    const onDown = (ev: PointerEvent) => { if (!p.contains(ev.target as Node)) closePopup(); };
    document.addEventListener('pointerdown', onDown, true);
    popupOff = () => document.removeEventListener('pointerdown', onDown, true);
  };

  // ---------- Hinweise des Servers ----------
  let noticeEl: HTMLElement | null = null;
  let noticeTimer = 0;
  store.on('notice', (text: string) => {
    noticeEl?.remove();
    noticeEl = el('div', { class: 'notice panel' }, text);
    root.appendChild(noticeEl);
    api.playSfx('error');
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => { noticeEl?.remove(); noticeEl = null; }, 4000);
  });
  // Besitzer eines Kraftwerks oder Betriebs gewechselt: Auswahlfeld neu zeichnen (nicht bei jeder Übertragung)
  const holderSig = (): string => {
    const s = store.selection;
    if (s?.type === 'kraftwerk') {
      return `${store.world.kraftwerkOwner(s.id)?.id ?? ''}:${consumersOf(store.map).map((b) => store.world.betriebOwner(b.id)?.id ?? '').join()}`;
    }
    if (s?.type === 'abnehmer') {
      const holder = store.world.betriebOwner(s.id);
      return `${holder?.id ?? ''}:${holder?.betriebe.find((b) => b.id === s.id)?.open ?? ''}`;
    }
    return '';
  };
  let shownHolder = holderSig();
  store.on('selection', () => { shownHolder = holderSig(); });
  store.on('rivals', () => {
    const h = holderSig();
    if (h === shownHolder) return;
    shownHolder = h;
    renderSelection();
  });

  // ---------- Esc ----------
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (closePopup()) return;
    if (closeWindow()) return;
    if (store.selection) { store.select(null); return; }
    showMenu(null);
    showNav(false);
  });
}

