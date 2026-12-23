import {
  BETRIEB_FAHRZEUG, BETRIEB_PRICE, BLOCKED_REPEAT_DAYS, BUYERS, CROPS, CROP_IDS, ENERGIE, GOODS, MACHINES, MP, OBSTHOF, OVERRIPE_AFTER_DAYS,
  FUEL_PRICE_PER_L, RAW_GOOD_IDS, TANKSTELLE, isProduct, produkteVon, type ActionId, type CropId, type GoodId,
} from '../config/balance';
import { VORRAT_T, isVerarbeiter, kaufSperre, ladeWaren } from '../core/betriebe';
import { stockTotal } from '../core/stock';
import { formatDate, formatMonths, monthName, monthOf } from '../core/clock';
import type { FieldState } from '../core/types';
import { actionsForKind, checkAction, fieldStage, harvestAction, leaseYearEnd, maschineFuer, missingMachine, relevantActions, ripeDay, rentPerYear, yieldFactor } from '../core/fields';
import { abnehmerDativ, aufzaehlung, formatEuro, formatEuroL, formatHa, formatKwh } from '../core/format';
import { dailyYield, plantPrice, yearlyYield } from '../core/energy';
import { seedShortages } from '../core/auto';
import type { GameStore } from '../core/store';
import type { FieldKind } from '../core/mapTypes';
import type { GameApi } from '../game';
import { button, el, setClickHook } from './dom';
import { icon, type IconName } from './icons';
import { ACTION_LABEL, KIND_LABEL, betriebInfo, cargoText, fuelText, growTitle, machineLabel, machineStatus, stageLabel } from './labels';
import { utilization } from '../core/usage';
import { usageMini, usageView } from './usage';
import {
  auswertungWindow, fieldOverviewWindow, fleetWindow, helpWindow, kraftwerkeWindow, stromWindow, machineShopWindow, statsWindow, storageWindow, mailWindow, seedWindow, settingsWindow, townHallWindow,
  verteilungWindow, type Ctx, type Sitzung, type WindowContent, type WindowId,
} from './windows';
import { verteilungForm } from './verteilung';
import { blockierteWaren, isOwned } from '../core/verteilung';

