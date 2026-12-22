type Child = Node | string | number | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, unknown> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') e.className = String(v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'min' || k === 'max' || k === 'step') (e as any)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  append(e, children);
  return e;
}

export function append(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    parent.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
}

const NS = 'http://www.w3.org/2000/svg';
export function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

let clickHook: () => void = () => {};
export const setClickHook = (fn: () => void): void => {
  clickHook = fn;
};

/** Gezeichneter Button; spielt Klickgeräusch. */
export function button(label: Child, onClick: (ev: MouseEvent) => void, opts: { disabled?: boolean; title?: string; class?: string } = {}): HTMLButtonElement {
  return el('button', {
    class: opts.class ?? '', disabled: opts.disabled, title: opts.title, type: 'button',
    onclick: (ev: MouseEvent) => {
      clickHook();
      onClick(ev);
    },
  }, label);
}
