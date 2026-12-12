// Entry point. One way to do each thing:
//   • the GridCraft grid is where data is viewed and edited;
//   • the lane above the headers only *shows* column intelligence — click a column to open its modal;
//   • every setting lives in exactly one game modal (column, figure of merit, group).
import { grid, LANE_H } from './grid.js';
import { rebuildLookups } from './model.js';
import { state, ingest, touch, col, inputs, outputs, merits, ROLE_LABEL, GROUP_COLORS, BAND_MODES, bandText, describeGroup, feasibility, ready, compileMerit, meritHistory } from './model.js';
import { $, $$, h, svg, bus, fmt, clamp, niceStep, roundTo, colName, download, icon, isBlank } from './util.js';
import { oracle, checkModel, signature } from './oracle.js';
const lane = $('#lane');
let picks = new Set();
let pendingPreset = null;
const profiles = new Map();
export function sheetConfig() {
  const cols = Object.fromEntries(state.cols.filter(c => c.name).map(c => {
    const { name, idx, stats, ranges, detected, lookupError, lookup, error, ...cfg } = c;
    if (lookup) { const { table, ...link } = lookup; cfg.lookup = link; }
    return [name, cfg];
  }));
  return structuredClone({ cols, groups: state.groups });
}
export function otherSheets() {
  return Object.fromEntries([...profiles].filter(([name]) => name !== state.sheets[state.dataSheet] && state.sheets.includes(name)));
}
function switchTrainingSheet(i) {
  if (state.dataSheet===i || !state.sheets[i]) return;
  const old=state.sheets[state.dataSheet];
  if(old && state.table) profiles.set(old, sheetConfig());
  pendingPreset=structuredClone(profiles.get(state.sheets[i])) || null;
  state.dataSheet=i; state.cols=[];state.groups=[];picks.clear();
  for(const k in meritDefs) delete meritDefs[k];
  grid.activate(i);
  reread();
}
const meritDefs = Object.create(null); // name → merit config, so a freshly written column is recognised as a merit

function toast(msg, kind = '') {
  const t = h('div.toast' + (kind ? '.' + kind : ''), h('span.t-dot'), h('span', msg));
  $('#toasts').append(t); bus.emit('toast', kind); setTimeout(() => t.classList.add('gone'), 3900); setTimeout(() => t.remove(), 4300);
}

// ============================================================= boot & sync
async function boot() {
  await ready();
  await grid.start($('#gridCanvas'));
}
function openBytes(bytes, name, preset, sheet=0) {
  closeCurrent?.();
  picks.clear();
  grid.open(bytes, name);
  state.fileName = name; state.cols = []; state.groups = []; state.dataSheet = sheet;
  for (const k of Object.keys(meritDefs)) delete meritDefs[k];
  profiles.clear();
  for (const [name, cfg] of Object.entries(preset?.profiles || {})) profiles.set(name,cfg);
  pendingPreset = preset || null;
  state.sheets=[];
  state.table=null;state.feas=null;
}
const questPreset = {
  cols: {
    campaign_id: { role: 'id' }, store_id: { role: 'input', lookup: { sheet: 'Stores', keyName: 'store_id', alias: 'store' } },
    new_customers: { role: 'output', goal:{mode:'atleast',lo:800,hi:1922} }, delivery_cost_k: { role: 'output' }, csat: { role: 'output' },
  },
  groups: [{ id: 'g1', name: 'Channel mix', color: GROUP_COLORS[0], columns: ['search_spend_k', 'social_spend_k', 'tv_spend_k', 'email_spend_k'], counts: [2, 3], sum: [20, 90] }],
};

// ---- lookups: another sheet whose key column matches this column's IDs and adds features
function lookupTable(sheet) {
  const i = state.sheets.indexOf(sheet);
  if (i < 0 || i === state.dataSheet) return null;
  return grid.read(i).values.map(r => r.map(v => (v === null || v === undefined ? '' : String(v))));
}
function refreshLookups() {
  for (const c of state.cols) {
    const L = c.lookup; if (!L) continue;
    L.table = lookupTable(L.sheet);
    const head = L.table?.[0] || [];
    if (L.keyName !== undefined && head.includes(L.keyName)) { /* resolve preset by names once the sheet exists */ L.key = head.indexOf(L.keyName); L.fields = (L.fieldNames || head.map((_, j) => j).filter(j => j !== L.key).map(j => head[j])).map(n => head.indexOf(n)).filter(j => j >= 0 && j !== L.key); delete L.keyName; delete L.fieldNames; c.classes = null; }
  }
  rebuildLookups();
  for (const c of state.cols) if (c.lookup){
    if(state.lookups[c.name])syncLinkedClasses(c);
    else if(!c.classes)c.classes=c.stats.cats.map(entry=>entry[0]);
  }
}
const lookupKeys = c => (c.lookup?.table || []).slice(1).map(r => r[c.lookup.key]).filter(Boolean);
function syncLinkedClasses(c) { const keys = lookupKeys(c); c.classes = c.classes ? c.classes.filter(k => keys.includes(k)) : keys;  }
const aliasFor = name => (name.replace(/[^A-Za-z0-9_]/g, '_').replace(/^[^A-Za-z]+/, '') || 'link').slice(0, 25);
function linkSection(c, redraw) {
  const others = state.sheets.filter((_, i) => i !== state.dataSheet);
  const box = h('div.link-box');
  if (!others.length) return h('div', label('Linked sheet'), h('p.hint', 'Add a sheet whose rows describe each ID (e.g. Stores) to link extra features.'));
  const L = c.lookup;
  const table = L ? L.table : null, head = table?.[0] || [];
  const sheetSel = h('select.inp', { 'aria-label': 'Lookup sheet', on: { change: e => {
    const sheet = e.target.value;
    if (!sheet) { c.lookup = null; c.classes = c.stats.cats.map(x => x[0]); refreshLookups(); touch('lookup'); return redraw(); }
    const t = lookupTable(sheet); const hd = t?.[0] || [];
    let key = hd.findIndex(x => x.trim() === c.name); if (key < 0) key = 0;
    c.lookup = { sheet, key, fields: hd.map((_, j) => j).filter(j => j !== key), alias: aliasFor(c.name), table: t };
    c.classes = null;
    if (c.role !== 'input') { c.role = 'input'; ui_toast(`${c.name} is now an Input: candidates pick a key, models see its attributes.`); }
    refreshLookups(); touch('lookup'); bus.emit('reggie', 'link'); redraw();
  } } }, h('option', { value: '' }, 'Not linked'), others.map(n => h('option', { value: n, selected: L?.sheet === n }, n)));
  box.append(h('div.row', h('span.micro', 'Sheet'), sheetSel));
  if (L && table) {
    box.append(h('div.row', h('span.micro', 'Key column'), h('select.inp', { 'aria-label': 'Lookup key column', on: { change: e => { L.key = Number(e.target.value); L.fields = L.fields.filter(j => j !== L.key); c.classes = null; refreshLookups(); touch('lookup'); redraw(); } } },
      head.map((n, j) => h('option', { value: j, selected: j === L.key }, n)))));
    box.append(h('div', h('div.micro', { style: { margin: '6px 0' } }, 'Features the models will see'), h('div.chips', head.map((n, j) => j === L.key ? null : h('button.chip', { 'aria-pressed': String(L.fields.includes(j)), on: { click: () => { L.fields = L.fields.includes(j) ? L.fields.filter(x => x !== j) : [...L.fields, j]; refreshLookups(); touch('lookup'); redraw(); } } }, n)))));
    const comp = state.lookups[c.name];
    box.append(c.lookupError ? h('div.verdict.bad', h('span.dot'), h('div', h('b', 'Cannot link: '), c.lookupError))
      : h('div.verdict.ok', h('span.dot'), h('div', h('b', 'Linked. '), `${comp.rows} keys · ${comp.names.length} feature${comp.names.length === 1 ? '' : 's'} · every ID matched. Models use ${comp.names.join(', ')} instead of the raw ID.`)));
    const keys = lookupKeys(c).slice(0, 4);
    box.append(h('table.board.mini', h('thead', h('tr', h('th', head[L.key]), L.fields.map(j => h('th', head[j])))),
      h('tbody', keys.map(k => { const r = table.find(x => x[L.key] === k); return h('tr', h('td', k), L.fields.map(j => h('td', r[j] === '' ? '∅' : r[j]))); }))));
  }
  return h('div', label('Linked sheet', 'IDs bring their own features'), box);
}
const ui_toast = (...a) => toast(...a);
function reread() {
  const { values, origin } = grid.read(state.dataSheet);
  ingest(values, origin, state.dataSheet, { cols: { ...(pendingPreset?.cols || {}), ...meritDefs } });
  if (pendingPreset?.groups) state.groups = structuredClone(pendingPreset.groups);
  pendingPreset = null;
  refreshLookups();
  writeMerits();
  touch('data');
}
bus.on('grid:data', l => {
  if(!state.fileName || !l.sheets.length)return;
  const prev=state.sheets[state.dataSheet];
  if(prev && l.sheets.includes(prev)) state.dataSheet=l.sheets.indexOf(prev);
  else if(prev && l.sheets.length<state.sheets.length || state.dataSheet>=l.sheets.length){
    state.dataSheet=0;state.cols=[];state.groups=[];
    pendingPreset=structuredClone(profiles.get(l.sheets[0]))||null;
    for(const k in meritDefs)delete meritDefs[k];
    picks.clear();
  }
  $('#gridBoot').hidden=true;
  state.sheets = l.sheets;
  $('#tableSheet').replaceChildren(...l.sheets.map((n, i) => h('option', { value: i, selected: i === state.dataSheet }, n)));
  reread();
});
document.addEventListener('change', e => { if(e.target.id==='tableSheet')switchTrainingSheet(Number(e.target.value)); });

