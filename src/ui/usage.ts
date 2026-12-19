import { USAGE_DAYS, utilization } from '../core/usage';
import type { MachineState } from '../core/types';
import { el } from './dom';

const pct = (v: number): string => `${Math.round(v * 100)} %`;
const COLORS = ['arbeit', 'fahrt', 'tanken', 'steht'] as const;

/** Auslastungsbalken einer Maschine (Arbeit, Fahrt, Tanken, Stillstand) mit Zahl; `update` frischt ihn auf. */
export function usageView(m: MachineState): { el: HTMLElement; update: (m: MachineState) => void } {
  const segs = COLORS.map((c) => el('span', { class: `seg ${c}` }));
  const text = el('div', { class: 'usage-text' });
  const root = el('div', { class: 'usage' }, el('div', { class: 'usage-bar' }, ...segs), text);
  const update = (mm: MachineState) => {
    const u = utilization(mm);
    [u.arbeit, u.fahrt, u.tanken, u.steht].forEach((v, i) => { segs[i]!.style.width = `${(v * 100).toFixed(1)}%`; });
    text.textContent = `Auslastung ${pct(u.auslastung)} (Arbeit ${pct(u.arbeit)}, Fahrt ${pct(u.fahrt)}, Tanken ${pct(u.tanken)})`;
    root.title = `Anteil der Zeit im Einsatz, letzte ${USAGE_DAYS} Tage\nArbeit ${pct(u.arbeit)} · Fahrt ${pct(u.fahrt)} · Tanken ${pct(u.tanken)} · Stillstand am Hof ${pct(u.steht)}`;
  };
  update(m);
  return { el: root, update };
}

/** Kleiner Auslastungsbalken mit Prozentzahl für Auswahllisten. */
export function usageMini(m: MachineState): HTMLElement {
  const u = utilization(m);
  const seg = (cls: string, v: number) => el('span', { class: `seg ${cls}`, style: `width:${(v * 100).toFixed(1)}%` });
  return el('span', { class: 'usage-mini', title: `Auslastung der letzten ${USAGE_DAYS} Tage: Arbeit ${pct(u.arbeit)}, Fahrt ${pct(u.fahrt)}, Tanken ${pct(u.tanken)}` },
    el('span', { class: 'usage-bar' }, seg('arbeit', u.arbeit), seg('fahrt', u.fahrt), seg('tanken', u.tanken), seg('steht', u.steht)),
    el('span', { class: 'pct' }, pct(u.auslastung)));
}
