// Domain model: the main table read from GridCraft, per-column roles/constraints, groups,
// figures of merit, objective and candidate scoring. Pure JS + calls into Rust/WASM helpers.
import initKing, { sample as wasmSample, evolve as wasmEvolve, evaluate_formula, interval_probability } from '../vendor/kinggrid/king_grid.js';
import { compileFormula, useRustFormulaEvaluator } from '../vendor/formula.js';
import { histogram, aggregateProbabilities, useRustProbabilityEvaluator } from '../vendor/distributions.js';
import { compileLookup } from '../vendor/lookups.js';
import { bus, isBlank } from './util.js';

export const ROLES = ['input', 'output', 'merit', 'id', 'ignore'];
export const ROLE_LABEL = { input: 'IN', output: 'OUT', merit: 'ƒ', id: 'ID', ignore: '—' };
export const GROUP_COLORS = ['#f2c14e', '#4ade80', '#f472b6', '#60a5fa', '#fb923c', '#a78bfa', '#2dd4bf', '#f87171'];
export const BAND_MODES = [
  { v: 'atmost', label: 'At most' }, { v: 'between', label: 'Between' },
  { v: 'outside', label: 'Outside' }, { v: 'atleast', label: 'At least' },
];
/** Input band → allowed range union. Open sides stop at the observed data extent (no extrapolation). */
export function bandRanges(b, min, max) {
  const lo = Math.min(b.lo, b.hi), hi = Math.max(b.lo, b.hi);
  const r = b.mode === 'atmost' ? [[min, hi]] : b.mode === 'atleast' ? [[lo, max]]
    : b.mode === 'outside' ? [[min, lo], [hi, max]].filter(([a, z]) => z >= a && !(a === lo && z === hi)) : [[lo, hi]];
  return r.filter(([a, z]) => z >= a);
}
/** Probability-like hit for a goal band given a between-probability function P(lo, hi). */
export function bandHit(b, P) {
  const lo = Math.min(b.lo, b.hi), hi = Math.max(b.lo, b.hi), BIG = 1e12;
  return b.mode === 'atmost' ? P(-BIG, hi) : b.mode === 'atleast' ? P(lo, BIG) : b.mode === 'outside' ? 1 - P(lo, hi) : P(lo, hi);
}
export function bandText(b, f = String) {
  const lo = Math.min(b.lo, b.hi), hi = Math.max(b.lo, b.hi);
  return b.mode === 'atmost' ? `≤ ${f(hi)}` : b.mode === 'atleast' ? `≥ ${f(lo)}` : b.mode === 'outside' ? `< ${f(lo)} or > ${f(hi)}` : `${f(lo)} – ${f(hi)}`;
}
export const LIMITS = { rows: 5000, cols: 64, groups: 12, rangesPerCol: 16, minTrainRows: 10, maxPopulation: 256 };

export const state = {
  fileName: '',
  dataSheet: 0,
  sheets: [],
  table: null,           // { headers, rows, origin:[r,c], sheet }
  cols: [],              // column configs, index-aligned with table.headers
  groups: [],            // { id, name, color, columns:[names], counts:[n], sum:[lo,hi]|null }
  objective: { minHit: 0, aggregate: 'product' }, // one ranking rule: probability that every goal band is hit
  lookups: Object.create(null),           // colName -> compiled lookup (runtime)
  selectedCol: null,     // header index
  rev: 0,
};

let kingReady = null;
export function ready() {
  if (!kingReady) kingReady = initKing().then(() => {
    useRustFormulaEvaluator((tree, values) => JSON.parse(evaluate_formula(JSON.stringify(tree), JSON.stringify(values))));
    useRustProbabilityEvaluator((a, b, c, d, e) => interval_probability(a, b, c, d, e));
  });
  return kingReady;
}

// ---------------------------------------------------------------- table sync
const norm = v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v);

