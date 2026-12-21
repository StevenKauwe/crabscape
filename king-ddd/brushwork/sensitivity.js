// Diagnostic only. None of these values enter the model, the sampler or the score.
import {seeded} from './util.js';
import {bandHit} from './model.js';
import {interval_probability} from '../vendor/kinggrid/king_grid.js';

export const repeats=5, cap=64, minCases=16, minSide=4;
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const hit=(target,y)=>typeof target==='string'?Number(y===target):
  bandHit(target,(lo,hi)=>Number(lo<=y&&y<=hi));
function probability(target,p){
  const v=typeof target==='string'?p.proba[p.labels.indexOf(target)]:
    bandHit(target,(lo,hi)=>interval_probability(p.q05,p.median,p.q95,lo,hi));
  if(!Number.isFinite(v)||v<0||v>1)throw Error('The goal probability is unavailable for some cases.');
  return v;
}
export function groupsOf(spec){
  const groups=new Map();
  spec.forEach(({src},i)=>{
    if(!groups.has(src.name))groups.set(src.name,[]);
    groups.get(src.name).push(i);
  });
  return groups;
}
export function permutations(n){
  // Common random numbers for fair comparisons. Never consume battle randomness.
  const rng=seeded(87239);
  return Array.from({length:repeats},()=>{
    const ix=Array.from({length:n},(_,i)=>i);
    for(let i=n-1;i>0;i--){
      const j=Math.floor(rng()*(i+1));
      [ix[i],ix[j]]=[ix[j],ix[i]];
    }
    return ix;
  });
}
export function shuffleGroup(X,cols,order){
  return order.map((other,i)=>{
    const row=X[i].slice();
    for(const j of cols)row[j]=X[other][j];
    return row;
  });
}
export function prepare(trial,target){
  // The holdout is already in seeded random order. Limit the cost on wide sheets.
  const actual=trial.actual.slice(0,cap);
  const n=actual.length, y=actual.map(v=>hit(target,v));
  const yes=y.reduce((a,b)=>a+b,0), sample={n,yes};
  if(n<minCases || Math.min(yes,n-yes)<minSide)
    return {...sample,reason:'Need 16 test rows with at least four hits and four misses.'};
  const rate=mean(trial.trainY.map(v=>hit(target,v)));
  const naive=mean(y.map(v=>(rate-v)**2));
  const loss=trial.pred.slice(0,n).map((p,i)=>(probability(target,p)-y[i])**2);
  const original=mean(loss);
  const data={...sample,original,naive,y,loss};
  if(!(naive-original>.005))data.reason='Goal predictions barely beat or trail the training hit rate.';
  return data;
}
function evidence(data,target,preds){
  const {y,n,loss}=data;
  const diff=preds.map(arr=>arr.map((p,i)=>(probability(target,p)-y[i])**2-loss[i]));
  const scores=diff.map(mean);
  const value=mean(scores);
  const byRow=y.map((_,i)=>mean(diff.map(d=>d[i])));
  // A conservative display screen, not a confidence interval or a hypothesis test.
  const se=Math.sqrt(byRow.reduce((s,x)=>s+(x-value)**2,0)/(n*(n-1)));
  return {value,scores,se};
}
// Keep raw sensitivity for context, never rank individual outcomes.
export function screenEvidence(entries){
  return entries.map(e=>{
    const reliable=!e.reason&&Number.isFinite(e.value)&&Number.isFinite(e.se)&&
      e.value>Math.max(.005,e.se)&&e.scores?.length===repeats&&
      e.scores.every(Number.isFinite)&&e.scores.filter(x=>x>0).length>=4;
    return {...e,reliable,reason:e.reason||(reliable?'':'Weak or inconsistent change')};
  });
}
export async function measure(trial,target,live,progress){
  const data=prepare(trial,target);
  const {n,yes,original,naive,reason}=data;
  const sample={n,yes,original,naive,reason};
  if(reason)return sample;
  const orders=permutations(n), X=trial.X.slice(0,n), entries=[];
  const groups=groupsOf(trial.spec);
  for(const [name,cols] of groups){
    if(!live())return;
    if(!X.some(r=>cols.some(j=>r[j]!==X[0][j]))){
      entries.push({name,reason:'No variation on test rows'});
    }else{
      const predictions=[];
      // Keep worker turns short so normal judging can interleave with this diagnostic.
      const batch=Math.max(1,Math.floor(120/n));
      for(let k=0;k<repeats;k+=batch){
        if(!live())return;
        const rows=orders.slice(k,k+batch).flatMap(order=>shuffleGroup(X,cols,order));
        const result=await trial.predict(rows);
        if(result.length!==rows.length)throw Error('Some shuffled rows could not be scored.');
        for(let i=0;i<result.length;i+=n)predictions.push(result.slice(i,i+n));
      }
      entries.push({name,...evidence(data,target,predictions)});
    }
    if(live())progress(entries.length,groups.size);
  }
  return {...sample,entries:screenEvidence(entries)};
}
