// The Oracle: one BrowserTabICL model per outcome, fitted and run locally in WASM workers.
// Outcomes are modelled independently (no outcome is a feature of another). No fallback scores.
import { state, outputs, trainingSet, featureSpec, featureRows, LIMITS } from './model.js';
import { bus, toCsv, seeded } from './util.js';

const ESTIMATORS = 1; // one ensemble member per outcome: fast enough for interactive tournaments

class Engine {
  #n = 0; #pending = new Map();
  constructor(kind) {
    this.kind = kind;
    this.w = new Worker(new URL('../vendor/engine/worker.js', import.meta.url), { type: 'module' });
    this.w.onmessage = ({ data }) => { const p = this.#pending.get(data.id); if (!p) return; this.#pending.delete(data.id); data.ok ? p.res(data.result) : p.rej(Object.assign(new Error(data.error), { fatal: data.fatal })); };
    this.w.onerror = e => { for (const p of this.#pending.values()) p.rej(new Error(e.message || 'engine worker failed')); this.#pending.clear(); };
    this.loaded = false;
  }
  call(op, args = {}, transfer = []) {
    const id = ++this.#n;
    return new Promise((res, rej) => { this.#pending.set(id, { res, rej }); this.w.postMessage({ id, op, ...args }, transfer); });
  }
}

const engines = {};
const weightBlobs = {};
export const oracle = { models: Object.create(null), status: Object.create(null), weightProgress: {} };

async function weights(kind) {
  if (weightBlobs[kind]) return weightBlobs[kind];
  const base = new URL(`../vendor/engine/weights/`, import.meta.url);
  const manifest = await (await fetch(new URL(`${kind}-v2-half.json`, base))).json();
  const parts = [];
  let got = 0;
  for (const part of manifest.parts) {
    const r = await fetch(new URL(part.file, base));
    const reader = r.body.getReader();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      oracle.weightProgress[kind] = got / manifest.bytes;
      bus.emit('oracle:progress', { kind, frac: got / manifest.bytes });
    }
    parts.push(new Blob(chunks));
  }
  return (weightBlobs[kind] = new Blob(parts));
}
async function engine(kind) {
  const e = engines[kind] || (engines[kind] = new Engine(kind));
  if(!e.loading) e.loading=weights(kind).then(blob=>e.call('load',{kind,blob})).catch(err=>{e.loading=null;throw err});
  await e.loading;
  return e;
}

/** Signature of everything a model depends on; a changed signature means "retrain". */
export function signature(out) {
  const ts = trainingSet(out);
  const s = JSON.stringify([out.name, out.kind, ts.spec.map(f => [f.name, f.type, f.src.name, f.src.lookup?.sheet, f.field]), ts.X, ts.y, Object.keys(state.lookups).map(n=>state.cols.find(c=>c.name===n)?.lookup?.table)]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ':' + s.length;
}
export const isFresh = out => oracle.models[out.name]?.sig === signature(out);

function setStatus(name, s) { oracle.status[name] = s; bus.emit('oracle:status', { name, ...s }); }

export async function fit(out) {
  const fitSig = signature(out);
  setStatus(out.name, { phase: 'preparing' });
  try {
    const model=await fitRows(out,trainingSet(out),phase=>setStatus(out.name,{phase}));
    model.sig=fitSig;
    oracle.models[out.name] = model;
    setStatus(out.name, { phase: 'ready', rows: model.rows, features: model.features });
    return model;
  } catch (err) {
    delete oracle.models[out.name];
    setStatus(out.name, { phase: 'error', error: err.message });
    throw err;
  }
}

async function fitRows(out,ts,progress=()=>{}){
    const kind = out.kind === 'number' ? 'regressor' : 'classifier';
    if (ts.rows < LIMITS.minTrainRows) throw Error(`${out.name}: only ${ts.rows} labelled rows (need ${LIMITS.minTrainRows}).`);
    if (!ts.spec.length) throw Error('No input columns to learn from.');
    if (kind === 'classifier') { const k = new Set(ts.y).size; if (k < 2 || k > 20) throw Error(`${out.name}: classification needs 2–20 classes (found ${k}).`); }
    const names = ts.spec.map(f => f.name);
    const text = toCsv([[...names, out.name], ...ts.X.map((r, i) => [...r, ts.y[i]])]);
    progress('summoning weights');
    const e = await engine(kind);
    progress('reading table');
    const t = await e.call('table', { text, target: out.name, regression: kind === 'regressor', estimators: ESTIMATORS });
    const members = [];
    for (let i = 0; i < t.members; i++) {
      progress(`fitting ${i + 1}/${t.members}`);
      const r = await e.call('fit', { kind, x: t.x.slice(), y: t.y.slice(), rows: t.rows, features: t.features, estimators: t.members, member: i, kv: 'i16', schema: t.schema });
      members.push(new Blob([r.bytes]));
    }
    return { kind, members, schema: t.schema, labels: t.labels, classes: t.classes, spec: ts.spec, names, rows: t.rows, features: t.features, at: Date.now() };
}

export async function fitAll(force = false) {
  const outs = outputs();
  if (!outs.length) throw Error('Mark at least one column as an Outcome.');
  for (const o of outs) if (force || !isFresh(o)) await fit(o);
}

/** Predict every outcome for candidate input rows (input-order arrays of strings). */
export async function predictAll(rows) {
  const out = Object.create(null), X=featureRows(featureSpec(),rows);
  for (const o of outputs()) {
    const m = oracle.models[o.name];
    if (!m) throw Error(`${o.name} has no trained model.`);
    out[o.name] = await predictFeatures(m, X);
  }
  return out;
}
async function predictFeatures(m,X) {
  const e = await engine(m.kind);
  const rows = X;
  const { x } = await e.call('features', { schema: m.schema, text: toCsv([m.names, ...X]) });
  let total = null;
  for (const blob of m.members) {
    const r = await e.call('predict', { kind: m.kind, blob, x: x.slice(), rows: rows.length });
    if (!total) total = new Float64Array(r.out.length);
    for (let j = 0; j < total.length; j++) total[j] += r.out[j];
  }
  if (m.kind === 'regressor') {
    const k = m.members.length;
    return rows.map((_, i) => ({ mean: total[i * 4] / k, median: total[i * 4 + 1] / k, q05: total[i * 4 + 2] / k, q95: total[i * 4 + 3] / k }));
  }
  const { proba } = await e.call('combine', { sums: total, classes: m.classes, members: m.members.length });
  return rows.map((_, i) => ({ proba: Array.from(proba.slice(i * m.classes, (i + 1) * m.classes)), labels: m.labels }));
}

// A separate fit scored on unseen outcomes. Never replaces the full-data fit.
export async function checkModel(out, capture) {
  const sig=signature(out), ts=trainingSet(out),rng=seeded(271828);
  const n=ts.rows,target=Math.min(200,Math.floor(n*.2),n-LIMITS.minTrainRows);
  if(target<2)throw Error('At least 12 labeled rows are needed for a check.');
  const order=Array.from({length:n},(_,i)=>i);
  for(let i=n-1;i>0;i--){const j=Math.floor(rng()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
  const counts=new Map(), hold=[], learn=[];
  const classified=out.kind==='category';
  if(classified)for(const y of ts.y)counts.set(y,(counts.get(y)||0)+1);
  for(const i of order){
    const y=ts.y[i];
    if(hold.length<target&&(!classified||counts.get(y)>1)){
      hold.push(i);
      if(classified)counts.set(y,counts.get(y)-1);
    }else learn.push(i);
  }
  if(hold.length<2)throw Error('Not enough repeated classes to test.');
  const fitSet={spec:ts.spec,rows:learn.length,X:learn.map(i=>ts.X[i]),y:learn.map(i=>ts.y[i])};
  const trial=await fitRows(out,fitSet);
  const pred=await predictFeatures(trial,hold.map(i=>ts.X[i]));
  if(!outputs().includes(out)||sig!==signature(out))throw Error('The table changed during the test. Run it again.');
  if (trial.rows !== learn.length || pred.length !== hold.length) throw Error('Some rows could not be scored. Check the outcome type and missing values.');
  const avg = f => pred.reduce((sum,q,k)=>sum+f(q,ts.y[hold[k]]),0)/hold.length;
  const actual = hold.map(i=>ts.y[i]);
  const res = {held:hold.length, train:trial.rows, missing:state.table.rows.length-n, classified, sig};
  if (classified) {
    if (pred.some(q => !q.proba.length || q.proba.some(v => !Number.isFinite(v)) || q.proba.length!==q.labels.length) ||
        actual.some(v => !trial.labels.includes(v))) throw Error('The class labels could not be matched to all test rows.');
    const major = [...counts].sort((a,b)=>b[1]-a[1])[0][0];
    res.naive = major;
    res.points = pred.map((q,i)=>({actual:actual[i], predicted:q.labels[q.proba.indexOf(Math.max(...q.proba))]}));
    res.classes = trial.labels.map(label=>{
      const rows = res.points.filter(p=>p.actual===label);
      return {label, seen:rows.length, correct:rows.filter(p=>p.predicted===label).length, called:res.points.filter(p=>p.predicted===label).length};
    });
    res.correct = res.points.filter(p=>p.actual===p.predicted).length;
    res.metric = res.correct / hold.length;
    res.base = avg((_,y)=>Number(major===y));
  } else {
    if (!ts.y.every(Number.isFinite) || !pred.every(q=>Number.isFinite(q.median))) throw Error('Some labels or estimates are not finite numbers.');
    const sorted = fitSet.y.slice().sort((a,b)=>a-b);
    const middle = (sorted[Math.floor((sorted.length-1)*.5)]+sorted[Math.floor(sorted.length*.5)])*.5;
    res.naive = middle;
    res.points = pred.map((q,i)=>({actual:actual[i], predicted:q.median, low:q.q05, high:q.q95}));
    res.metric = avg((q,y)=>Math.abs(q.median-y));
    res.base = avg((_,y)=>Math.abs(middle-y));
    if (pred.every(q=>Number.isFinite(q.q05)&&Number.isFinite(q.q95)&&q.q05<=q.median&&q.median<=q.q95)) {
      res.inside = res.points.filter(p=>p.low<=p.actual&&p.actual<=p.high).length;
      res.coverage = res.inside/hold.length;
    }
  }
  if (![res.metric,res.base].every(Number.isFinite)) throw Error('No finite test result for this outcome.');
  // Only callers measuring sensitivity retain the temporary fit while they run.
  capture?.({X:hold.map(i=>ts.X[i]), spec:ts.spec, actual, pred, trainY:fitSet.y,
    predict:rows=>predictFeatures(trial,rows)});
  return res;
}
