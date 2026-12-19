import { CROPS, CROP_IDS, MACHINES, SELL_FACTOR, type CropId } from '../config/balance';
import { formatDate, formatMonths, monthName, monthOf } from '../core/clock';
import { actionsForKind, checkAction, fieldStage, ripeDay, rentPerYear, revenueFor, yieldFactor } from '../core/fields';
import { formatEuro, formatHa } from '../core/format';
import type { GameStore } from '../core/store';
import type { FieldKind } from '../core/mapTypes';
import type { GameApi } from '../game';
import { button, el, setClickHook } from './dom';
import { ACTION_LABEL, KIND_LABEL, fuelText, machineLabel, machineStatus, stageLabel } from './labels';
import { checkPlan, occupancy } from '../core/plan';
import { planPie } from './pie';
import {
  fleetWindow, helpWindow, machineShopWindow, mailWindow, seedWindow, settingsWindow, townHallWindow,
  type Ctx, type WindowContent, type WindowId,
} from './windows';

export function createUI(store: GameStore, api: GameApi, root: HTMLElement): void {
  root.replaceChildren();
  setClickHook(() => api.playSfx('click'));

  // ---------- Fenster ----------
  let win: { id: WindowId; el: HTMLElement; content: WindowContent } | null = null;
  const ctx: Ctx = { store, api, closeWindow: () => closeWindow() };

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
    const content = { saatgut: seedWindow, maschinen: machineShopWindow, fuhrpark: fleetWindow, rathaus: townHallWindow, post: mailWindow, einstellungen: settingsWindow, anleitung: helpWindow }[id](ctx);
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
  const speedBtns = ([[0, 'II'], [1, '1×'], [2, '2×'], [4, '4×'], [10, '10×']] as const).map(([v, label]) => ({ v, b: button(label, () => store.setSpeed(v)) }));
  root.appendChild(el('div', { id: 'topbar', class: 'panel' },
    el('span', { class: 'title' }, 'Mai-Sach'),
    el('div', { class: 'mid' }, dateEl, ...speedBtns.map((s) => s.b)),
    el('div', { class: 'right' }, areaEl, revEl, moneyEl, button('?', () => openWindow('anleitung'), { title: 'Anleitung' }), button('⚙', () => openWindow('einstellungen'), { title: 'Einstellungen' }))));
  const refreshBar = () => {
    const s = store.state;
    dateEl.textContent = formatDate(s.day);
    areaEl.textContent = `Fläche: ${formatHa(store.ownedAreaHa())} ha`;
    revEl.textContent = `Einnahmen gesamt: ${formatEuro(s.totalRevenue)}`;
    const m = Math.round(s.money);
    moneyEl.textContent = formatEuro(m) + (m < 0 ? ' (Dispo)' : '');
    moneyEl.classList.toggle('neg', m < 0);
    for (const { v, b } of speedBtns) b.classList.toggle('active', s.speed === v);
  };
  for (const e of ['day', 'money', 'fields', 'speed'] as const) store.on(e, refreshBar);
  refreshBar();

  // ---------- Linke Leiste ----------
  const badge = el('span', { class: 'badge' });
  root.appendChild(el('div', { id: 'leftbar', class: 'panel' },
    button('Saatgut', () => openWindow('saatgut')),
    button('Maschinen', () => openWindow('maschinen')),
    button('Fuhrpark', () => openWindow('fuhrpark')),
    button('Rathaus', () => openWindow('rathaus')),
    button(el('span', {}, 'Postfach', badge), () => openWindow('post'))));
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
      button('Hof', () => api.centerOn(store.map.hof.x, store.map.hof.y, 1.5)))));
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
  let machineFuelEl: HTMLElement | null = null;
  let machineShown: { id: string; status: string } | null = null;

  const machineStatusText = (): string => {
    const s = store.selection;
    const m = s?.type === 'machine' ? store.state.machines.find((x) => x.id === s.id) : undefined;
    return m ? machineStatus(store, m) : '';
  };

  let planMonth: number | null = null; // im Anbauplan angewählter Monat

  const planSection = (fieldId: string): HTMLElement => {
    const fs = store.state.fields[fieldId]!;
    const month = monthOf(store.state.day);
    const box = el('div', { class: 'plan' }, el('h4', {}, 'Anbauplan (Aussaat nach Monaten)'));
    box.appendChild(planPie(fs.plan, month, planMonth, (m) => { planMonth = planMonth === m ? null : m; api.playSfx('select'); renderSelection(); }));
    box.appendChild(el('div', { class: 'chips' }, ...CROP_IDS.map((id) =>
      el('span', { class: 'chip' }, el('i', { style: `background:${CROPS[id].planColor}` }), `${CROPS[id].name}: ${formatMonths(CROPS[id].sowMonths)}`))));
    box.appendChild(el('div', { class: 'muted' }, 'Kräftige Farbe: Aussaat · helle Farbe: belegt bis zur Ernte (E)'));
    if (planMonth === null) {
      box.appendChild(el('div', { class: 'muted' }, fs.plan.some((c) => c) ? 'Tippe einen Monat an, um den Plan zu ändern. Freie Monate kannst du jederzeit verplanen.' : 'Tippe einen Monat an und lege fest, was dann gesät wird. Das Feld ist dann gleich bis zur Ernte belegt.'));
    } else {
      const m = planMonth;
      const o = occupancy(fs.plan)[m];
      if (o && fs.plan[m] === null) {
        box.appendChild(el('div', {}, `${monthName(m)}: ${CROPS[o.crop].name} wächst${o.harvest ? ', Ernte' : ''} (Aussaat im ${monthName(o.sowMonth)})`));
        box.appendChild(button(`Aussaat im ${monthName(o.sowMonth)} entfernen`, () => {
          const r = store.setPlanMonth(fieldId, o.sowMonth, null);
          api.playSfx(r.ok ? 'confirm' : 'error');
        }));
      } else {
        const options = CROP_IDS.filter((id) => CROPS[id].sowMonths.includes(m));
        const msg = el('div', { class: 'err' });
        const select = el('select', { onchange: (e: Event) => {
          const r = store.setPlanMonth(fieldId, m, ((e.target as HTMLSelectElement).value || null) as CropId | null);
          api.playSfx(r.ok ? 'confirm' : 'error');
          if (!r.ok) { msg.textContent = r.reason; select.value = fs.plan[m] ?? ''; }
        } }, el('option', { value: '' }, 'frei (noch offen)'), ...options.map((id) => {
          const fits = id === fs.plan[m] || checkPlan(fs.plan, m, id).ok;
          return el('option', { value: id }, `${CROPS[id].name} säen${fits ? '' : ' (belegt)'}`);
        }));
        select.value = fs.plan[m] ?? '';
        box.appendChild(el('label', {}, `${monthName(m)}:`, select));
        box.appendChild(msg);
        if (!options.length) box.appendChild(el('div', { class: 'muted' }, 'In diesem Monat kann nichts gesät werden.'));
      }
    }
    if (fs.assigned.saeen && !fs.plan.some((c) => c)) box.appendChild(el('div', { class: 'err' }, 'Ohne Plan wird nicht gesät.'));
    return box;
  };

  const automationSection = (fieldId: string, kind: FieldKind): HTMLElement => {
    const fs = store.state.fields[fieldId]!;
    const box = el('div', { class: 'auto' }, el('h4', {}, 'Automatik'));
    const done = (r: { ok: boolean }) => api.playSfx(r.ok ? 'confirm' : 'error');
    for (const action of actionsForKind(kind)) {
      const machines = store.state.machines.filter((x) => MACHINES[x.type].action === action);
      if (!machines.length) {
        box.appendChild(el('div', { class: 'muted' }, `${ACTION_LABEL[action]}: keine passende Maschine`));
        continue;
      }
      const select = el('select', { onchange: (e: Event) => done(store.assignMachine(fieldId, action, (e.target as HTMLSelectElement).value || null)) },
        el('option', { value: '' }, 'von Hand'), ...machines.map((x) => el('option', { value: x.id }, machineLabel(x))));
      select.value = fs.assigned[action] ?? '';
      box.appendChild(el('label', {}, `${ACTION_LABEL[action]}:`, select));
    }
    if (kind === 'acker') box.appendChild(planSection(fieldId));
    return box;
  };

  const renderSelection = () => {
    sel.replaceChildren();
    machineStatusEl = null;
    machineFuelEl = null;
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
        el('div', { class: 'row' }, el('span', {}, 'Betriebskosten'), el('span', {}, `${formatEuro(spec.costPerDay)}/Tag`)),
        el('div', {}, mine.length ? `Automatisch auf: ${mine.map((f) => f.name).join(', ')}` : 'Keinem Feld dauerhaft zugeordnet'),
        el('div', { class: 'muted' }, 'Klicke auf eines deiner Felder, um eine Aufgabe zu vergeben.'));
      const btns = el('div', { class: 'buttons' });
      if (m.status === 'anfahrt' || m.status === 'arbeit')
        btns.appendChild(button('Abbrechen', () => { const r = store.cancelJob(m.id); api.playSfx(r.ok ? 'confirm' : 'error'); }));
      if (m.status === 'bereit')
        btns.appendChild(button(`Verkaufen (+${formatEuro(spec.price * SELL_FACTOR)})`, () => {
          if (confirm(`${spec.name} wirklich verkaufen?`)) { const r = store.sellMachine(m.id); api.playSfx(r.ok ? 'confirm' : 'error'); }
        }));
      sel.appendChild(btns);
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
        sel.appendChild(el('div', {}, `Erntereif ab ${formatDate(ripeDay(fs))}`));
        const f = yieldFactor(fs, day);
        if (f < 1) sel.appendChild(el('div', { class: 'neg' }, `Ertrag: ${Math.round(f * 100)} %`));
      }
      if (fs?.owned) {
        sel.appendChild(el('div', {}, `Gepachtet bis ${formatDate(fs.leasedUntil)}`));
        sel.appendChild(el('div', {}, `Pacht: ${formatEuro(rentPerYear(def))}/Jahr`));
        sel.appendChild(automationSection(def.id, def.kind));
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
  store.on('selection', () => { planMonth = null; renderSelection(); });
  store.on('fields', () => { if (store.selection?.type === 'field') renderSelection(); });
  store.on('day', () => { if (store.selection?.type === 'field') renderSelection(); });
  store.on('machines', () => {
    const s = store.selection;
    if (s?.type !== 'machine') return;
    const m = store.state.machines.find((x) => x.id === s.id);
    if (!m || !machineShown || machineShown.id !== m.id || machineShown.status !== m.status) renderSelection();
    else if (machineStatusEl) {
      machineStatusEl.textContent = machineStatusText();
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
  api.onActionRequest = (machineId, fieldId, cx, cy) => {
    closePopup();
    closeWindow();
    const m = store.state.machines.find((x) => x.id === machineId);
    const def = store.fieldById.get(fieldId);
    if (!m || !def) return;
    const fs = store.state.fields[fieldId];
    const spec = MACHINES[m.type];
    const p = el('div', { class: 'popup' }, el('h4', {}, def.name));
    const msg = el('div', { class: 'err' });
    if (!fs?.owned) {
      p.append(el('div', {}, 'Feld gehört dir nicht'),
        el('div', { class: 'entry' }, button('Im Rathaus pachten', () => {
          closePopup();
          store.select({ type: 'field', id: fieldId });
        })));
    } else {
      const busy = m.status !== 'bereit' && m.status !== 'rueckfahrt';
      const entry = (label: string, crop: CropId | null) => {
        const chk = busy
          ? { ok: false as const, reason: 'Maschine ist beschäftigt – erst abbrechen' }
          : checkAction(def, fs, m.type, spec.action, crop, store.state);
        const row = el('div', { class: 'entry' }, button(label, () => {
          const r = store.assignJob(m.id, fieldId, crop);
          if (r.ok) { api.playSfx('confirm'); closePopup(); }
          else { api.playSfx('error'); msg.textContent = r.reason; }
        }, { disabled: !chk.ok }));
        if (!chk.ok) row.appendChild(el('div', { class: 'reason' }, chk.reason));
        p.appendChild(row);
      };
      const day = store.state.day;
      switch (spec.action) {
        case 'saeen': for (const id of CROP_IDS) entry(`${CROPS[id].name} säen`, id); break;
        case 'ernten': entry(`Ernten (ca. ${formatEuro(revenueFor(def, fs, 'ernten', day))})`, null); break;
        case 'maehen': entry(`Mähen (ca. ${formatEuro(revenueFor(def, fs, 'maehen', day))})`, null); break;
        case 'abholzen': entry(`Abholzen (ca. ${formatEuro(revenueFor(def, fs, 'abholzen', day))})`, null); break;
      }
      p.appendChild(el('h4', { class: 'sub' }, 'Dauerhaft'));
      const permanent = (label: string, run: () => { ok: boolean; reason?: string }) =>
        p.appendChild(el('div', { class: 'entry' }, button(label, () => {
          const r = run();
          if (r.ok) { api.playSfx('confirm'); closePopup(); }
          else { api.playSfx('error'); msg.textContent = r.reason ?? ''; }
        })));
      const mine = fs.assigned[spec.action] === m.id;
      if (spec.action === 'saeen') {
        permanent(mine ? '✓ Automatisch säen (zugeordnet)' : 'Automatisch säen', () => {
          const r = store.assignMachine(fieldId, 'saeen', m.id);
          if (r.ok && !fs.plan.some((c) => c)) store.select({ type: 'field', id: fieldId }); // dort den Anbauplan festlegen
          return r;
        });
      } else {
        permanent(mine ? '✓ Automatisch (zugeordnet)' : `Automatisch ${ACTION_LABEL[spec.action].toLowerCase()}`, () => store.assignMachine(fieldId, spec.action, m.id));
      }
      if (mine) permanent('Zuordnung aufheben', () => store.assignMachine(fieldId, spec.action, null));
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

  // ---------- Esc ----------
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (closePopup()) return;
    if (closeWindow()) return;
    if (store.selection) store.select(null);
  });
}