/** Build/refresh the table and column configs from GridCraft sheet values. */
export function ingest(values, origin, sheet, preset) {
  const totalWidth=values.reduce((best,r)=>Math.max(best,r.length),0);
  const width=Math.min(LIMITS.cols,totalWidth);
  const headerRow = values[0] || [];
  const seen = new Map();
  // keep positional alignment: blank header columns are kept but marked
  const H = [];
  for (let c = 0; c < width; c++) {
    let n = isBlank(headerRow[c]) ? '' : String(headerRow[c]).trim();
    if (n) { const k = seen.get(n) || 0; seen.set(n, k + 1); if (k) n = `${n} (${k + 1})`; }
    H.push(n);
  }
  const rows = values.slice(1, LIMITS.rows + 1).map(r => H.map((_, c) => norm(r[c])));
  // trim trailing fully-empty rows
  while (rows.length && rows[rows.length - 1].every(isBlank)) rows.pop();
  const truncated = values.length - 1 > LIMITS.rows;
  const old = new Map(state.cols.map(c => [c.name, c]));
  const prevByIdx = state.cols;
  state.table = { headers: H, rows, origin, sheet, truncated, widthLimited:totalWidth>LIMITS.cols };
  state.cols = H.map((name, i) => {
    const kinds = detect(rows, i);
    let c = old.get(name);
    if (!c && prevByIdx[i] && !H.includes(prevByIdx[i].name) && prevByIdx[i].kind === kinds.kind) {
      c = prevByIdx[i]; // renamed in the grid: keep its configuration
      renameRefs(c.name, name);
      c.name = name;
    }
    if (!c) c = freshCol(name, kinds, rows, i, preset?.cols?.[name]);
    c.idx = i;
    const priorCategories=c.stats?.cats;
    c.detected = kinds.kind;
    if (c.role !== 'merit' && !c.kindLocked) c.kind = kinds.kind;
    c.stats = stats(rows, i, c.kind);
    if (c.kind === 'number' && c.role !== 'merit') {
      if (!c.band && c.stats.min !== null) c.band = { mode: 'between', lo: c.stats.min, hi: c.stats.max };
      c.ranges = c.band ? bandRanges(c.band, c.stats.min ?? 0, c.stats.max ?? 1) : [[0, 1]];
    }
    if (c.kind === 'category') {
      const keys=c.stats.cats.map(([v])=>v);
      if(!c.classes)c.classes=keys;
      else if(!c.lookup && old.has(c.name)){
        const all=c.classes.length===priorCategories?.length && priorCategories.every(([v])=>c.classes.includes(v));
        c.classes=all?keys:c.classes.filter(v=>keys.includes(v))
      }
      if(c.desiredClass&&!keys.includes(c.desiredClass)) c.desiredClass=null;
    }
    if (!name) c.role = 'ignore';
    return c;
  });
  // groups lose members that vanished or stopped being inputs
  for (const g of state.groups) g.columns = g.columns.filter(n => state.cols.some(c => c.name === n && c.role === 'input'));
  rebuildLookups();
  state.rev++;
  bus.emit('model:changed', { kind: 'data' });
}

function renameRefs(from, to) {
  for (const g of state.groups) g.columns = g.columns.map(n => (n === from ? to : n));
  for (const c of state.cols) if (c.formula?.includes(`[${from}]`)) c.formula = c.formula.split(`[${from}]`).join(`[${to}]`);
}

function detect(rows, i) {
  let num = 0, other = 0;
  for (const r of rows) { const v = r[i]; if (isBlank(v)) continue; if (typeof v === 'number') num++; else other++; }
  return { kind: num > 0 && other === 0 ? 'number' : other > 0 ? 'category' : 'number' };
}

function freshCol(name, kinds, rows, i, preset) {
  const s = stats(rows, i, kinds.kind);
  const looksId = /(^id$|_id$|^id_|\bid\b|code$|key$)/i.test(name) && kinds.kind === 'category' && s.cats.length > Math.min(30, s.count * 0.5);
  const c = {
    name, idx: i, kind: kinds.kind, detected: kinds.kind,
    role: looksId ? 'id' : 'input',
    presence: s.blanks > 0 ? 'optional' : 'required',
    ranges: null, band: null, goal: null, classes: null, desiredClass: null,
    description: '', formula: '', lookup: null, kindLocked: false, stats: s,
  };
  if (preset && typeof preset==='object') Object.assign(c, structuredClone(preset));
  return c;
}