export function createUI(store: GameStore, api: GameApi, root: HTMLElement, session: Sitzung): void {
  root.replaceChildren();
  setClickHook(() => api.playSfx('click'));

  // ---------- Fenster ----------
  let win: { id: WindowId; el: HTMLElement; content: WindowContent } | null = null;
  const ctx: Ctx = { store, api, closeWindow: () => closeWindow(), session };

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
    const content = { saatgut: seedWindow, maschinen: machineShopWindow, fuhrpark: fleetWindow, lager: storageWindow, felder: fieldOverviewWindow, rathaus: townHallWindow, statistik: statsWindow, auswertung: auswertungWindow, post: mailWindow, einstellungen: settingsWindow, anleitung: helpWindow, strom: stromWindow, kraftwerke: kraftwerkeWindow, verteilung: verteilungWindow }[id](ctx);
    const w = el('div', { class: 'window' },
      el('div', { class: 'head' }, el('h2', {}, content.title), button('✕', () => closeWindow())),
      el('div', { class: 'body' }, content.body));
    root.appendChild(w);
    win = { id, el: w, content };
  }

  // ---------- Oberleiste ----------
  const dateEl = el('span', { class: 'date' });
  const areaEl = el('span');
  const revEl = el('span', { class: 'rev' });
  const moneyEl = el('span', { class: 'money' });
  const einzel = session.art === 'einzel';
  /** Nur im Einzelspieler: Tempo jederzeit umschalten (0 = Pause). */
  let tempoEl: HTMLElement | null = null;
  if (einzel) {
    const knoepfe = [0, ...MP.speeds].map((s) => {
      const b = button(s ? `${s}×` : icon('pause'), () => store.setSpeed(s), { title: s ? `Geschwindigkeit ${s}×` : 'Pause' });
      if (!s) b.setAttribute('aria-label', 'Pause');
      return [s, b] as const;
    });
    const refreshTempo = () => {
      for (const [s, b] of knoepfe) {
        const aktiv = store.state.speed === s;
        b.classList.toggle('primary', aktiv);
        b.setAttribute('aria-pressed', String(aktiv));
      }
    };
    store.on('speed', refreshTempo);
    refreshTempo();
    tempoEl = el('div', { class: 'tempo', role: 'group', 'aria-label': 'Geschwindigkeit' }, ...knoepfe.map(([, b]) => b));
  }
  root.appendChild(el('div', { id: 'topbar', class: einzel ? 'panel einzel' : 'panel' },
    el('span', { class: 'title' }, el('img', { class: 'crest', src: `${import.meta.env.BASE_URL}img/wappen-maisach.svg`, alt: 'Wappen der Gemeinde Maisach' }), el('span', { class: 'name' }, 'Maisacher Leben')),
    el('div', { class: 'mid' }, dateEl, tempoEl),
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
  for (const e of ['day', 'money', 'fields'] as const) store.on(e, refreshBar);
  refreshBar();

  // ---------- Linke Leiste: Symbole, die Menüs klappen beim Klick auf ----------
  /** Knopf, der nur ein Symbol zeigt; der Name steht im Mouse-Over. */
  const iconButton = (name: IconName, label: string, onClick: () => void): HTMLButtonElement => {
    const b = button(icon(name), onClick, { class: 'iconbtn', title: label });
    b.setAttribute('aria-label', label);
    return b;
  };
  type MenuId = 'hof' | 'verwaltung' | 'energie';
  let openMenu: MenuId | null = null;
  const menuButtons: Record<MenuId, HTMLButtonElement> = {
    hof: iconButton('hof', 'Bauernhofverwaltung', () => showMenu(openMenu === 'hof' ? null : 'hof')),
    verwaltung: iconButton('verwaltung', 'Verwaltung', () => showMenu(openMenu === 'verwaltung' ? null : 'verwaltung')),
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
  const storeItems = RAW_GOOD_IDS.map((g) => ({ key: g, short: GOODS[g].short, name: GOODS[g].name, color: GOODS[g].color }));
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
    powerCells[0]!.replaceChildren(el('i', { style: 'background:#f2b632' }), `Heute ${formatKwh(e.flows.today.produced)}`);
    powerCells[1]!.replaceChildren(el('i', { style: 'background:#8bbf4a' }), `Erlös ${formatEuro(e.flows.today.income)}`);
    powerBtn.title = `Verkauf an den Netzbetreiber\nHeute ${formatKwh(e.flows.today.produced)}: ${formatEuro(e.flows.today.income)}\nGestern ${formatKwh(e.flows.yesterday.produced)}: ${formatEuro(e.flows.yesterday.income)}`;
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
        button('Maschinenhandel', () => openWindow('maschinen')),
        button('Felder', () => openWindow('felder')),
        button('Fuhrpark', () => openWindow('fuhrpark')),
      ],
    },
    verwaltung: {
      title: 'Verwaltung',
      items: [
        button('Rathaus', () => openWindow('rathaus')),
        button('Verteilung', () => openWindow('verteilung')),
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
    menuButtons.verwaltung, menuButtons.hof, menuButtons.energie,
    iconButton('statistik', 'Statistik', () => openWindow('statistik')),
    einzel ? null : iconButton('auswertung', 'Auswertung', () => openWindow('auswertung')),
    mailBtn), menu);
  const refreshBadge = () => {
    const n = store.unreadCount();
    badge.textContent = n > 0 ? String(n) : '';
  };
  store.on('mail', refreshBadge);
  refreshBadge();

  // ---------- Kartennavigation ----------
  const b = store.map.bounds;
  const miniW = 240;
  const miniH = Math.round((miniW * (b.maxY - b.minY)) / (b.maxX - b.minX));
  const draft = document.createElement('canvas');
  draft.width = miniW;
  draft.height = miniH;
  draft.getContext('2d')!.drawImage(api.l0Canvas, 0, 0, miniW, miniH);
  // Als Bild, nicht als Zeichenfläche: Safari auf dem iPad verwirft bei knappem Speicher den Inhalt von Zeichenflächen, ein Bild lädt es selbst nach
  const mini = el('img', { src: draft.toDataURL(), width: miniW, height: miniH, alt: '', draggable: 'false' });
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
      left: `${x0 * miniW}px`, top: `${y0 * miniH}px`,
      width: `${Math.max(4, (x1 - x0) * miniW - 4)}px`, height: `${Math.max(4, (y1 - y0) * miniH - 4)}px`,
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
  let machineShown: { id: string; status: string; betrieb: string | null } | null = null;
  let buyShown: { button: HTMLButtonElement; price: number; locked: string | null } | null = null;
  /** Kaufknopf eines Betriebs an den Kontostand anpassen, ohne das Auswahlfeld neu zu zeichnen. */
  const refreshBuy = () => {
    if (!buyShown) return;
    const { button: buy, price, locked } = buyShown;
    const poor = store.state.money < price;
    buy.disabled = poor || locked !== null;
    buy.title = locked ?? (poor ? 'Nicht genug Geld' : '');
  };

  const machineStatusText = (): string => {
    const s = store.selection;
    const m = s?.type === 'machine' ? store.state.machines.find((x) => x.id === s.id) : undefined;
    return m ? machineStatus(store, m) : '';
  };

  /** Welche Frucht jedes Jahr auf dem Acker wächst; wählbar ist nur, wofür die Maschinen da sind. */
  const cropSection = (fieldId: string): HTMLElement => {
    const fs = store.state.fields[fieldId]!;
    const select = el('select', { onchange: (e: Event) => {
      const r = store.setAnbau(fieldId, ((e.target as HTMLSelectElement).value || null) as CropId | null);
      api.playSfx(r.ok ? 'confirm' : 'error');
      (e.target as HTMLSelectElement).blur();
      renderSelection();
    } }, el('option', { value: '' }, 'nichts säen'), ...CROP_IDS.map((id) => {
      const missing = missingMachine(store.state.machines, id);
      return el('option', { value: id, title: growTitle(id), disabled: !!missing }, CROPS[id].name + (missing ? ` (${MACHINES[missing].name} fehlt)` : ''));
    }));
    select.value = fs.anbau ?? '';
    const box = el('div', { class: 'anbau' }, el('h4', {}, 'Anbau'), el('label', {}, 'Jedes Jahr:', select));
    if (fs.anbau) {
      const c = CROPS[fs.anbau];
      const ernte = harvestAction(fs.anbau);
      box.appendChild(el('div', { class: 'muted' }, `Aussaat ${formatMonths(c.sowMonths)}, reif ${c.growDays} Tage später. Gesät wird, sobald das Feld in dieser Zeit brach ist.${ernte === 'ernten' ? '' : ` Geerntet wird mit dem ${MACHINES[maschineFuer(ernte)].name}.`}`));
    } else if (fs.assigned.saeen) box.appendChild(el('div', { class: 'err' }, 'Ohne Frucht wird nicht gesät.'));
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
    for (const action of relevantActions(kind, fs)) {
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
    if (kind === 'acker') box.appendChild(cropSection(fieldId));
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
      fieldStage(def, fs, day), fs ? Math.round(yieldFactor(fs, day) * 100) : 0, fs?.crop, fs?.owned, fs?.endsAt, fs?.assigned, fs?.anbau,
      monthOf(day),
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
    const close = button('✕', () => store.select(null), { class: 'selclose', title: 'Schließen' });
    close.setAttribute('aria-label', 'Schließen');
    sel.appendChild(close);
    if (s.type === 'machine') {
      const m = store.state.machines.find((x) => x.id === s.id);
      if (!m) { sel.style.display = 'none'; return; }
      const spec = MACHINES[m.type];
      machineStatusEl = el('div', {}, machineStatusText());
      machineFuelEl = el('span', { class: m.fuel / spec.tank < 0.2 ? 'neg' : '' }, fuelText(m));
      machineShown = { id: m.id, status: m.status, betrieb: m.betrieb };
      const mine = store.fieldsOfMachine(m.id);
      const hauler = spec.actions.includes('transport');
      /** Lieferwagen gehören zum Hof oder zu einem eigenen Betrieb, der Ware ausliefert; Feldmaschinen arbeiten auf zugeordneten Feldern. */
      const standort = (): HTMLElement => {
        const select = el('select', { 'aria-label': 'Gehört zu', onchange: (e: Event) => {
          const r = store.setStandort(m.id, (e.target as HTMLSelectElement).value || null);
          api.playSfx(r.ok ? 'confirm' : 'error');
        } }, el('option', { value: '' }, 'Hof'),
        ...store.map.abnehmer.filter((b) => store.state.betriebe[b.id] && produkteVon(b.kind).length).map((b) => el('option', { value: b.id }, b.label)));
        select.value = m.betrieb ?? '';
        return el('label', {}, 'Gehört zu: ', select);
      };
      sel.append(el('h3', {}, spec.name), machineStatusEl,
        el('div', { class: 'row' }, el('span', {}, 'Tank'), machineFuelEl),
        (machineUsage = usageView(m)).el,
        hauler ? standort() : el('div', {}, mine.length ? `Automatisch auf: ${mine.map((f) => f.name).join(', ')}` : 'Keinem Feld dauerhaft zugeordnet'));
      if (stockTotal(m.cargo) > 0) sel.appendChild(el('div', {}, `Ladung: ${cargoText(m.cargo)}`));
      sel.appendChild(el('div', { class: 'muted' }, hauler
        ? `Fährt ${aufzaehlung(ladeWaren(store, m.betrieb).map((g) => GOODS[g].name))} von selbst.`
        : 'Klicke auf eines deiner Felder, um die Maschine dem Feld dauerhaft zuzuordnen.'));
      if (hauler) {
        sel.append(el('div', { class: 'muted' }, 'Wohin er liefert, bestimmt deine Verteilung.'),
          el('div', { class: 'buttons' }, button('Verteilung', () => openWindow('verteilung'))));
      }
      const btns = el('div', { class: 'buttons' });
      if (m.status === 'anfahrt' || m.status === 'arbeit')
        btns.appendChild(button('Abbrechen', () => { const r = store.cancelJob(m.id); api.playSfx(r.ok ? 'confirm' : 'error'); }));
      sel.appendChild(btns);
    } else if (s.type === 'abnehmer') {
      const b = store.abnehmerById(s.id);
      if (!b) { sel.style.display = 'none'; return; }
      const own = store.state.betriebe[b.id];
      const { goods } = BUYERS[b.kind]; // leer: Der Betrieb nimmt keine Lieferungen an
      const holder = own ? null : store.world.betriebOwner(b.id);
      const row = (label: string, value: string) => el('div', { class: 'row' }, el('span', {}, label), el('span', {}, value));
      sel.append(el('h3', {}, b.label), el('div', {}, b.name), el('div', { class: 'muted' }, b.address));
      if (own) sel.appendChild(el('div', { class: 'good' }, 'Gehört dir.'));
      else if (holder) {
        sel.appendChild(el('div', {}, `Gehört ${holder.name}.`));
        if (goods.length) {
          const open = holder.betriebe.find((x) => x.id === b.id)!.open;
          sel.appendChild(el('div', { class: 'muted' }, open ? 'Nimmt Lieferungen von Mitspielern an.' : 'Nimmt keine Lieferungen von Mitspielern an.'));
        }
      } else sel.appendChild(el('div', {}, 'Gehört niemandem.'));
      for (const g of goods) sel.appendChild(row(`${GOODS[g].name}-Preis`, `${formatEuro(GOODS[g].pricePerT)}/t`));
      if (goods.length) sel.appendChild(el('div', { class: 'muted' }, 'Das zahlt der Betrieb bei jeder Lieferung, außer an deinen eigenen.'));
      sel.appendChild(el('div', {}, betriebInfo(b.kind, b)));
      if (own) {
        const vorrat = (g: GoodId, grenze?: number) => row(`${GOODS[g].name}-Vorrat`, `${formatHa(own.stock[g] ?? 0)}${grenze ? ` von ${grenze}` : ''} t`);
        if (isVerarbeiter(b.kind)) for (const g of produkteVon(b.kind)) sel.appendChild(vorrat(g));
        else if (b.kind === 'obsthof') sel.appendChild(vorrat('saft', OBSTHOF.capT));
        else if (VORRAT_T[b.kind]) for (const g of goods) sel.appendChild(vorrat(g, VORRAT_T[b.kind]));
        if (produkteVon(b.kind).length) {
          const wagen = store.state.machines.filter((m) => m.betrieb === b.id).length;
          sel.appendChild(row('Lieferwagen', String(wagen)));
          if (!wagen) sel.appendChild(el('div', { class: 'neg' }, 'Kein Lieferwagen zugeordnet: Die Ware wird nicht abgeholt.'));
        }
        if (goods.length && !einzel) sel.appendChild(el('label', { class: 'setting' },
          el('input', {
            type: 'checkbox', checked: own.open,
            onchange: (e: Event) => {
              const r = store.setBetriebOpen(b.id, (e.target as HTMLInputElement).checked);
              api.playSfx(r.ok ? 'confirm' : 'error');
            },
          }), 'Lieferungen von Mitspielern annehmen'));
      } else if (!holder) {
        const price = BETRIEB_PRICE[b.kind];
        const msg = el('div', { class: 'err' });
        const buy = button(`${b.label} kaufen (${formatEuro(price)})`, () => {
          if (!confirm(`${b.label} für ${formatEuro(price)} kaufen?`)) return;
          const r = store.buyBetrieb(b.id);
          api.playSfx(r.ok ? 'confirm' : 'error');
          if (!r.ok) msg.textContent = r.reason;
        });
        const locked = kaufSperre(store.state, store.map, b.kind);
        buyShown = { button: buy, price, locked };
        refreshBuy();
        sel.appendChild(el('div', { class: 'buttons' }, buy));
        if (locked) sel.appendChild(el('div', { class: 'muted' }, `${locked}.`));
        const fahrzeug = BETRIEB_FAHRZEUG[b.kind];
        if (fahrzeug) sel.appendChild(el('div', { class: 'muted' }, `Ein ${MACHINES[fahrzeug].name} ist im Preis enthalten.`));
        sel.appendChild(msg);
      }
      const names = (list: GoodId[]) => aufzaehlung(list.map((g) => GOODS[g].name));
      const quellen = [[goods.filter((g) => !isProduct(g)), 'aus dem Lager'], [goods.filter(isProduct), 'aus deinen Betrieben']] as const;
      sel.appendChild(el('div', { class: 'muted' }, b.kind === 'obsthof'
        ? `Ernten musst du hier nichts. Der Lieferwagen bringt den Fruchtsaft nach deiner Verteilung zu ${abnehmerDativ(['saft'])}.`
        : b.kind === 'holzbetrieb'
          ? 'Der Harvester bringt das Holz direkt aus dem Wald hierher, so viel wie deine Verteilung vorsieht.'
          : `Der Lieferwagen bringt ${quellen.filter(([list]) => list.length).map(([list, woher]) => `${names(list)} ${woher}`).join(' sowie ')} hierher, so viel wie deine Verteilung vorsieht.`));
    } else if (s.type === 'tankstelle') {
      const t = store.map.stations.find((x) => x.id === s.id);
      if (!t) { sel.style.display = 'none'; return; }
      const own = store.state.tankstellen.includes(t.id);
      const holder = own ? null : store.world.tankstelleOwner(t.id);
      const row = (label: string, value: string) => el('div', { class: 'row' }, el('span', {}, label), el('span', {}, value));
      sel.append(el('h3', {}, `Tankstelle ${t.name}`), el('div', { class: 'muted' }, t.address),
        own ? el('div', { class: 'good' }, 'Gehört dir.') : el('div', {}, holder ? `Gehört ${holder.name}.` : 'Gehört niemandem.'),
        row(own ? 'Dein Spritpreis' : 'Spritpreis', `${formatEuroL(own ? TANKSTELLE.einkaufPerL : FUEL_PRICE_PER_L)}/l`),
        el('div', { class: 'muted' }, `Der Besitzer tankt für ${formatEuroL(TANKSTELLE.einkaufPerL)} je Liter. An allen anderen, die dort tanken, verdient er ${formatEuroL(FUEL_PRICE_PER_L - TANKSTELLE.einkaufPerL)} je Liter.`),
        el('div', { class: 'muted' }, 'Wo deine Fahrzeuge tanken, stellst du in der Verteilung ein.'));
      if (!own && !holder) {
        const price = TANKSTELLE.price;
        const msg = el('div', { class: 'err' });
        const buy = button(`Tankstelle kaufen (${formatEuro(price)})`, () => {
          if (!confirm(`Tankstelle ${t.name} für ${formatEuro(price)} kaufen?`)) return;
          const r = store.buyTankstelle(t.id);
          api.playSfx(r.ok ? 'confirm' : 'error');
          if (!r.ok) msg.textContent = r.reason;
        });
        buyShown = { button: buy, price, locked: null };
        refreshBuy();
        sel.append(el('div', { class: 'buttons' }, buy), msg);
      }
    } else if (s.type === 'kraftwerk') {
      const k = store.kraftwerkById(s.id);
      if (!k) { sel.style.display = 'none'; return; }
      const owned = store.state.energie.plants.includes(k.id);
      sel.append(el('h3', {}, k.label), el('div', { class: 'muted' }, `${ENERGIE.kindName[k.kind]}, ${k.name}`),
        el('div', { class: 'row' }, el('span', {}, 'Leistung'), el('span', {}, `${k.kw} kW`)),
        el('div', { class: 'row' }, el('span', {}, 'Ertrag heute'), el('span', {}, formatKwh(dailyYield(k, store.state.day)))),
        el('div', { class: 'row' }, el('span', {}, 'Ertrag im Jahr'), el('span', {}, `ca. ${formatKwh(yearlyYield(k))}`)),
        el('div', { class: 'row' }, el('span', {}, 'Erlös im Jahr'), el('span', {}, `ca. ${formatEuro(yearlyYield(k) * ENERGIE.feedInPricePerKwh)}`)));
      const plantHolder = store.world.kraftwerkOwner(k.id);
      if (!owned && plantHolder) {
        sel.appendChild(el('div', { class: 'muted' }, `Gehört ${plantHolder.name}.`));
      } else if (!owned) {
        const price = plantPrice(k);
        const msg = el('div', { class: 'err' });
        sel.append(
          el('div', { class: 'row' }, el('span', {}, 'Kaufpreis'), el('b', {}, formatEuro(price))),
          el('div', { class: 'muted' }, `Dieses Kraftwerk gehört dir noch nicht. Nach dem Kauf wird sein Strom jeden Tag an den Netzbetreiber verkauft (${Math.round(ENERGIE.feedInPricePerKwh * 100)} ct je kWh).`),
          el('div', { class: 'buttons' }, button(`Kaufen (${formatEuro(price)})`, () => {
            if (!confirm(`${k.label} für ${formatEuro(price)} kaufen?`)) return;
            const r = store.buyKraftwerk(k.id);
            api.playSfx(r.ok ? 'confirm' : 'error');
            msg.textContent = r.ok ? '' : r.reason ?? '';
          }, { disabled: store.state.money < price, title: store.state.money < price ? 'Nicht genug Geld' : '' })),
          msg);
      } else {
        sel.append(el('div', { class: 'good' }, 'Das Kraftwerk gehört dir.'),
          el('div', { class: 'muted' }, `Sein Strom wird jeden Tag an den Netzbetreiber verkauft (${Math.round(ENERGIE.feedInPricePerKwh * 100)} ct je kWh).`));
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
  store.on('selection', renderSelection);
  store.on('fields', () => { if (store.selection?.type === 'field') refreshSelection(); });
  store.on('day', () => {
    if (store.selection?.type !== 'field') return;
    if (selectionSig() !== shownSig) { refreshSelection(); return; }
    const fs = store.state.fields[store.selection.id];
    if (ripeEl && fs?.crop) ripeEl.textContent = ripeText(fs);
  });
  store.on('money', refreshBuy);
  store.on('storage', () => {
    const s = store.selection;
    if (s?.type === 'abnehmer') renderSelection(); // Lager des Betriebs
    if (s?.type === 'machine' && MACHINES[store.state.machines.find((x) => x.id === s.id)?.type ?? 'traktor_saat'].actions.includes('transport')) refreshSelection();
  });
  store.on('machines', () => {
    const s = store.selection;
    if (s?.type !== 'machine') return;
    const m = store.state.machines.find((x) => x.id === s.id);
    if (!m || !machineShown || machineShown.id !== m.id || machineShown.status !== m.status || machineShown.betrieb !== m.betrieb) refreshSelection();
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
            if (r.ok && action === 'saeen' && !fs.anbau) store.select({ type: 'field', id: fieldId }); // dort die Frucht wählen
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
    if (s?.type === 'kraftwerk') return store.world.kraftwerkOwner(s.id)?.id ?? '';
    if (s?.type === 'tankstelle') return store.world.tankstelleOwner(s.id)?.id ?? '';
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

  // ---------- Popups: neu gekaufte Betriebe und Sackgassen ----------
  let dialog: { el: HTMLElement; onClose: () => void } | null = null;
  function closeDialog(): boolean {
    if (!dialog) return false;
    const { el: node, onClose } = dialog;
    node.remove();
    dialog = null;
    onClose();
    showDialog(); // ein Kauf, während ein anderes Popup offen war
    showBlocked();
    return true;
  }
  const showDialog = () => {
    const ids = [...store.state.verteilungOffen];
    if (dialog || !ids.length) return;
    const bought = ids.filter((id) => isOwned(store, id)).map((id) => store.abnehmerById(id)!);
    if (!bought.length) { store.verteilungGesehen(ids); return; } // schon wieder frei
    const goods = [...new Set(bought.flatMap((b) => BUYERS[b.kind].goods))];
    const neu = new Set(bought.filter((b) => b.id in store.state.betriebe).flatMap((b) => BUYERS[b.kind].goods));
    const node = el('div', { class: 'dialog-back' }, el('div', { class: 'panel dialog' },
      el('h2', {}, 'Verteilung anpassen'),
      ...bought.map((b) => {
        const holder = store.world.betriebOwner(b.id);
        return el('p', {}, holder ? `${holder.name} hat ${b.label} gekauft.` : `${b.label} gehört jetzt dir.`);
      }),
      el('div', { class: 'muted' }, neu.size
        ? 'Vorbelegt sind nur noch deine eigenen Betriebe. Sind sie voll, geht der Rest an die Gemeinde. „Speichern“ übernimmt das, „Nicht ändern“ lässt die bisherige Verteilung.'
        : 'Ein von Mitspielern gekaufter Betrieb steht auf 0 %.'),
      verteilungForm(store, goods, () => closeDialog(), [button('Nicht ändern', () => closeDialog())], neu)));
    dialog = { el: node, onClose: () => store.verteilungGesehen(ids) };
    root.appendChild(node);
    api.playSfx('select');
  };
  store.on('verteilung', showDialog);

  /** Spieltag des letzten Popups je Ware (nur im Browser: nach dem Neuladen kommt es wieder). */
  const blockedShown = new Map<GoodId, number>();
  const showBlocked = () => {
    if (dialog || store.state.verteilungOffen.length) return; // erst die Käufe
    const day = store.state.day;
    const list = blockierteWaren(store).filter((b) => day - (blockedShown.get(b.good) ?? -Infinity) >= BLOCKED_REPEAT_DAYS);
    if (!list.length) return;
    for (const b of list) blockedShown.set(b.good, day);
    const node = el('div', { class: 'dialog-back' }, el('div', { class: 'panel dialog' },
      el('h2', {}, 'Ware bleibt liegen'),
      ...list.flatMap(({ good, tonnes, gruende, annehmer }) => {
        const { name } = GOODS[good];
        const mehr = annehmer.length - 3;
        return [
          el('p', {}, `${formatHa(tonnes)} t ${name} ${isProduct(good) ? 'liegen in deinem Betrieb' : 'liegen im Lager am Hof'} und werden nicht abgeholt.`),
          el('div', { class: 'muted' }, gruende.join(' · ')),
          el('div', {}, annehmer.length
            ? `Zurzeit nehmen an: ${annehmer.slice(0, 3).map((b) => b.label).join(', ')}${mehr > 0 ? ` und ${mehr} weitere` : ''}. Stell die Verteilung um.`
            : `Zurzeit nimmt kein Betrieb ${name} an. Die Ware bleibt liegen, bis wieder Platz ist oder ein Besitzer sie annimmt und bezahlen kann.`),
        ];
      }),
      verteilungForm(store, list.map((b) => b.good), () => closeDialog(), [button('Später', () => closeDialog())])));
    dialog = { el: node, onClose: () => {} };
    root.appendChild(node);
    api.playSfx('error');
  };
  store.on('rivals', showBlocked); // jede Übertragung des Servers
  store.on('day', showBlocked); // im Einzelspieler kommt 'rivals' nie
  showDialog();
  showBlocked();

  // ---------- Esc ----------
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (closeDialog()) return;
    if (closePopup()) return;
    if (closeWindow()) return;
    if (store.selection) { store.select(null); return; }
    showMenu(null);
    showNav(false);
  });
}

