import { GOODS, type GoodId } from '../config/balance';
import { abnehmerArten } from '../core/format';
import type { GameStore } from '../core/store';
import { GEMEINDE, anteile, buyersOf, nurEigene, type Anteile } from '../core/verteilung';
import { button, el } from './dom';

/**
 * Eingabefelder für die Verteilung dieser Waren: eine Zeile je gekauftem Betrieb und eine für die Gemeinde.
 * „Speichern“ geht, sobald jede Ware zusammen 100 % (oder 0 %) ergibt; `extra` sind weitere Knöpfe daneben.
 * `neu` sind die Waren, für deren Abnehmer der Spieler gerade einen Betrieb gekauft hat: Vorbelegt sind dann nur die eigenen.
 */
export function verteilungForm(store: GameStore, goods: GoodId[], onSaved: () => void, extra: Node[] = [], neu: ReadonlySet<GoodId> = new Set()): HTMLElement {
  const msg = el('div', { class: 'err' });
  const sections: { good: GoodId; before: string; prefilled: boolean; shares: () => Anteile; valid: () => boolean }[] = [];
  const update = () => { save.disabled = !sections.every((s) => s.valid()); };
  const save = button('Speichern', () => {
    for (const s of sections) {
      const shares = s.shares();
      // Eine Vorbelegung wird immer gespeichert, auch zurückgestellt auf den bisherigen Stand: sonst käme sie wieder.
      if (!s.prefilled && JSON.stringify(shares) === s.before) continue;
      const r = store.setVerteilung(s.good, shares);
      if (!r.ok) { msg.textContent = r.reason; return; }
    }
    onSaved();
  }, { class: 'primary' });

  const blocks = goods.map((good) => {
    const now = anteile(store, good);
    const own = nurEigene(store, good);
    // Vorbelegt wird nach einem eigenen Kauf und solange für die Ware noch nie etwas gespeichert wurde.
    const prefill = own && (neu.has(good) || store.state.verteilung[good] === undefined) ? own : null;
    const free = buyersOf(store, good, false);
    const targets = buyersOf(store, good, true).map((b) => {
      const holder = store.world.betriebOwner(b.id);
      return { key: b.id, label: `${b.label} (${holder ? holder.name : 'deine'})` };
    });
    if (free.length) {
      targets.push({ key: GEMEINDE, label: free.length === 1 ? `Gemeinde: ${free[0]!.label}` : `Gemeinde (${free.length} ${abnehmerArten(good, free)}, reihum)` });
    }
    const sum = el('div', { class: 'muted' });
    const inputs = targets.map((t) => ({ key: t.key, label: t.label, input: el('input', { type: 'number', min: 0, max: 100, step: 5, value: (prefill ?? now)[t.key] ?? 0 }) }));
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
    // Verglichen wird mit dem, was gilt (nicht mit dem Vorbelegten), in derselben Reihenfolge wie `shares()`.
    const active = targets.filter((t) => (now[t.key] ?? 0) !== 0);
    const before = JSON.stringify(Object.fromEntries(active.map((t) => [t.key, now[t.key]!])));
    sections.push({ good, before, prefilled: prefill !== null, shares, valid });
    const hint = prefill && JSON.stringify(shares()) !== before
      ? el('div', { class: 'muted' }, `Vorbelegt: nur deine eigenen Betriebe. Das gilt erst nach „Speichern“. Bisher: ${active.map((t) => `${t.label} ${now[t.key]} %`).join(', ') || 'keine Lieferung'}.`)
      : null;
    const block = el('div', { class: 'verteilung' }, el('h3', {}, GOODS[good].name), hint,
      ...inputs.map((i) => el('label', { class: 'anteil' }, el('span', {}, i.label), i.input, '%')), sum);
    return { block, refresh };
  });
  const form = el('div', {}, ...blocks.map((b) => b.block), msg, el('div', { class: 'btnrow' }, save, ...extra));
  for (const b of blocks) b.refresh();
  return form;
}