export function stats(rows, i, kind) {
  let count = 0, blanks = 0, zeros = 0, sum = 0, min = Infinity, max = -Infinity;
  const vals = [], cats = new Map();
  for (const r of rows) {
    const v = r[i];
    if (isBlank(v)) { blanks++; continue; }
    count++;
    if (kind === 'number' && typeof v === 'number') { vals.push(v); sum += v; if (v < min) min = v; if (v > max) max = v; if (v === 0) zeros++; }
    else { const k = String(v); cats.set(k, (cats.get(k) || 0) + 1); }
  }
  const hist = kind === 'number' ? histogram(vals, 16) : null;
  const sorted = kind === 'number' ? [...vals].sort((a, b) => a - b) : [];
  const q = p => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] : null);
  return {
    count, blanks, zeros, min: vals.length ? min : null, max: vals.length ? max : null, mean: vals.length ? sum / vals.length : null,
    median: q(.5), hist, values: vals,
    cats: [...cats.entries()].sort((a, b) => b[1] - a[1]),
  };
}

export const col = name => state.cols.find(c => c.name === name);
export const inputs = () => state.cols.filter(c => c.role === 'input');
export const outputs = () => state.cols.filter(c => c.role === 'output');
export const merits = () => state.cols.filter(c => c.role === 'merit');
/** Re-derive input ranges from bands after an edit. */
export function syncBands() { for (const c of state.cols) if (c.kind === 'number' && c.role !== 'merit' && c.band) c.ranges = bandRanges(c.band, c.stats.min ?? 0, c.stats.max ?? 1); }
export function touch(kind = 'config', detail) {
  syncBands(); state.rev++; bus.emit('model:changed', { kind, detail }); }

// ---------------------------------------------------------------- lookups
export function rebuildLookups() {
  state.lookups = Object.create(null);
  for (const c of state.cols) {
    c.lookupError = null;
    if (!c.lookup) continue;
    try {
      const table = c.lookup.table;
      if (!table) throw Error('Lookup sheet not loaded.');
      state.lookups[c.name] = compileLookup({ table, key: c.lookup.key, fields: c.lookup.fields, alias: c.lookup.alias, existingNames: state.cols.map(x => x.name) });
      // validate main IDs now so the user sees problems immediately
      for (const r of state.table.rows) state.lookups[c.name].resolve(isBlank(r[c.idx]) ? '' : String(r[c.idx]));
    } catch (e) { c.lookupError = e.message; delete state.lookups[c.name]; }
  }
}

// ---------------------------------------------------------------- formulas (figures of merit)
const numericNames = () => state.cols.filter(c => c.kind === 'number' && c.role !== 'merit' && c.name).map(c => c.name);
export function compileMerit(c) {
  const f = compileFormula(c.formula || '', numericNames());
  const usable = new Set([...inputs(), ...outputs()].filter(x => x.kind === 'number').map(x => x.name));
  const offModel = f.dependencies.filter(d => !usable.has(d));
  return { ...f, offModel };
}
/** Historical values of a merit column for each table row (null = undefined/blank). */
export function meritHistory(c) {
  const f = compileMerit(c);
  return state.table.rows.map(r => {
    const vals = {};
    for (const d of f.dependencies) { const k = col(d); vals[d] = r[k.idx] ?? ''; }
    // Blank in → blank out: the safe evaluator propagates missing values (X * blank = blank, never 0).
    try { const v = f.evaluate(vals); return v === null || v === undefined ? null : v; } catch { return null; }
  });
}

