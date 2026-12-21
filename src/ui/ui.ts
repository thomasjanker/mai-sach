import { BRAUEREI, BUYERS, ENERGIE, BUYER_KINDS, CROPS, CROP_IDS, FERT_MAX_PER_DELIVERY, FERT_PER_HA, FERT_YIELD_BONUS, GOODS, GOOD_IDS, MACHINES, OVERRIPE_AFTER_DAYS, SELL_FACTOR, type ActionId, type CropId } from '../config/balance';
import { stockTotal } from '../core/stock';
import { formatDate, formatMonths, monthName, monthOf } from '../core/clock';
import type { FieldState } from '../core/types';
import { actionsForKind, checkAction, fieldStage, leaseYearEnd, ripeDay, rentPerYear, yieldFactor } from '../core/fields';
import { formatEuro, formatHa, formatKwh } from '../core/format';
import { consumersOf, dailyYield, needsPower, plantPrice, shareSum, storeCapacity, yearlyYield } from '../core/energy';
import { seedShortages } from '../core/auto';
import type { GameStore } from '../core/store';
import type { FieldKind } from '../core/mapTypes';
import type { GameApi } from '../game';
import { button, el, setClickHook } from './dom';
import { ACTION_LABEL, KIND_LABEL, cargoText, fuelText, growTitle, machineLabel, machineStatus, stageLabel } from './labels';
import { checkPlan, occupancy, planIndex, planYears } from '../core/plan';
import { utilization } from '../core/usage';
import { planPie } from './pie';
import { usageMini, usageView } from './usage';
import {
  auswertungWindow, fieldOverviewWindow, fleetWindow, helpWindow, kraftwerkeWindow, stromWindow, machineShopWindow, statsWindow, storageWindow, mailWindow, seedWindow, settingsWindow, townHallWindow,
  type Ctx, type WindowContent, type WindowId,
} from './windows';

