// Small DOM + event helpers. No framework.
// replaceChildren ignores null/false and flattens arrays, matching h()'s child rules.
{ const rc = Element.prototype.replaceChildren; Element.prototype.replaceChildren = function (...k) { return rc.apply(this, k.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false)); }; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** h('div.cls#id', {attrs, on:{click}}, ...children) */
export function h(tag, props = {}, ...kids) {
  if (props === null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = {}; }
  const m = /^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i.exec(tag) || [];
  const el = document.createElement(m[1] || 'div');
  for (const part of (m[2] || '').match(/[.#][\w-]+/g) || []) part[0] === '.' ? el.classList.add(part.slice(1)) : (el.id = part.slice(1));
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const svg = (markup, cls = '') => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 20 20" class="${cls}" aria-hidden="true">${markup}</svg>`; return t.content.firstChild; };
export const ICON = {
  x: '<path d="m5 5 10 10M15 5 5 15"/>', plus: '<path d="M10 4v12M4 10h12"/>', play: '<path d="M6 4.5v11l9-5.5z" fill="currentColor"/>', pause: '<path d="M6.5 4.5v11M13.5 4.5v11" stroke-width="2.6"/>', stop: '<rect x="5" y="5" width="10" height="10" rx="1.5" fill="currentColor"/>',
  chain: '<path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-.9.9M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l.9-.9"/>', fx: '<path d="M8 16c1.5 0 2-1 2.3-3l1-6c.3-2 .9-3 2.4-3M7 9h6M12.5 11.5l3 3.5m0-3.5-3 3.5"/>',
  note: '<path d="M5 3.5h7l3 3V16.5H5z"/><path d="M12 3.5v3h3M7.5 10h5M7.5 13h3.5"/>', spark: '<path d="M10 2.5 11.6 8l5.4 2-5.4 2L10 17.5 8.4 12 3 10l5.4-2z"/>', check: '<path d="m4.5 10.5 3.5 3.5 7.5-8"/>', trash: '<path d="M4.5 6h11M8 6V4h4v2M6 6l.7 10h6.6L14 6"/>', link: '<path d="M8 12 12 8M7 9.5 5.5 11a2.5 2.5 0 0 0 3.5 3.5l1.5-1.5M13 10.5l1.5-1.5A2.5 2.5 0 0 0 11 5.5L9.5 7"/>', crown: '<path d="M3 15 4.5 6l3.5 3.5L10 4l2 5.5L15.5 6 17 15z"/>', send: '<path d="M3.5 10h11m0 0-4-4m4 4-4 4"/>', reset: '<path d="M4.5 10a5.5 5.5 0 1 0 1.6-3.9M4.5 3.5v3h3"/>',
};
export const icon = (name, cls) => svg(ICON[name] || '', cls);

export class Bus {
  #m = new Map();
  on(ev, fn) { (this.#m.get(ev) || this.#m.set(ev, new Set()).get(ev)).add(fn); return () => this.#m.get(ev)?.delete(fn); }
  emit(ev, ...a) { for (const fn of this.#m.get(ev) || []) { try { fn(...a); } catch (e) { console.error(ev, e); } } }
}
export const bus = new Bus();

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const isBlank = v => v === null || v === undefined || v === '';
export function fmt(v, digits) {
  if (isBlank(v)) return '∅';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const d = digits ?? (a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : a >= 1 ? 2 : 3);
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(1) + 'k';
  return Number(v.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d });
}
/** A "nice" step for a numeric span, for nudging handles. */
export function niceStep(span) {
  if (!(span > 0)) return 1;
  const raw = span / 100, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
export const roundTo = (v, step) => { const d = Math.max(0, -Math.floor(Math.log10(step)) + 1); return Number((Math.round(v / step) * step).toFixed(Math.min(10, d))); };
export function colName(c) { let s = ''; c += 1; while (c) { const r = (c - 1) % 26; s = String.fromCharCode(65 + r) + s; c = Math.floor((c - 1) / 26); } return s; }
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const raf = () => new Promise(r => requestAnimationFrame(r));
export function download(bytes, name, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export function csvCell(v) {
  if (isBlank(v)) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
export function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