// ---------------------------------------------------------------- constraints request
export function buildRequest() {
  const ins = inputs();
  if (!ins.length) throw Error('Mark at least one column as an Input.');
  const index = new Map(ins.map((c, i) => [c.name, i]));
  const domains = ins.map(c => {
    if (c.kind === 'number') {
      const ranges = (c.ranges || []).map(([a, b]) => [Math.min(a, b), Math.max(a, b)]);
      return { ranges, classes: null, presence: c.presence };
    }
    return { ranges:null, classes:(c.classes || []).map(String).filter(v=>v!==''), presence:c.presence };
  });
  const collections = state.groups.filter(g => g.columns.length).map(g => {
    const cols = g.columns.map(n => index.get(n)).filter(i => i !== undefined);
    return { name: g.name, columns: cols, counts: [...new Set(g.counts)].filter(n => n <= cols.length).sort((a, b) => a - b), sum: g.sum ? [Math.min(...g.sum), Math.max(...g.sum)] : null };
  }).filter(g => g.columns.length);
  for (const g of collections) {
    if (!g.counts.length) throw Error(`${g.name}: choose at least one allowed count.`);
    if (g.sum && g.columns.some(i => ins[i].kind !== 'number')) throw Error(`${g.name}: sum ranges need all-numeric members.`);
  }
  return { request: { domains, collections }, inputs: ins };
}

export async function sample(count, seed) { await ready(); const { request } = buildRequest(); return JSON.parse(wasmSample(JSON.stringify(request), count, seed >>> 0)); }
export async function evolve(parents, count, seed) { await ready(); const { request } = buildRequest(); return JSON.parse(wasmEvolve(JSON.stringify(request), JSON.stringify(parents), count, seed >>> 0)); }