export function createUI(store: GameStore, api: GameApi, root: HTMLElement, session: { name: string; leave(): void }): void {
  root.replaceChildren();
  setClickHook(() => api.playSfx('click'));

  // ---------- Fenster ----------
  let win: { id: WindowId; el: HTMLElement; content: WindowContent } | null = null;
  const ctx: Ctx = { store, api, closeWindow: () => closeWindow(), me: session.name, leave: () => session.leave() };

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
  const rivalEl = el('span', { class: 'rival', title: 'Vermögen: Geld plus Wert von Maschinen, Kraftwerken, Brauerei, Lager und Saatgut' });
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

  // ---------- Linke Leiste ----------
  const badge = el('span', { class: 'badge' });
  const stockCells = new Map<CropId, HTMLElement>();
  const stockGrid = el('span', { class: 'stock' }, ...CROP_IDS.map((id) => {
    const cell = el('span', { class: 'cell' });
    stockCells.set(id, cell);
    return cell;
  }));
  const seedBtn = button(el('span', {}, 'Saatgut', stockGrid), () => openWindow('saatgut'));
  const storeItems = [...GOOD_IDS.map((g) => ({ key: g, name: GOODS[g].name, color: GOODS[g].color })), { key: 'duenger' as const, name: 'Dünger', color: '#8a6f3d' }];
  const storeCells = storeItems.map(() => el('span', { class: 'cell' }));
  const storageBtn = button(el('span', {}, 'Lager', el('span', { class: 'stock' }, ...storeCells)), () => openWindow('lager'));
  const refreshStorage = () => {
    const st = store.state.storage;
    const shown = storeItems.filter((it) => it.key !== 'bier' || store.state.brauerei.owned); // Bier nur mit eigener Brauerei
    storeItems.forEach((it, i) => {
      storeCells[i]!.style.display = shown.includes(it) ? '' : 'none';
      storeCells[i]!.replaceChildren(el('i', { style: `background:${it.color}` }), `${it.name[0]} ${formatHa(st[it.key])}`);
    });
    storageBtn.title = `Lager am Hof\n${shown.map((it) => `${it.name}: ${formatHa(st[it.key])} t${it.key === 'bier' ? ' (in der Brauerei)' : ''}`).join('\n')}`;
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
  const leftbar = el('div', { id: 'leftbar', class: 'panel' });
  let mode: 'hof' | 'energie' = 'hof';
  const mailBtn = button(el('span', {}, 'Postfach', badge), () => openWindow('post'));
  const renderLeftbar = () => {
    const tab = (id: typeof mode, label: string) => button(label, () => { mode = id; renderLeftbar(); }, { class: `modetab${mode === id ? ' active' : ''}` });
    leftbar.replaceChildren(
      el('div', { class: 'modes' }, tab('hof', 'Bauernhofverwaltung'), tab('energie', 'Energie')),
      ...(mode === 'hof'
        ? [
          seedBtn,
          storageBtn,
          button('Maschinen', () => openWindow('maschinen')),
          button('Felder', () => openWindow('felder')),
          button('Fuhrpark', () => openWindow('fuhrpark')),
          button('Rathaus', () => openWindow('rathaus')),
        ]
        : [
          powerBtn,
          button('Kraftwerke', () => openWindow('kraftwerke')),
        ]),
      button('Statistik', () => openWindow('statistik')),
      button('Auswertung', () => openWindow('auswertung')),
      mailBtn);
  };
  renderLeftbar();
  root.appendChild(leftbar);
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
  root.appendChild(el('div', { id: 'nav', class: 'panel' }, miniWrap,
    el('div', { class: 'buttons' },
      button('+', () => api.zoomBy(1.4)), button('−', () => api.zoomBy(1 / 1.4)),
      button('Hof', () => api.centerOn(store.hof.x, store.hof.y, 1.5)))));
  const tickView = () => {
    const v = api.getView();
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const x0 = Math.max(0, (v.minX - b.minX) / w), y0 = Math.max(0, (v.minY - b.minY) / h);
    const x1 = Math.min(1, (v.maxX - b.minX) / w), y1 = Math.min(1, (v.maxY - b.minY) / h);
    Object.assign(viewBox.style, {
      left: `${x0 * mini.width}px`, top: `${y0 * mini.height}px`,
      width: `${Math.max(4, (x1 - x0) * mini.width - 4)}px`, height: `${Math.max(4, (y1 - y0) * mini.height - 4)}px`,
    });
    requestAnimationFrame(tickView);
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
        ? `${spec.name === 'Kühllaster' ? 'Der Kühllaster' : 'Der Traktor mit Anhänger'} liefert ${hauls.map((g) => GOODS[g].name).join(', ').replace(/, ([^,]*)$/, ' und $1')} von selbst.`
          + (fieldWork ? ' Klicke auf eines deiner Felder, um ihm das Düngen dauerhaft zuzuordnen.' : '')
        : 'Klicke auf eines deiner Felder, um die Maschine dem Feld dauerhaft zuzuordnen.'));
      if (hauler) {
        sel.appendChild(el('div', { class: 'targets' },
          el('div', { class: 'muted' }, 'Beliefert (je Art abwechselnd):'),
          ...BUYER_KINDS.filter((kind) => hauls.includes(BUYERS[kind].good)).flatMap((kind) => [
            el('div', { class: 'muted kind' }, `${BUYERS[kind].plural} (${GOODS[BUYERS[kind].good].name})`),
            ...store.map.abnehmer.filter((b) => b.kind === kind).map((b) => el('label', { class: 'setting' },
              el('input', {
                type: 'checkbox', checked: m.deliverTo.includes(b.id),
                onchange: (e: Event) => {
                  const on = (e.target as HTMLInputElement).checked;
                  const r = store.setDeliverTargets(m.id, on ? [...m.deliverTo, b.id] : m.deliverTo.filter((x) => x !== b.id));
                  api.playSfx(r.ok ? 'confirm' : 'error');
                  renderSelection();
                },
              }), b.label)),
          ])));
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
      const good = GOODS[BUYERS[b.kind].good];
      const own = b.kind === 'brauerei' && store.state.brauerei.owned;
      sel.append(el('h3', {}, b.label), el('div', {}, b.name), el('div', { class: 'muted' }, b.address));
      if (own) {
        sel.append(
          el('div', { class: 'good' }, 'Die Brauerei gehört dir.'),
          el('div', { class: 'row' }, el('span', {}, 'Bierlager'), el('span', {}, `${formatHa(store.state.storage.bier)} t`)),
          el('div', {}, `Gerste wird hier zu Bier: aus 1 t Gerste werden ${BRAUEREI.bierPerTGerste} t Bier. Der Kühllaster holt es von selbst ab und bringt es zu den Gaststätten (${formatEuro(GOODS.bier.pricePerT)}/t).`));
      } else {
        sel.appendChild(el('div', { class: 'row' }, el('span', {}, `${good.name}-Preis`), el('span', {}, `${formatEuro(good.pricePerT)}/t`)));
        if (b.kind === 'biogas') sel.appendChild(el('div', {}, `Zu jeder Anlieferung gibt es Dünger mit, höchstens ${formatHa(FERT_MAX_PER_DELIVERY)} t.`));
        if (b.kind === 'gaststaette') sel.appendChild(el('div', { class: 'muted' }, store.state.brauerei.owned
          ? 'Der Kühllaster bringt Bier aus deiner Brauerei hierher, wenn du die Gaststätte im Auswahlfeld des Kühllasters als Ziel wählst.'
          : 'Bier gibt es erst, wenn du die Brauerei Maisach gekauft hast.'));
        if (b.kind !== 'gaststaette') sel.appendChild(el('div', { class: 'muted' }, `Traktoren mit Anhänger bringen ${good.name} aus dem Lager von selbst hierher, wenn du ${b.label} im Auswahlfeld des Traktors als Ziel wählst.`));
      }
      if (needsPower(b)) {
        sel.append(
          el('div', { class: 'row' }, el('span', {}, 'Strombedarf'), el('span', {}, `${ENERGIE.kwhPerT[b.kind as 'baeckerei' | 'brauerei']} kWh je t`)),
          el('div', { class: 'row' }, el('span', {}, 'Zugeteilter Strom'), el('span', {}, formatKwh(store.state.energie.accounts[b.id] ?? 0))),
          el('div', { class: 'muted' }, 'Strom für die Verarbeitung: erst der Anteil, den du diesem Abnehmer an einem Kraftwerk zugeteilt hast, dann das Stromlager, sonst teurer Netzstrom.'));
      }
      const holder = store.world.brauereiOwner();
      if (b.kind === 'brauerei' && !own && holder) {
        sel.appendChild(el('div', { class: 'muted' }, `Die Brauerei gehört ${holder.name}.`));
      } else if (b.kind === 'brauerei' && !own) {
        const msg = el('div', { class: 'err' });
        sel.append(
          el('div', { class: 'muted' }, `Kaufst du die Brauerei, wird deine Gerste zu Bier. Das bringt mehr als der Verkauf der Gerste. Ein Kühllaster ist im Preis enthalten.`),
          el('div', { class: 'buttons' }, button(`Brauerei kaufen (${formatEuro(BRAUEREI.price)})`, () => {
            if (!confirm(`Brauerei Maisach für ${formatEuro(BRAUEREI.price)} kaufen?`)) return;
            const r = store.buyBrauerei();
            api.playSfx(r.ok ? 'confirm' : 'error');
            msg.textContent = r.ok ? '' : r.reason ?? '';
          }, { disabled: store.state.money < BRAUEREI.price, title: store.state.money < BRAUEREI.price ? 'Nicht genug Geld' : '' })),
          msg);
      }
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
          el('div', { class: 'muted' }, 'Dieses Kraftwerk gehört dir noch nicht. Nach dem Kauf erzeugt es Strom für deine Bäckereien und die Brauerei; was nicht gebraucht wird, geht ins Stromlager.'),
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
        for (const b of consumersOf(store.map)) {
          const pctEl = el('span', { class: 'pct' });
          const slider = el('input', { type: 'range', min: 0, max: 100, step: 5, value: plant.shares[b.id] ?? 0 }) as HTMLInputElement;
          const show = () => { pctEl.textContent = `${plant.shares[b.id] ?? 0} %`; slider.value = String(plant.shares[b.id] ?? 0); refreshRest(); };
          slider.addEventListener('input', () => { store.setShare(k.id, b.id, Number(slider.value)); show(); });
          show();
          sel.appendChild(el('label', { class: 'share' }, el('span', { class: 'name' }, b.kind === 'brauerei' && !store.state.brauerei.owned ? `${b.label} (nicht deine)` : b.label), slider, pctEl));
        }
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
  store.on('money', () => {
    // Kaufknopf der Brauerei: bezahlbar oder nicht
    const s = store.selection;
    if (s?.type === 'abnehmer' && store.abnehmerById(s.id)?.kind === 'brauerei' && !store.state.brauerei.owned) renderSelection();
  });
  store.on('energy', () => {
    if (store.selection?.type === 'abnehmer') renderSelection(); // zugeteilter Strom
  });
  store.on('storage', () => {
    const s = store.selection;
    if (s?.type === 'abnehmer') renderSelection(); // Bierlager der Brauerei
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
  // Besitzer eines Kraftwerks oder der Brauerei gewechselt: Auswahlfeld neu zeichnen (nicht bei jeder Übertragung)
  const holderSig = (): string => {
    const s = store.selection;
    if (s?.type === 'kraftwerk') return store.world.kraftwerkOwner(s.id)?.id ?? '';
    if (s?.type === 'abnehmer') return store.world.brauereiOwner()?.id ?? '';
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
    if (store.selection) store.select(null);
  });
}