/** Recompute every figure of merit and write changed cells into the real grid (blank stays blank). */
function writeMerits() {
  const t = state.table;
  for (const m of merits()) {
    let vals;
    try { vals = meritHistory(m); m.error = null; } catch (e) { m.error = e.message; continue; }
    const cur = t.rows.map(r => r[m.idx]);
    if (vals.every((v, i) => (v ?? null) === (cur[i] ?? null))) continue;
    grid.write(state.dataSheet, t.origin[0] + 1, t.origin[1] + m.idx, vals.map(v => [v]));
  }
}

// ============================================================= lane (display + entry point)
bus.on('grid:layout', renderLane);
bus.on('sheet:visible', () => renderLane(grid.layout));
let probe=0, probeTimer;
bus.on('model:changed', ({kind})=>{
  if(kind==='note')return;
  const token=++probe;
  clearTimeout(probeTimer);
  state.feas=null;
  if(!$('#sheet').inert)renderLane(grid.layout);
  probeTimer=setTimeout(async()=>{
    const bad=inputs().find(c=>c.lookupError);
    const result=bad?{ok:false,error:bad.lookupError}:await feasibility();
    if(token!==probe)return;
    state.feas=result;
    renderLane(grid.layout)
  },250);
});

function renderLane(l) {
  if (!l || !state.table || $('#sheet').inert) return;
  const w = l.lane[2];
  Object.assign(lane.style, { left: l.lane[0] + 'px', top: l.lane[1] + 'px', width: w + 'px', height: LANE_H + 'px' });
  lane.replaceChildren();
  const want = l.sheet === state.dataSheet ? LANE_H : 0;
  if (l.lane[3] !== want) grid.setLane(want);
  if (l.sheet !== state.dataSheet) return;
  const inner = h('div.lane-inner');
  const f = state.feas;
  inner.append(h('div.lane-corner', { style: { width: l.headerW + 'px' }, title: !f ? 'Checking rules…' : f.ok ? 'Rules are feasible (Rust sampler found valid candidates)' : `Rules conflict: ${f.error}`, on: { click: () => f && !f.ok && toast(f.error, 'err') } },
    h('span.feas-dot' + (!f ? '' : f.ok ? '.ok' : '.bad')), h('span.micro', 'LANE')));
  const off = state.table.origin[1];
  let lastRight = l.headerW, lastCol = -1;
  for (const [ci, x, cw] of l.cols) {
    const c = state.cols[ci - off];
    const left = x - l.lane[0];
    if (!c) {
      if (ci - off === state.cols.length && state.cols.length < 64) { // first empty column after the table: add a figure of merit
        inner.append(h('button.lane-add', { style: { left: left + 4 + 'px' }, title: 'Add a calculated figure of merit', on: { click: () => meritModal() } }, icon('fx'), 'Merit'));
      }
      continue;
    }
    const el = h('div.lane-col.' + c.role, { style: { left: left + 'px', width: cw + 'px' }, class: picks.has(c.name) ? 'pick' : '', title: `${c.name} · ${c.role}\nClick to configure · Shift-click to pick for a group` });
    el.append(h('div.head', h('span.role.' + c.role, ROLE_LABEL[c.role]), h('span.name', c.name),
      h('span.badges', c.lookup ? h('span.badge.' + (c.lookupError ? 'err' : 'link'), { title: c.lookupError || `Linked to ${c.lookup.sheet}: ${state.lookups[c.name]?.names.join(', ')}` }, '⛓') : null,
        c.stats.blanks ? h('span.badge.blank', { title: `${c.stats.blanks} truly blank cells (not zero)` }, '∅' + c.stats.blanks) : null)));
    el.append(miniPlot(c, cw - 6));
    const goal = c.goal ? bandText(c.goal, fmt) : c.desiredClass ? `= ${c.desiredClass}` : null;
    if (goal) el.append(h('span.goalchip', { style: { color: c.role === 'merit' ? 'var(--merit)' : 'var(--out)' } }, goal));
    el.addEventListener('click', e => {
      if (e.shiftKey || e.metaKey) { picks.has(c.name) ? picks.delete(c.name) : picks.add(c.name); renderLane(grid.layout); return; }
      picks.clear();
      grid.select(`${colName(ci)}${state.table.origin[0]+1}`);
      c.role === 'merit' ? meritModal(c) : columnModal(c);
    });
    inner.append(el);
    lastRight = Math.max(lastRight, left + cw); lastCol = ci;
  }
  drawGroupBars(inner, l, off);
  if (picks.size) {
    inner.append(h('div.lane-pill', { style: { left: clamp(lastRight / 2, 120, w - 120) + 'px' } }, `${picks.size} picked`,
      h('button.btn.gold.sm', { disabled: picks.size < 2, on: { click: groupPicks } }, icon('chain'), 'Group'),
      h('button.btn.ghost.sm', { on: { click: () => { picks.clear(); renderLane(grid.layout); } } }, 'Clear')));
  }
  inner.addEventListener('wheel', e => { e.preventDefault(); grid.scrollBy((e.shiftKey ? e.deltaY : e.deltaX) / (l.z || 1), 0); }, { passive: false });
  lane.append(inner);
}

