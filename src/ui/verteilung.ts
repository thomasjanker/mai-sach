import { BUYERS, GOODS, type GoodId } from '../config/balance';
import type { GameStore } from '../core/store';
import { GEMEINDE, anteile, buyersOf, type Anteile } from '../core/verteilung';
import { button, el } from './dom';

/**
 * Eingabefelder für die Verteilung dieser Waren: eine Zeile je gekauftem Betrieb und eine für die Gemeinde.
 * „Speichern“ geht, sobald jede Ware zusammen 100 % (oder 0 %) ergibt; `extra` sind weitere Knöpfe daneben.
 */
export function verteilungForm(store: GameStore, goods: GoodId[], onSaved: () => void, extra: Node[] = []): HTMLElement {
  const msg = el('div', { class: 'err' });
  const sections: { good: GoodId; before: string; shares: () => Anteile; valid: () => boolean }[] = [];
  const update = () => { save.disabled = !sections.every((s) => s.valid()); };
  const save = button('Speichern', () => {
    for (const s of sections) {
      const shares = s.shares();
      if (JSON.stringify(shares) === s.before) continue;
      const r = store.setVerteilung(s.good, shares);
      if (!r.ok) { msg.textContent = r.reason; return; }
    }
    onSaved();
  }, { class: 'primary' });

  const blocks = goods.map((good) => {
    const kind = GOODS[good].buyer;
    const now = anteile(store, good);
    const free = buyersOf(store, good, false);
    const targets = buyersOf(store, good, true).map((b) => {
      const holder = store.world.betriebOwner(b.id);
      return { key: b.id, label: `${b.label} (${holder ? holder.name : 'deine'})` };
    });
    if (free.length) {
      targets.push({ key: GEMEINDE, label: free.length === 1 ? `Gemeinde: ${free[0]!.label}` : `Gemeinde (${free.length} ${BUYERS[kind].plural}, reihum)` });
    }
    const sum = el('div', { class: 'muted' });
    const inputs = targets.map((t) => ({ key: t.key, label: t.label, input: el('input', { type: 'number', min: 0, max: 100, step: 5, value: now[t.key] ?? 0 }) }));
    const shares = (): Anteile => Object.fromEntries(inputs.map((i) => [i.key, Number(i.input.value)] as const).filter(([, pct]) => pct !== 0));
    const total = () => Object.values(shares()).reduce((a, b) => a + b, 0);
    const valid = () => {
      const values = Object.values(shares());
      return values.every((v) => Number.isInteger(v) && v > 0 && v <= 100) && (total() === 0 || total() === 100);
    };
    const refresh = () => {
      const s = total();
      sum.textContent = s === 0 ? `Nichts eingestellt: ${GOODS[good].name} wird nicht geliefert.` : `Summe: ${s} %${valid() ? '' : ' – es müssen 100 % sein'}`;
      sum.className = valid() && s > 0 ? 'muted' : 'err';
      update();
    };
    for (const i of inputs) i.input.addEventListener('input', refresh);
    sections.push({ good, before: JSON.stringify(shares()), shares, valid });
    const block = el('div', { class: 'verteilung' }, el('h3', {}, GOODS[good].name),
      ...inputs.map((i) => el('label', { class: 'anteil' }, el('span', {}, i.label), i.input, '%')), sum);
    return { block, refresh };
  });
  const form = el('div', {}, ...blocks.map((b) => b.block), msg, el('div', { class: 'btnrow' }, save, ...extra));
  for (const b of blocks) b.refresh();
  return form;
}
