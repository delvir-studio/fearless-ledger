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

/** Unit sizes from the design: each square is one game (or one series for "wide"). */
export type UnitSize = "xs" | "s" | "m" | "l" | "wide";
const FIT: Record<UnitSize, number> = { xs: 14, s: 24, m: 36, l: 36, wide: 18 };

/**
 * A strip of unit squares: `filled` solid, then `hollow` outlined. Past `fit` units the squares
 * narrow (still one per game) so a large sample stays a few lines tall.
 */
export function units(filled: number, hollow: number, size: UnitSize, label: string, fit = FIT[size]): HTMLElement {
  const total = Math.max(0, filled) + Math.max(0, hollow);
  const dense = total > fit * 2 ? " d2" : total > fit ? " d1" : "";
  const el = h("div", { class: `units u-${size}${dense}`, role: "img", "aria-label": label });
  for (let i = 0; i < total; i++) el.append(h("span", { class: i < filled ? "on" : "off" }));
  return el;
}

/** A small filled tag (league, role). */
export function chip(text: string, cls = ""): HTMLElement {
  return h("span", { class: `chip-tag${cls ? ` ${cls}` : ""}` }, text);
}

/** Show the first `limit` rows, with a "Show all N" toggle when there are more. */
export function withMore(total: number, limit: number, render: (n: number) => void): HTMLElement | null {
  render(Math.min(total, limit));
  if (total <= limit) return null;
  let open = false;
  const btn = h("button", { class: "btn more", type: "button" }, `Show all ${total}`);
  btn.addEventListener("click", () => {
    open = !open;
    render(open ? total : limit);
    btn.textContent = open ? "Show fewer" : `Show all ${total}`;
  });
  return h("div", { class: "more-wrap" }, btn);
}

export interface RowItem {
  name: string;
  /** Filled squares. */
  count: number;
  /** Outlined squares after the filled ones. */
  hollow?: number;
  /** Spoken description of the squares. */
  aria: string;
  label: Node | string;
  tip: string[];
  burned?: boolean;
  us?: boolean;
}

/** Ruled list of champion rows: name, unit squares, value. */
export function rows(items: RowItem[], opts: { limit?: number; empty?: string; size?: UnitSize; fit?: number } = {}): HTMLElement {
  const wrap = h("div", { class: "rows-wrap" });
  if (!items.length) {
    wrap.append(h("p", { class: "empty" }, opts.empty ?? "No games in this window."));
    return wrap;
  }
  const size = opts.size ?? "m";
  const body = h("tbody");
  const table = h(
    "table",
    { class: `t rows rows-${size}` },
    h("colgroup", {}, h("col", { class: "c-name" }), h("col", { class: "c-units" }), h("col", { class: "c-val" })),
    body,
  );
  const more = withMore(items.length, opts.limit ?? items.length, (n) => {
    clear(body);
    for (const it of items.slice(0, n)) {
      const tr = h(
        "tr",
        { class: `${it.burned ? "burned" : ""}${it.us ? " us" : ""}`.trim() || undefined, tabindex: 0 },
        h("th", { scope: "row" }, it.name),
        h("td", {}, units(it.count, it.hollow ?? 0, size, it.aria, opts.fit)),
        h("td", { class: "val" }, it.label),
      );
      tr.setAttribute("aria-label", `${it.name}: ${it.tip.join(", ")}`);
      tip(tr, () => it.tip);
      body.append(tr);
    }
  });
  wrap.append(table);
  if (more) wrap.append(more);
  return wrap;
}

export function valueLabel(main: string, rest: string): HTMLElement {
  return h("span", { class: "vl" }, h("b", {}, main), rest ? ` ${rest}` : "");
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