/** Groups live on the sheet: a labelled bar over each group's member columns, packed into tiers. */
function drawGroupBars(inner, l, off) {
  const pos = new Map();
  for (const [ci, x, cw] of l.cols) { const c = state.cols[ci - off]; if (c) pos.set(c.name, { ci, x: x - l.lane[0], w: cw }); }
  const groups = state.groups.filter(g => g.columns.length);
  const span = g => { const idx = g.columns.map(n => col(n)?.idx ?? -1).filter(i => i >= 0); return [Math.min(...idx), Math.max(...idx)]; };
  const tiers = [];
  for (const g of groups) { const [a, b] = span(g); let t = tiers.findIndex(tr => tr.every(([x, y]) => b < x || a > y)); if (t < 0) { t = tiers.length; tiers.push([]); } tiers[t].push([a, b]); g._tier = t; }
  for (const g of groups) {
    const cells = g.columns.map(n => pos.get(n)).filter(Boolean).sort((a, b) => a.x - b.x);
    if (!cells.length) continue;
    const top = 3 + Math.min(g._tier, 1) * 13, hgt = g._tier > 1 ? 4 : 11;
    const runs = [];
    for (const c of cells) { const r = runs[runs.length - 1]; if (r && Math.abs(r.x1 - c.x) < 2) r.x1 = c.x + c.w; else runs.push({ x0: c.x, x1: c.x + c.w }); }
    const x0 = runs[0].x0, x1 = runs[runs.length - 1].x1;
    if (runs.length > 1) inner.append(h('div.glink', { style: { left: x0 + 6 + 'px', width: x1 - x0 - 12 + 'px', top: top + hgt / 2 + 'px', borderColor: g.color } }));
    runs.forEach((r, i) => inner.append(h('button.gbar', { style: { left: r.x0 + 3 + 'px', width: r.x1 - r.x0 - 6 + 'px', top: top + 'px', height: hgt + 'px', '--gc': g.color }, title: `${g.name}: ${describeGroup(g)} — click to edit`, 'aria-label': `Edit group ${g.name}`, on: { click: e => { e.stopPropagation(); groupModal(g); } } },
      i === 0 && hgt > 6 ? h('span', h('b', g.name), ' ', shortRule(g)) : null)));
  }
}
function shortRule(g) {
  const n = g.columns.length, cs = [...g.counts].sort((a, b) => a - b);
  const cnt = cs.length === n + 1 ? `any of ${n}` : cs.length > 1 && cs.every((v, i) => !i || v === cs[i - 1] + 1) ? `${cs[0]}–${cs[cs.length - 1]} of ${n}` : `${cs.join('/')} of ${n}`;
  return g.sum ? `${cnt} · Σ ${fmt(g.sum[0])}–${fmt(g.sum[1])}` : cnt;
}
function histogramSvg(c, W, H, cls, zoneOf) {
  const s = c.stats;
  if (c.kind === 'number' && s.hist && s.count) {
    const { bins, min, max } = s.hist, peak = Math.max(...bins, 1), bw = W / bins.length;
    let m = '';
    const zones = zoneOf ? zoneOf(min, max) : null;
    if (zones) for (const [a, b] of zones) { const x0 = clamp((a - min) / (max - min), 0, 1) * W, x1 = clamp((b - min) / (max - min), 0, 1) * W; m += `<rect class="zone z-${cls}" x="${x0}" y="0" width="${Math.max(1, x1 - x0)}" height="${H}"/>`; }
    bins.forEach((n, i) => {
      const mid = min + (i + .5) / bins.length * (max - min);
      const on = !zones || zones.some(([a, b]) => mid >= a && mid <= b);
      const bh = Math.max(n ? 2 : 0, n / peak * (H - 2));
      m += `<rect class="bar ${on ? cls : 'off'}" x="${i * bw + .5}" y="${H - bh}" width="${Math.max(1, bw - 1)}" height="${bh}" rx="1"/>`;
    });
    return { markup: m, min, max };
  }
  if (c.kind === 'category') {
    const top = s.cats.slice(0, 10), peak = Math.max(1, ...top.map(x => x[1])), bw = W / Math.max(1, top.length);
    let m = '';
    top.forEach(([v, n], i) => { const on = c.role !== 'input' || (c.classes || []).includes(v); const bh = n / peak * (H - 2); m += `<rect class="cat ${on ? '' : 'off'}" x="${i * bw + .5}" y="${H - bh}" width="${Math.max(1, bw - 1.5)}" height="${bh}" rx="1"><title>${String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}: ${n}</title></rect>`; });
    return { markup: m };
  }
  return { markup: '' };
}
const goalZones = band => band ? (min, max) => {
  const lo = Math.min(band.lo, band.hi), hi = Math.max(band.lo, band.hi);
  return band.mode === 'atmost' ? [[min - 1e9, hi]] : band.mode === 'atleast' ? [[lo, max + 1e9]] : band.mode === 'outside' ? [[min - 1e9, lo], [hi, max + 1e9]] : [[lo, hi]];
} : null;
function miniPlot(c, width) {
  const W = Math.max(10, width), H = 34;
  const cls = c.role === 'input' ? 'in' : c.role === 'output' ? 'out' : c.role === 'merit' ? 'merit' : '';
  const zoneOf = c.role === 'input' && c.kind === 'number' ? () => c.ranges : (c.role === 'output' || c.role === 'merit') ? goalZones(c.goal) : null;
  const { markup } = histogramSvg(c, W, H, cls, zoneOf);
  return h('div.plot', { html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${markup}</svg>` });
}

function groupPicks() {
  const names = [...picks];
  const bad = names.filter(n => col(n)?.role !== 'input');
  if (bad.length) return toast(`Only Input columns can be grouped (${bad.join(', ')} isn't).`, 'err');
  const g = { id: 'g' + Date.now(), name: `Group ${state.groups.length + 1}`, color: GROUP_COLORS[state.groups.length % GROUP_COLORS.length], columns: names, counts: Array.from({ length: names.length + 1 }, (_, i) => i), sum: null };
  state.groups.push(g); picks.clear(); touch('groups');
  bus.emit('reggie', 'group');
  groupModal(g);
}

// ============================================================= game modal shell
let closeCurrent = null;
function modal({ role = '', gem = '◆', kicker, title, body, foot, instant = true, reggie: rk }) {
  closeCurrent?.();
  bus.emit('reggie', 'modal', rk || role);
  const root = h('div.gm-root');
  const opener=document.activeElement;const close = () => {
    if (!root.isConnected) return;
    root.remove(); document.removeEventListener('keydown', key, true); closeCurrent = null;
    if (opener?.isConnected) opener.focus({preventScroll:true});
    bus.emit('reggie', 'modal-closed');
  };
  const key = e => {
    if (e.target.closest?.('dialog[open]')) return;
    if(e.key==='Tab'){
      const all=Array.from(box.querySelectorAll('button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]')).filter(e=>e.offsetWidth);
      if(e.shiftKey&&e.target===all[0]){e.preventDefault();all.at(-1)?.focus()}
      else if(!e.shiftKey&&e.target===all.at(-1)){e.preventDefault();all[0]?.focus()}
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && !/TEXTAREA|BUTTON|SELECT/.test(e.target.tagName) && !e.isComposing) { if (e.target.tagName === 'INPUT') e.target.blur(); else { e.preventDefault(); close(); } }
  };
  const box = h('div.gm.' + (role || 'plain'), { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.gm-head', h('span.gm-gem', gem), h('div', h('div.gm-kicker', kicker), h('h2.gm-title', title)),
      h('button.gm-close', { on: { click: close }, 'aria-label': 'Close', title: 'Close · Esc', 'data-sfx': 'none' }, h('span.kbd', 'Esc'))),
    h('div.gm-body', body),
    h('div.gm-foot', h('span.keys', h('span.kbd', '↵'), 'done', h('span.kbd', 'Esc'), 'close', instant ? h('span', 'Changes apply instantly') : null), ...(foot || []), h('button.btn.gold', { on: { click: close }, 'data-sfx': 'none' }, 'Done')));
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  root.append(box);
  $('#modalRoot').after(root);
  document.addEventListener('keydown', key, true);
  closeCurrent = close;
  requestAnimationFrame(() => {
    if (!root.isConnected || box.contains(document.activeElement)) return;
    (box.querySelector('[data-autofocus]') || box.querySelector('.tile[aria-pressed=true], button, input'))?.focus({preventScroll:true});
  });
  return { close, box };
}
const label = (t, em) => h('div.gm-label', t, em ? h('em', em) : null);
function tiles(options, value, onPick, cls = '') {
  const wrap = h('div.tiles', { style: { '--n': options.length }, role: 'radiogroup' });
  const draw = v => wrap.replaceChildren(...options.map((o, i) => h('button.tile' + cls + (o.cls ? '.' + o.cls : ''), { 'aria-pressed': String(o.v === v), role: 'radio', 'aria-checked': String(o.v === v), on: { click: () => { onPick(o.v); draw(o.v); } } }, o.icon || null, o.label, o.sub ? h('small', o.sub) : null, h('kbd', i + 1))));
  draw(value);
  wrap.addEventListener('keydown', e => { const n = Number(e.key); if (n >= 1 && n <= options.length) { e.preventDefault(); wrap.children[n - 1].click(); } });
  return wrap;
}
// pictograms in the spirit of  ←|   |←→|   ←| |→   |→
const BAND_ICON = {
  atmost: '<path d="M2 8h30M2 8l5-4M2 8l5 4M32 3v10"/>',
  between: '<path d="M12 3v10M34 3v10M14 8h18M14 8l4-3M14 8l4 3M32 8l-4-3M32 8l-4 3"/>',
  outside: '<path d="M2 8h11M2 8l4-3M2 8l4 3M15 3v10M31 3v10M33 8h11M44 8l-4-3M44 8l-4 3"/>',
  atleast: '<path d="M14 3v10M14 8h30M44 8l-5-4M44 8l-5 4"/>',
};
const bandIcon = m => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 46 16" aria-hidden="true">${BAND_ICON[m]}</svg>`; return t.content.firstChild; };

/** The single numeric range control, shared by inputs (allowed values) and goals (desired outcome). */
function bandEditor(c, band, onChange, cls) {
  const s = c.stats;
  const min = s.min ?? 0, max = s.max ?? 1;
  const ext = max > min ? [min, max] : [min - 1, max + 1];
  const step = niceStep(ext[1] - ext[0]);
  const wrap = h('div');
  const plotBox = h('div.arena-plot');
  const readouts = h('div.readouts');
  const draw = () => {
    const W = 520, H = 120;
    const { markup } = histogramSvg(c, W, H, 'on', goalZones(band));
    plotBox.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${markup}</svg>`;
    const ends = band.mode === 'atmost' ? ['hi'] : band.mode === 'atleast' ? ['lo'] : ['lo', 'hi'];
    for (const k of ends) plotBox.append(handle(k));
    readouts.replaceChildren(...ends.map(k => h('label.readout', h('span.micro', k === 'lo' ? (band.mode === 'outside' ? 'Below' : 'From') : (band.mode === 'outside' ? 'Above' : 'To')),
      h('input.inp.num', { value: band[k], inputmode: 'decimal', 'aria-label': `${c.name} ${k === 'lo' ? 'lower' : 'upper'} bound`, on: { change: e => { const v = Number(e.target.value); if (!Number.isFinite(v) || e.target.value.trim() === '') { e.target.classList.add('bad'); return; } band[k] = v; changed(); } } }))));
  };
  const changed = () => { if (band.lo > band.hi) {if(band.mode==='atmost')band.lo=band.hi;else if(band.mode==='atleast')band.hi=band.lo;else [band.lo, band.hi] = [band.hi, band.lo];} onChange(); draw(); };
  const pos = v => clamp((v - ext[0]) / (ext[1] - ext[0]), 0, 1) * 100 + '%';
  function tape(r=plotBox.getBoundingClientRect()) {
    const sx=v=>r.left+clamp((v-ext[0])/(ext[1]-ext[0]),0,1)*r.width;
    const [x0, x1] = band.mode === 'atmost' ? [r.left, sx(band.hi)] : band.mode === 'atleast' ? [sx(band.lo), r.right] : [sx(band.lo), sx(band.hi)];
    bus.emit('measure', { x0, x1, y: r.top, text: bandText(band, fmt) });
  }
  function handle(k) {
    const el = h('div.handle', { tabindex: 0, role: 'slider', 'aria-label': `${c.name} ${k === 'lo' ? 'lower' : 'upper'} bound`, 'aria-valuemin': ext[0], 'aria-valuemax': ext[1], 'aria-valuenow': band[k], style: { left: pos(band[k]) } });
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag');
      const r = plotBox.getBoundingClientRect();
      const zones=plotBox.querySelectorAll('.zone'),bars=plotBox.querySelectorAll('.bar');
      const inp=readouts.querySelectorAll('input')[band.mode==='atmost'||k==='lo'?0:1];
      const move = ev => {
      const before=band[k];
      band[k] = roundTo(ext[0] + clamp((ev.clientX - r.left) / r.width, 0, 1) * (ext[1] - ext[0]), step);
      if (band.mode==='atmost')band.lo=Math.min(band.lo,band.hi);
      else if (band.mode==='atleast')band.hi=Math.max(band.lo,band.hi);
      else if(k==='lo')band.lo=Math.min(band.lo,band.hi);else band.hi=Math.max(band.lo,band.hi);
      if(before===band[k])return;
      el.setAttribute('aria-valuenow',band[k]);
      // Keep the bin geometry and the captured handle throughout a drag.
      const hist=s.hist;
      if(hist&&hist.max>hist.min){
        const intervals=goalZones(band)(hist.min,hist.max),span=hist.max-hist.min;
        const x=v=>520*clamp((v-hist.min)/span,0,1);
        zones.forEach((rect,i)=>{
          const [a,b]=intervals[i];
          rect.setAttribute('x',x(a));rect.setAttribute('width',Math.max(1,x(b)-x(a)))
        });
        bars.forEach((bar,i)=>{
          const mid=hist.min+(i+.5)/bars.length*span;
          const active=intervals.some(([a,b])=>mid>=a&&mid<=b);
          if(bar.classList.contains('on')!==active)bar.setAttribute('class','bar '+(active?'on':'off'))
        })
      }
      onChange();el.style.left=pos(band[k]);if(inp)inp.value=band[k];tape(r)
      };
      el.addEventListener('pointermove',move);
      tape(r);
      el.addEventListener('lostpointercapture',()=>{el.removeEventListener('pointermove',move);bus.emit('measure',{done:true});changed();},{once:true});
    });
    el.addEventListener('keydown', e => {
      const d = /ArrowRight|ArrowUp/.test(e.key) ? 1 : /ArrowLeft|ArrowDown/.test(e.key) ? -1 : 0;
      if (!d) return; e.preventDefault(); band[k] = roundTo(band[k] + d * step * (e.shiftKey ? 10 : 1), step); changed(); tape(); bus.emit('measure', { done: true });
      requestAnimationFrame(() => plotBox.querySelectorAll('.handle')[k === 'hi' && band.mode !== 'atmost' ? 1 : 0]?.focus());
    });
    return el;
  }
  wrap.append(tiles(BAND_MODES.map(m => ({ v: m.v, label: m.label, icon: bandIcon(m.v) })), band.mode, v => { band.mode = v; changed(); }, cls ? '.' + cls : ''),
    plotBox, h('div.extent', h('span', fmt(ext[0])), h('span', 'observed data'), h('span', fmt(ext[1]))), readouts);
  draw();
  return wrap;
}

function statsStrip(c) {
  const s = c.stats;
  const cells = c.kind === 'number' ? [['min', s.min], ['median', s.median], ['max', s.max], ['values', s.count], ['blank', s.blanks]] : [['values', s.count], ['distinct', s.cats.length], ['top', s.cats[0]?.[0] ?? '—'], ['blank', s.blanks], ['type', 'category']];
  return h('div.stats-strip', cells.map(([k, v]) => h('div', h('div.k', k), h('div.v' + (k === 'blank' && v ? '.blank-v' : ''), isBlank(v) ? '—' : typeof v === 'number' ? fmt(v) : v))));
}

// ============================================================= column modal
function columnModal(c) {
  const body = h('div', { style: { display: 'contents' } });
  const m = modal({ role: c.role, gem: ROLE_LABEL[c.role], kicker: `Column ${colName(state.table.origin[1] + c.idx)} · ${c.kind}`, title: c.name, body, reggie: c.role === 'output' ? 'output' : c.role === 'input' ? 'input' : '' });
  const draw = () => {
    m.box.className = 'gm ' + c.role;
    m.box.querySelector('.gm-gem').textContent = ROLE_LABEL[c.role];
    const parts = [
      h('div', label('Role'), tiles([
        { v: 'input', label: 'Input', sub: 'you control it', cls: 'role-tile.input' },
        { v: 'output', label: 'Outcome', sub: 'model predicts it', cls: 'role-tile.output' },
        { v: 'id', label: 'Label', sub: 'identifies rows', cls: 'role-tile.id' },
        { v: 'ignore', label: 'Ignore', sub: 'not used', cls: 'role-tile.ignore' },
      ], c.role, v => { c.role = v; if (v !== 'input') for (const g of state.groups) g.columns = g.columns.filter(n => n !== c.name); touch('role'); bus.emit('reggie', 'role_' + v); draw(); })),
      statsStrip(c),
    ];
    if (c.role === 'input') {
      parts.push(h('div', label('Blank cells', 'blank is an empty cell, never zero'), tiles([
        { v: 'required', label: 'Always a value' }, { v: 'optional', label: 'Value or blank' }, { v: 'empty', label: 'Always blank' },
      ], c.presence, v => { c.presence = v; touch(); })));
      if (c.kind === 'number' && c.band) parts.push(h('div', label('Allowed values', 'candidates stay inside this'), bandEditor(c, c.band, () => touch('range'))));
      if (c.kind === 'category') parts.push(h('div', label(c.lookup && state.lookups[c.name] ? 'Allowed keys' : 'Allowed categories', c.lookup ? `from ${c.lookup.sheet}` : ''), h('div.chips', (c.lookup && state.lookups[c.name] ? lookupKeys(c).map(k => [k, c.stats.cats.find(x => x[0] === k)?.[1] || 0]) : c.stats.cats).map(([v, n]) => {
        const b = h('button.chip', { 'aria-pressed': String(c.classes.includes(v)), on: { click: () => { c.classes = c.classes.includes(v) ? c.classes.filter(x => x !== v) : [...c.classes, v]; b.setAttribute('aria-pressed', String(c.classes.includes(v))); touch(); } } }, v, h('span.ct', n));
        return b;
      }))));
    }
    if (c.kind === 'category' && (c.role === 'input' || c.role === 'id')) parts.push(linkSection(c, draw));
    if (c.role === 'output') parts.push(goalSection(c));
    if (c.role === 'id' || c.role === 'ignore') parts.push(h('p.hint', c.role === 'id' ? 'Labels identify rows and are never used as model features.' : 'Ignored columns are left out of models and candidates.'));
    parts.push(h('div', label('Note', 'attached to the header in GridCraft'), h('textarea.inp', { rows: 2, placeholder: 'What does this column mean?', on: { change: e => setNote(c, e.target.value.trim()) } }, c.description || '')));
    if (c.role !== 'merit' && c.detected === 'number') {
      parts.splice(2,0,h('label.toggle', h('input',{type:'checkbox',checked:!!c.kindLocked,on:{change:e=>{
        c.kindLocked=e.target.checked; c.kind=c.kindLocked?'category':'number'; c.goal=null;c.desiredClass=null;
        c.classes=null;c.lookup=null;reread(); draw();
      }}}),'Treat numbers as categories'));
    }
    body.replaceChildren(...parts);
  };
  draw();
}
const p90 = c => { const v = [...c.stats.values].sort((a, b) => a - b); return v.length ? v[Math.floor(.9 * (v.length - 1))] : 0; };
function goalSection(c) {
  const box = h('div');
  const draw = () => {
    const kids = [label('Goal', c.kind === 'number' ? 'what a winning outcome looks like' : 'class you want')];
    if (c.kind === 'number') {
      kids.push(h('label.toggle', h('input', { type: 'checkbox', checked: !!c.goal, on: { change: e => { c.goal = e.target.checked ? { mode: 'atleast', lo: p90(c), hi: c.stats.max ?? 1 } : null; touch('goal'); if (c.goal) bus.emit('reggie', 'goal'); draw(); } } }), c.goal ? `Goal: ${bandText(c.goal, fmt)}` : 'No goal — this outcome is only reported'));
      if (c.goal) kids.push(bandEditor(c, c.goal, () => { touch('goal'); box.querySelector('.toggle').lastChild.textContent = `Goal: ${bandText(c.goal, fmt)}`; }));
    } else {
      kids.push(h('div.chips', [null, ...c.stats.cats.map(x => x[0])].map(v => h('button.chip.gold', { 'aria-pressed': String((c.desiredClass ?? null) === v), on: { click: () => { c.desiredClass = v; touch('goal'); draw(); } } }, v ?? 'No goal'))));
    }
    box.replaceChildren(...kids);
  };
  draw();
  return box;
}

// ============================================================= figure of merit modal
function meritModal(existing) {
  if (!existing && state.cols.length >= 64) return toast('The modeling table already uses all 64 columns.', 'err');
  const numeric = state.cols.filter(c => c.kind === 'number' && c.role !== 'merit' && (c.role === 'input' || c.role === 'output'));
  const draft = { name: existing?.name || uniqueName('net_value'), formula: existing?.formula || '' };
  const nameIn = h('input.inp', { value: draft.name, 'aria-label': 'Figure of merit name', disabled: !!existing, 'data-autofocus': existing ? null : true });
  const fIn = h('textarea.formula-box', { spellcheck: false, 'aria-label': 'Formula', placeholder: 'e.g.  [new_customers] * 0.12 - [delivery_cost_k]' }, draft.formula);
  const status = h('div');
  const preview = h('div.preview-row');
  const tokens = h('div.tokens', numeric.map(c => h('button.tok.' + (c.role === 'input' ? 'in' : 'out'), { on: { click: () => insert(`[${c.name}]`) } }, c.name)),
    ['+', '−', '×', '÷', '(', ')'].map(op => h('button.tok', { on: { click: () => insert(` ${({ '−': '-', '×': '*', '÷': '/' })[op] || op} `) } }, op)),
    ['min(a, b)', 'max(a, b)', 'abs(x)', 'coalesce(x, 0)'].map(fn => h('button.tok', { title: fn === 'coalesce(x, 0)' ? 'The only way to turn a blank into a number' : '', on: { click: () => insert(fn.replace(/\(.*\)/, '(')) } }, fn)));
  function insert(t) { const a = fIn.selectionStart, b = fIn.selectionEnd; fIn.setRangeText(t, a, b, 'end'); fIn.focus(); check(); }
  let ok = false;
  function check() {
    const probe = { name: nameIn.value.trim(), formula: fIn.value, role: 'merit' };
    try {
      const f = compileMerit(probe);
      const vals = meritHistory(probe);
      const blanks = vals.filter(v => v === null).length;
      ok = !!probe.name && f.dependencies.length > 0 && !f.offModel.length;
      status.replaceChildren(h('div.' + (ok ? 'ok-text' : 'err-text'), ok ? `✓ Valid · ${vals.length - blanks} values · ${blanks} blank (blank in → blank out)` : 'Reference at least one [column].'),
        ...(f.offModel.length ? [h('div.err-text', `Uses ${f.offModel.join(', ')}, which is neither an input nor an outcome — candidates will score blank.`)] : []));
      preview.replaceChildren(...vals.slice(0, 6).map(v => h('div' + (v === null ? '.blank-v' : ''), v === null ? '∅' : fmt(v))));
    } catch (e) { ok = false; status.replaceChildren(h('div.err-text', e.message)); preview.replaceChildren(); }
    save.disabled = !ok;
  }
  const save = h('button.btn.gold', { on: { click: () => {
    if (!ok) return;
    const name = nameIn.value.trim();
    if (existing) { existing.formula = fIn.value; meritDefs[name] = { ...meritDefs[name], formula: fIn.value }; writeMerits(); touch('merit'); toast(`${name} recalculated`, 'ok'); return; }
    if (state.cols.some(c => c.name === name)) return toast('A column already has that name.', 'err');
    meritDefs[name] = { role: 'merit', kind: 'number', kindLocked: true, presence: 'optional', formula: fIn.value, goal: null };
    const t = state.table, at = t.origin[1] + t.headers.length;
    const vals = meritHistory({ name, formula: fIn.value });
    grid.write(state.dataSheet, t.origin[0], at, [[name], ...vals.map(v => [v])]);
    m.close(); toast(`Added ${name} as column ${colName(at)}`, 'ok'); bus.emit('reggie', 'merit');
  } } }, existing ? 'Recalculate' : 'Add column');
  fIn.addEventListener('input', check); nameIn.addEventListener('input', check);
  const goalBox = existing ? goalSection(existing) : null;
  const m = modal({ role: 'merit', reggie: 'merit', gem: 'ƒ', kicker: existing ? `Figure of merit · column ${colName(state.table.origin[1] + existing.idx)}` : 'New figure of merit', title: existing ? existing.name : 'Forge a figure of merit',
    body: [existing ? null : h('div', label('Name'), nameIn), h('div', label('Formula', 'any blank input → blank result'), fIn, h('div', { style: { marginTop: '8px' } }, tokens)), status, h('div', label('First rows'), preview), goalBox,
      h('p.hint', 'The grid stores the calculated values. Blank inputs produce blank results. Use coalesce(x, 0) to treat a blank as zero.')],
    foot: [save], instant: !!existing });
  if(existing)m.box.querySelector('.gm-foot').prepend(h('button.btn.danger.sm',{title:'Keep calculated cells as values and stop scoring the formula',on:{click:()=>{
    delete meritDefs[existing.name];existing.role='ignore';existing.formula='';existing.kindLocked=false;existing.goal=null;
    touch('merit');m.close();toast('Formula detached. Its values remain in the workbook.','ok')
  }}},'Keep values only'));
  const done=m.box.querySelector('.gm-foot button:last-child');
  done.classList.remove('gold');done.textContent=existing?'Close':'Cancel';
  m.box.querySelector('.keys').replaceChildren();
  m.box.querySelector('.gm-foot').insertBefore(done,save);
  check();
}
const uniqueName = base => { let n = base, i = 2; while (state.cols.some(c => c.name === n)) n = `${base}_${i++}`; return n; };

// ============================================================= group modal (managed on the sheet)
function sumExtent(g) {
  let lo = 0, hi = 0;
  for (const n of g.columns) {
    const c = col(n); if (!c || c.kind !== 'number') return null;
    const rs = c.ranges || [[0, 0]];
    const a = Math.min(...rs.map(r => r[0])), b = Math.max(...rs.map(r => r[1]));
    lo += c.presence === 'required' ? Math.min(a, 0) + Math.max(a, 0) : Math.min(a, 0);
    hi += c.presence === 'empty' ? 0 : Math.max(b, 0);
  }
  return [lo, hi];
}
function groupModal(g) {
  const body = h('div', { style: { display: 'contents' } });
  const m = modal({ gem: '⛓', kicker: 'Column group · on the sheet', title: g.name, body, reggie: 'group' });
  m.box.classList.add('group');
  let feasTimer;
  const draw = () => {
    m.box.style.setProperty('--acc', g.color);
    m.box.querySelector('.gm-title').textContent = g.name;
    const n = g.columns.length, ext = sumExtent(g);
    if (!g.sumMode) g.sumMode = g.sum ? 'between' : 'none';
    if(g.sum&&g.sumLo===undefined){[g.sumLo,g.sumHi]=g.sum}
    if(!ext&&g.sum){g.sum=null;g.sumMode='none';touch('groups')}
    const verdict = h('div.verdict', h('span.dot'), h('span', 'Checking with the sampler…'));
    const pips = h('div.pips', Array.from({ length: n + 1 }, (_, k) => h('button.pip', { 'aria-pressed': String(g.counts.includes(k)), title: `${k} of ${n} non-blank`, on: { click: () => { g.counts = g.counts.includes(k) ? g.counts.filter(x => x !== k) : [...g.counts, k].sort((a, b) => a - b); touch(); draw(); } } },
      h('span.dots', Array.from({ length: n }, (_, i) => h('i' + (i < k ? '.on' : '')))), h('b', k))));
    const members = h('div.member-grid', inputs().map(c => {
      const on = g.columns.includes(c.name);
      return h('button.member' + (on ? '.on' : ''), { 'aria-pressed': String(on), on: { click: () => {
        g.columns = on ? g.columns.filter(x => x !== c.name) : [...g.columns, c.name];
        g.counts = g.counts.filter(k => k <= g.columns.length);
        if (!on) g.counts = [...new Set([...g.counts, ...Array.from({ length: g.columns.length + 1 }, (_, i) => i).filter(k => !g.counts.length)])].sort((a, b) => a - b);
        touch('groups'); draw();
      } } }, h('span.mname', c.name), miniPlot(c, 110), h('span.mcheck', on ? '✓' : '+'));
    }));
    const sumModes = [{ v: 'none', label: 'No limit' }, { v: 'atmost', label: 'At most', icon: bandIcon('atmost') }, { v: 'between', label: 'Between', icon: bandIcon('between') }, { v: 'atleast', label: 'At least', icon: bandIcon('atleast') }];
    const setSum = () => {
      if (!ext || g.sumMode === 'none') { g.sum = null; return; }
      const lo = g.sumLo ?? ext[0], hi = g.sumHi ?? ext[1];
      g.sum = g.sumMode === 'atmost' ? [ext[0], hi] : g.sumMode === 'atleast' ? [lo, ext[1]] : [Math.min(lo, hi), Math.max(lo, hi)];
    };
    const sumBox = ext ? h('div', label('Total of present values', `possible ${fmt(ext[0])} – ${fmt(ext[1])}`),
      tiles(sumModes, g.sumMode, v => { g.sumMode = v; if (v !== 'none' && g.sumLo === undefined) { g.sumLo = g.sum?.[0] ?? ext[0]; g.sumHi = g.sum?.[1] ?? ext[1]; } setSum(); touch(); draw(); }),
      g.sumMode !== 'none' ? h('div.readouts', [g.sumMode !== 'atmost' ? ['sumLo', 'At least'] : null, g.sumMode !== 'atleast' ? ['sumHi', 'At most'] : null].filter(Boolean).map(([k, t]) => h('label.readout', h('span.micro', t),
        h('input.inp.num', { 'aria-label':t+' group total', value: g[k] ?? (k === 'sumLo' ? ext[0] : ext[1]), on: { change: e => { const v = Number(e.target.value); if (!Number.isFinite(v)) return e.target.classList.add('bad'); g[k] = v; setSum(); touch(); draw(); } } })))) : null)
      : h('p.hint', 'Totals need every member to be numeric.');
    body.replaceChildren(
      h('div.group-hero', h('input.gm-name', { value: g.name, 'aria-label': 'Group name', on: { change: e => { g.name = e.target.value.trim() || g.name; touch(); draw(); } } }),
        h('div.swatches', GROUP_COLORS.map(cc => h('button.swatch', { style: { background: cc }, 'aria-pressed': String(cc === g.color), 'aria-label': 'Group colour', on: { click: () => { g.color = cc; touch(); draw(); } } }))),
        h('div.rule-big', describeGroup(g))),
      h('div', label('Members', 'click to add or remove · inputs only'), members),
      n ? h('div', label('How many may be non-blank', 'light every allowed count'), pips) : null,
      n ? sumBox : null,
      verdict,
      h('div.row', h('button.btn.danger.sm', { on: { click: () => { state.groups = state.groups.filter(x => x !== g); touch('groups'); m.close(); } } }, icon('trash'), 'Disband group')));
    clearTimeout(feasTimer);
    feasTimer = setTimeout(() => feasibility().then(r => {
      verdict.className = 'verdict ' + (r.ok ? 'ok' : 'bad');
      if (!r.ok) bus.emit('reggie', 'infeasible');
      const ins = inputs();
      verdict.replaceChildren(h('span.dot'), r.ok ? h('div', h('b', 'Feasible. '), 'Example: ', g.columns.map(name => { const i = ins.findIndex(c => c.name === name); const v = r.example[i]; return `${name} ${v === '' ? '∅' : col(name)?.kind==='number' ? fmt(Number(v)) : v}`; }).join(' · ')) : h('div', h('b', 'Impossible: '), r.error));
    }), 150);
  };
  draw();
}

// ============================================================= oracle, arena, assistant
// The check is a separate local fit on unseen rows. A changed table or
// feature set invalidates the result, while editing an order keeps it.
const checks=new WeakMap(),pendingChecks=new WeakMap();
function testOutcome(out,sig){
  const active=pendingChecks.get(out);
  if(active?.sig===sig)return active.task;
  const task=checkModel(out).then(result=>{
    if(![result.metric,result.base].every(Number.isFinite))throw Error('No finite test result for this outcome.');
    return result
  }).catch(err=>({sig,error:err.message||String(err)})).then(result=>{
    if(pendingChecks.get(out)?.task===task){
      pendingChecks.delete(out);
      if(outputs().includes(out)&&signature(out)===sig)checks.set(out,result)
    }
  });
  pendingChecks.set(out,{sig,task});
  return task
}
function checkLine(out,r,status){
  const name=out.name==='csat'?'CSAT':out.name==='delivery_cost_k'?'Delivery cost ($ thousands)':out.name.replaceAll('_',' ');
  const title=h('div.outcomeName',h('strong',{title:out.name},name),h('small',status));
  if(!r||r.error)return h('div.holdPending',title,r?.error?h('div.err-text',r.error):null);
  const percent=v=>(v*100).toFixed(1)+'%';
  const v=r.classified?percent:fmt;
  const gain=r.classified?(r.metric-r.base)*100:r.base?(1-r.metric/r.base)*100:null;
  const margin=gain===null?'Zero baseline error':Math.abs(gain)<.05?'Even with baseline':
    Math.abs(gain).toFixed(1)+(r.classified?' pt '+(gain>0?'higher':'lower')+' accuracy':'% '+(gain>0?'less':'more')+' error');
  const metric=(label,value)=>h('div',h('span',label),h('b',value));
  return h('div.holdout',
    h('div.outcomeName',h('strong',{title:out.name},name),h('small',r.train+' fitted · '+r.held+' held out')),
    h('div.testMetrics',
      metric(r.classified?'Accuracy':'Mean absolute error',v(r.metric)),
      metric(r.classified?'Majority accuracy':'Median baseline error',v(r.base)),
      r.classified?null:metric('90% range coverage',percent(r.coverage))),
    h('div.testGain.'+(r.metric===r.base?'even':(r.metric>r.base)===r.classified?'better':'worse'),margin))
}
function oracleModal({test=false,back,knight}={}) {
  const body=h('div',{style:{display:'contents'}});
  const closeToPlan=back?h('button.btn.backToPlan',{on:{click:back}},'Knight '+knight):null;
  const m=modal({role:'modelResults',gem:'◎',kicker:'The oracle · BrowserTabICL',title:'Model performance',body,
    reggie:'oracle',instant:false,foot:[closeToPlan]});
  const draw=()=>{
    if(!m.box.isConnected)return;
    const outs=outputs();
    const lines=outs.map(o=>{
      const saved=checks.get(o),sig=signature(o);
      const result=saved?.sig===sig?saved:null;
      const st=oracle.status[o.name],fresh=oracle.models[o.name]?.sig===sig;
      const status=pendingChecks.get(o)?.sig===sig?'Testing…':fresh?oracle.models[o.name].rows+' rows · '+oracle.models[o.name].features+' features':st?.phase==='ready'?'Awaiting fit':st?.phase||'Untrained';
      return checkLine(o,result??(st?.error?{error:st.error}:null),status)
    });
    const progress=Object.entries(oracle.weightProgress).filter(([,f])=>f<1);
    body.replaceChildren(
      h('p.hint.testIntro',outs.length?'How well do the models predict rows they haven’t seen? The battle keeps its full training set.':'Choose an outcome in Column roles to train a model.'),
      progress.map(([k,f])=>h('div',label(k+' weights',Math.round(f*100)+'%'),h('div.meter',h('i',{style:{width:f*100+'%'}})))),
      lines,
      outs.length?h('p.hint.testMethod','Each test holds out up to 20% of labeled rows (max 200) on a fixed random split. Baselines use the training median or most common class. Lower error and higher accuracy are better. Coverage measures how often actual values fall inside the predicted range. Related rows can make results optimistic.'):null)
  };
  const train=h('button.btn.runCheck',{disabled:!outputs().length,on:{click:()=>run(false)}},icon('spark'),'Test models');
  async function run(onlyMissing){
    if(train.disabled)return;
    train.disabled=true;
    try{
      const outs=outputs();
      for(const [i,o] of outs.entries()){
        if(!m.box.isConnected||!outputs().includes(o))break;
        const sig=signature(o),cached=checks.get(o);
        if(onlyMissing&&cached?.sig===sig&&!cached.error)continue;
        train.textContent='Testing '+(i+1)+' / '+outs.length;
        const task=testOutcome(o,sig);
        draw();await task;draw()
      }
    }finally{train.disabled=!outputs().length;train.textContent='Test models'}
  }
  m.box.querySelector('.gm-foot .btn.gold').before(train);
  const off=[bus.on('oracle:status',draw),bus.on('oracle:progress',draw)];
  const obs=new MutationObserver(()=>{if(!m.box.isConnected){off.forEach(f=>f());obs.disconnect()}});
  obs.observe(document.body,{childList:true});
  draw();
  if(test)run(true)
}
function setNote(c, text) {
  c.description = text;
  const a1 = `${colName(state.table.origin[1] + c.idx)}${state.table.origin[0] + 1}`;
  if (text) grid.note(state.dataSheet, a1, text);
  touch('note');
}


export function addGroup(){
 const names=inputs().slice(0,2).map(c=>c.name);
 if(!names.length)return toast('Choose an input column first.','err');
 const g={id:crypto.randomUUID(),name:'Group '+(state.groups.length+1),color:GROUP_COLORS[state.groups.length%GROUP_COLORS.length],columns:names,counts:names.map((_,i)=>i+1).concat(0),sum:null};
 state.groups.push(g); touch('groups');groupModal(g);
}
export {boot,openBytes,questPreset,groupModal,meritModal,columnModal,modal,toast,bandEditor,goalSection,oracleModal,statsStrip,miniPlot}
