// Tiny DOM helpers. Every string goes in through textContent, never innerHTML.
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined | null>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") {
      el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    } else if (k === "class") {
      el.className = String(v);
    } else if (k === "style") {
      el.style.cssText = String(v); // CSSOM, so a strict CSP without 'unsafe-inline' still allows it
    } else if (v === true) {
      el.setAttribute(k, "");
    } else {
      el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

let tipEl: HTMLDivElement | null = null;

/** Attach a hover/focus tooltip. Lines: first is the value (bold), the rest are context. */
export function tip(target: HTMLElement, lines: () => string[]): void {
  const show = (x: number, y: number) => {
    if (!tipEl) {
      tipEl = h("div", { class: "tip", role: "tooltip" });
      document.body.append(tipEl);
    }
    clear(tipEl);
    const [first, ...rest] = lines();
    tipEl.append(h("b", {}, first));
    for (const l of rest) tipEl.append(h("div", {}, l));
    const r = tipEl.getBoundingClientRect();
    const left = Math.min(window.innerWidth - r.width - 8, x + 14);
    const top = y + r.height + 20 > window.innerHeight ? y - r.height - 12 : y + 16;
    tipEl.style.left = `${Math.max(8, left)}px`;
    tipEl.style.top = `${Math.max(8, top)}px`;
    tipEl.hidden = false;
  };
  const hide = () => {
    if (tipEl) tipEl.hidden = true;
  };
  target.addEventListener("pointermove", (e) => show(e.clientX, e.clientY));
  target.addEventListener("pointerleave", hide);
  target.addEventListener("focus", () => {
    const r = target.getBoundingClientRect();
    show(r.left + r.width / 2, r.bottom - 8);
  });
  target.addEventListener("blur", hide);
}

export function hideTip(): void {
  if (tipEl) tipEl.hidden = true;
}

export interface BarItem {
  name: string;
  value: number;
  label: Node | string;
  tip: string[];
  burned?: boolean;
  us?: boolean;
}

/** Horizontal single-series bar list. Scale is shared within the list unless max is given. */
export function bars(items: BarItem[], opts: { max?: number; limit?: number; empty?: string } = {}): HTMLElement {
  const wrap = h("div");
  if (!items.length) {
    wrap.append(h("p", { class: "empty" }, opts.empty ?? "No games in this window."));
    return wrap;
  }
  const max = opts.max ?? Math.max(...items.map((i) => i.value), 1);
  const limit = opts.limit ?? items.length;
  const list = h("ul", { class: "bars" });
  const render = (n: number) => {
    clear(list);
    for (const it of items.slice(0, n)) {
      const li = h(
        "li",
        { class: `bar${it.burned ? " burned" : ""}${it.us ? " us" : ""}`, tabindex: 0 },
        h("span", { class: "name" }, it.name),
        h("span", { class: "track" }, h("span", { class: "fill", style: `width:${Math.max(2, (100 * it.value) / max)}%` })),
        h("span", { class: "val num" }, it.label),
      );
      li.setAttribute("aria-label", `${it.name}: ${it.tip.join(", ")}`);
      tip(li, () => it.tip);
      list.append(li);
    }
  };
  render(limit);
  wrap.append(list);
  if (items.length > limit) {
    let open = false;
    const btn = h("button", { class: "more", type: "button" }, `Show all ${items.length}`);
    btn.addEventListener("click", () => {
      open = !open;
      render(open ? items.length : limit);
      btn.textContent = open ? "Show fewer" : `Show all ${items.length}`;
    });
    wrap.append(btn);
  }
  return wrap;
}

export function valueLabel(main: string, rest: string): HTMLElement {
  return h("span", {}, h("b", {}, main), rest ? ` ${rest}` : "");
}

export const ROLE_LABEL: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export function fmtDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