/** Quick feasibility probe used by the Rules panel. */
export async function feasibility() {
  try {
    const t0 = performance.now();
    const r = await sample(32, 1234);
    if(!r.rows.length)return {ok:false,error:'No candidates satisfy all the rules.'};
    return { ok: true, diagnostics: r.diagnostics, ms: performance.now() - t0, example: r.rows[0] };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

// ---------------------------------------------------------------- model features
/** Feature columns used for every outcome model: inputs (+presence flags, +lookup attributes). */
export function featureSpec() {
  const spec = [];
  for (const c of inputs()) {
    const L0 = state.lookups[c.name];
    if (!L0) spec.push({ name: c.name, src: c, type: c.kind }); // a linked ID is replaced by its lookup attributes
    if (c.stats.blanks > 0) spec.push({ name: `${c.name}__present`, src: c, type: 'presence' });
    const L = state.lookups[c.name];
    if (L) L.names.forEach((n, j) => spec.push({ name: n, src: c, type: L.types[j] === 'number' ? 'number' : 'category', lookup: L, field: j }));
  }
  return spec;
}
function featureValue(f, raw) {
  if (f.type === 'presence') return isBlank(raw) ? 0 : 1;
  if (f.lookup) { const v = f.lookup.resolve(isBlank(raw) ? '' : String(raw))[f.field]; return isBlank(v) ? '' : f.type === 'category' ? 'c:' + v : v; }
  if (isBlank(raw)) return '';
  return f.type === 'category' ? 'c:' + raw : raw;
}
/** Rows (array of input values by input order) → feature matrix rows. */
export function featureRows(spec, inputRows, ins = inputs()) {
  const pos = new Map(ins.map((c, i) => [c.name, i]));
  return inputRows.map(r => spec.map(f => featureValue(f, r[pos.get(f.src.name)])));
}
export function trainingSet(out) {
  const spec = featureSpec();
  const ins = inputs();
  const rows = state.table.rows.filter(r => !isBlank(r[out.idx]));
  const X = featureRows(spec, rows.map(r => ins.map(c => r[c.idx])), ins);
  const y = rows.map(r => (out.kind === 'number' ? r[out.idx] : String(r[out.idx])));
  return { spec, X, y, rows: rows.length };
}

// ---------------------------------------------------------------- scoring
/**
 * candidates: rows of input strings (sampler output). preds: { outName: [{median,q05,q95}|{proba,labels}] }.
 * Returns scored objects; `reaped` explains why a candidate was rejected.
 */
export function scoreCandidates(candidates, preds) {
  const ins = inputs(), outs = outputs(), ms = merits();
  const obj = state.objective;
  const compiled = new Map(ms.map(m => { try { return [m.name, compileMerit(m)]; } catch (e) { return [m.name, { error: e.message }]; } }));
  return candidates.map((row, k) => {
    const values = Object.create(null), inputVals = Object.create(null);
    ins.forEach((c, i) => { const v = row[i]; inputVals[c.name] = v; values[c.name] = c.kind === 'number' ? (v === '' ? '' : Number(v)) : v; });
    const p = Object.create(null);
    for (const o of outs) {
      const pr = preds[o.name]?.[k];
      p[o.name] = pr;
      if (o.kind === 'number' && pr) values[o.name] = pr.median;
    }
    const meritVals = Object.create(null);
    for (const m of ms) {
      const f = compiled.get(m.name);
      if (f.error) { meritVals[m.name] = null; continue; }
      const vv = {};
      for (const d of f.dependencies) vv[d] = values[d] ?? '';
      try { meritVals[m.name] = f.evaluate(vv); } catch { meritVals[m.name] = null; }
    }
    // goal bands → probability each goal is hit (approximate, from BrowserTabICL q05/median/q95)
    const hits = [], hitDetail = Object.create(null);
    let undefinedHit = false;
    for (const o of outs) {
      const pr = p[o.name];
      if (o.kind === 'number' && o.goal && pr) {
        try { const ph = bandHit(o.goal, (lo, hi) => interval_probability(pr.q05, pr.median, pr.q95, lo, hi)); hits.push(ph); hitDetail[o.name] = ph; } catch { undefinedHit = true; hitDetail[o.name] = null; }
      } else if (o.kind === 'category' && o.desiredClass && pr) {
        const j = pr.labels.indexOf(o.desiredClass); const ph = j >= 0 ? pr.proba[j] : 0; hits.push(ph); hitDetail[o.name] = ph;
      }
    }
    for (const m of ms) if (m.goal) { const v = meritVals[m.name]; const ph = v === null ? 0 : bandHit(m.goal, (lo, hi) => (v >= lo && v <= hi ? 1 : 0)); hits.push(ph); hitDetail[m.name] = ph; }
    const hit = hits.length ? aggregateProbabilities(hits, obj.aggregate) : null;
    let reaped = null;
    if (undefinedHit) reaped = 'degenerate prediction band';
    else if (hit === null) reaped = 'no goals set';
    else if (hit < obj.minHit) reaped = `chance of hitting goals below ${(obj.minHit * 100).toFixed(0)}%`;
    const score = reaped ? null : hit;
    const goal = hit;
    return { row, inputs: inputVals, preds: p, merits: meritVals, hit, hitDetail, goal, score, reaped, key: JSON.stringify(row) };
  });
}

// ---------------------------------------------------------------- summaries for HUD
export function summary() {
  const t = state.table;
  return {
    rows: t?.rows.length || 0, cols: state.cols.length,
    inputs: inputs().length, outputs: outputs().length, merits: merits().length,
    groups: state.groups.filter(g => g.columns.length).length,
    ranges: inputs().filter(c => c.band && !(c.band.mode === 'between' && c.band.lo <= c.stats.min && c.band.hi >= c.stats.max)).length,
    goals: [...outputs(), ...merits()].filter(c => c.goal || c.desiredClass).length,
  };
}

/** Human sentence for a group rule. */
export function describeGroup(g) {
  const n = g.columns.length;
  const counts = [...g.counts].sort((a, b) => a - b);
  let pick;
  if (!counts.length) pick = 'no count allowed (infeasible)';
  else if (counts.length === n + 1) pick = 'any number';
  else if (counts.length > 1 && counts.every((v, i) => i === 0 || v === counts[i - 1] + 1)) pick = `${counts[0]}–${counts[counts.length - 1]}`;
  else pick = counts.join(', ');
  const s = `Use ${pick} of ${n} column${n === 1 ? '' : 's'}`;
  return g.sum ? `${s}; present values sum to ${g.sum[0]}–${g.sum[1]}` : s;
}
