// Local, disposable diagnostics. Subscribers read snapshots. They never fit in render.
import {bus,fmt} from './util.js';
import {outputs,merits,inputs,bandText} from './model.js';
import {checkModel,oracle,signature} from './oracle.js?v=assay';
import {measure} from './sensitivity.js?v=concord';
import {combineEvidence} from './choice.js';

export const targetOf=o=>o?.kind==='category'?o.desiredClass:o?.goal;
export const goals=()=>[...outputs(),...merits()].filter(o=>targetOf(o)!=null);
export const outcomeName=o=>o.name==='csat'?'CSAT':o.name==='delivery_cost_k'?'Delivery cost':
  o.name.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
export const targetName=o=>outcomeName(o)+' '+(o.kind==='category'?'= '+o.desiredClass:bandText(o.goal,fmt));
const units=new Map([['delivery_cost_k','$ thousands'],['new_customers','customers'],['csat','CSAT points']]);
export const unit=o=>units.get(o.name)||'column units';

let checks=new WeakMap(),gear=new WeakMap(),lastTrial,choice,timer,job,trained=()=>false;
let queue=Promise.resolve();
const key=o=>JSON.stringify(targetOf(o));
export const goal=()=>{
  const list=goals();
  return list.includes(choice)?choice:list[0];
};
export function selectGoal(out){
  if(!goals().includes(out))return;
  choice=out;
  // Changes the displayed goal share only.
  bus.emit('influence');
}
export const readCheck=o=>checks.get(o);
export function requestCheck(o,{again=false,trial=false}={}){
  const old=checks.get(o);
  if(old?.busy||(!again&&old&&(!trial||old===lastTrial?.check||old.error)))return old.task;
  const check={busy:true};
  checks.set(o,check);
  const valid=()=>checks.get(o)===check&&outputs().includes(o);
  check.task=queue.then(async()=>{
    // Let the dialog and pending state paint before taking the data snapshot.
    await new Promise(resolve=>setTimeout(resolve,20));
    if(!valid())return;
    try{
      let held;
      const result=await checkModel(o,data=>{held=data});
      if(!valid())return;
      check.result=result;
      lastTrial={check,held};
      return held;
    }catch(e){
      if(valid())check.error=e.message||'The local test failed.';
    }finally{
      check.busy=false;
      check.task=undefined; // release the fit once a newer test replaces lastTrial
      if(valid())bus.emit('report',o);
    }
  });
  queue=check.task.then(()=>undefined,()=>undefined);
  bus.emit('report',o);
  return check.task;
}
let summary=null;
const measured=()=>goals().filter(o=>o.role==='output');
const invalidate=()=>{summary=null};
const record=o=>{
  const r=gear.get(o);
  return r&&r.key===key(o)?r:null;
};
function aggregate(){
  if(summary)return summary;
  const outs=measured(),all=outs.map(record);
  const active=all.find(x=>x?.busy);
  const pending=all.some(x=>!x||x.busy);
  // Never award gear from a partial set while another goal is fitting.
  if(pending)return {busy:true,total:outs.length,progress:active?.progress};
  const columns=inputs(),{entries,splits}=combineEvidence(columns,all);
  const views=new Map();
  for(const r of all){
    const shares=splits.find(x=>x.record===r)?.shares;
    const byName=new Map(r.entries?.map(e=>[e.name,e]));
    views.set(r,entries.map((entry,i)=>({
      ...byName.get(entry.name),...entry,
      share:entry.usage==='choose'&&shares?shares[i]:null
    })));
  }
  return summary={entries,views,usable:splits.length,total:outs.length};
}
export function readGear(o=goal()){
  if(!o)return {reason:'Set a goal to measure input influence.'};
  if(!inputs().length)return {reason:'Choose an input first.'};
  if(!trained())return {reason:'Waiting for a trained model.'};
  const data=aggregate();
  if(data.busy)return data;
  const r=record(o);
  const reason=o.role!=='output'?'Formula goals have no test model.':r?.reason;
  return {...r,total:data.total,usable:data.usable,reason,entries:data.views.get(r)||data.entries};
}
function schedule(ms){
  clearTimeout(timer);
  timer=setTimeout(start,ms);
}
async function start(){
  if(!trained()||!inputs().length)return;
  // Work in workbook order. Changing the selected goal never cancels or
  // starts a fit. Only a changed target needs its evidence recomputed.
  if(job)return;
  const o=measured().find(c=>!record(c));
  if(!o){invalidate();bus.emit('influence');return}
  const k=key(o);
  const item={busy:true,key:k};
  job=item;gear.set(o,item);invalidate();
  const live=()=>job===item&&outputs().includes(o)&&key(o)===k&&trained();
  bus.emit('influence');
  try{
    if(oracle.status[o.name]?.phase!=='ready'||oracle.models[o.name]?.sig!==signature(o))
      throw Error('No current model for this goal.');
    const held=await requestCheck(o,{trial:true});
    if(!live())return;
    const test=checks.get(o);
    if(!test?.result)throw Error(test?.error||'The held-out test is unavailable.');
    const trial=held||(lastTrial?.check===test&&lastTrial.held);
    if(!trial)throw Error('Check expired. Retest the model.');
    const result=await measure(trial,JSON.parse(k),live,(done,total)=>{
      item.progress=done+' / '+total;bus.emit('influence');
    });
    if(live()&&result)Object.assign(item,result,{busy:false});
  }catch(e){
    if(live())Object.assign(item,{busy:false,reason:e.message||'Unable to measure these inputs.'});
  }finally{
    if(item.busy&&gear.get(o)===item)gear.delete(o);
    if(job===item){
      job=null;invalidate();
      if(!item.busy)schedule(45);
    }
    bus.emit('influence');
  }
}
export function retest(o){
  if(job&&gear.get(o)===job)job=null;
  gear.delete(o);invalidate();requestCheck(o,{again:true});
  if(measured().includes(o)){schedule(40);bus.emit('influence')}
}
export function monitor(getReady){
  trained=getReady;
  let ready=false,updateTimer;
  bus.on('war',()=>{
    const next=trained();
    if(next!==ready){
      ready=next;
      if(ready)schedule(200);
      else {if(job)for(const o of outputs())if(gear.get(o)===job)gear.delete(o);job=null;invalidate()}
      bus.emit('influence');
    }
  });
  bus.on('oracle:status',({name,phase})=>{
    if(!measured().some(c=>c.name===name))return;
    if(phase==='ready')schedule(220);
    if(phase==='error')bus.emit('influence');
  });
  bus.on('input:use',()=>{invalidate();bus.emit('influence')});
  bus.on('model:changed',({kind})=>{
    if(['data','lookup','role'].includes(kind)){
      job=lastTrial=null;checks=new WeakMap();gear=new WeakMap();invalidate();
      schedule(420);bus.emit('report');bus.emit('influence');
    }else if(kind==='goal'){
      // An edit to the band does not alter the underlying fit.
      invalidate();
      if(job&&!measured().some(c=>record(c)===job))job=null;
      schedule(500);
    }else if(['range','config','presence'].includes(kind)){
      // A rule may fix a field. Reuse all measured deltas.
      invalidate();
      clearTimeout(updateTimer);updateTimer=setTimeout(()=>bus.emit('influence'),90);
    }
  });
}
