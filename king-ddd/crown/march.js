// Guard and horde are the visible formations. The pool remembers every
// proposal in this search, including fallen knights and earlier waves.
// A rule edit never consumes a wave or discards a prediction.
import {inputs, outputs, merits, state, sample, evolve, scoreCandidates, buildRequest, compileMerit} from '../brushwork/model.js';
import {fitAll, predictAll, signature, oracle} from '../brushwork/oracle.js?v=assay';
import {bus} from '../brushwork/util.js';

const N=120;
export const war={
  guard:[], horde:[], pool:[], ranked:[], history:[], total:0, generation:0,
  paused:false, phase:'Reading the ledger', error:'', waves:10, seed:37, pressure:0,
  activeGoals:0, trained:0, size:N, keep:.25,complete:false,recruiting:0,drawError:'',
  leaders:{},population:{gold:0,steel:0},eligible:{gold:0,steel:0}
};
let epoch=0,work=false,want=false,alarm,stamp='',source='',rules='',targets='',resumeRows=[],sorted=[];
const send=()=>bus.emit('war');
const byScore=(a,b)=>(b.score??0)-(a.score??0)||a.number-b.number;

export function refusal(row,req){
  const fuzz=1e-6;
  for(let i=0;i<req.request.domains.length;i++){
    const d=req.request.domains[i],v=row[i],name=req.inputs[i].name;
    if(v===''||v==null){
      if(d.presence==='required')return name+' is required';
      continue;
    }
    if(d.presence==='empty')return name+' must be blank';
    if(d.classes&&!d.classes.includes(v))return name+' is excluded';
    const n=Number(v);
    if(d.ranges&&!d.ranges.some(([lo,hi])=>n>=lo-fuzz&&n<=hi+fuzz))return name+' outside bounds';
  }
  for(const group of req.request.collections){
    let count=0,total=0;
    for(const i of group.columns){
      const v=row[i];if(v===''||v==null)continue;
      count++;if(group.sum)total+=Number(v)
    }
    if(!group.counts.includes(count))return group.name+' count';
    if(group.sum){
      if(total<group.sum[0]-fuzz||total>group.sum[1]+fuzz)return group.name+' sum';
    }
  }
  return '';
}

function mark(pool,req,rescore=true){
  if(!pool.length)return;
  if(rescore){
    const raw=Object.fromEntries(outputs().map(c=>[c.name,pool.map(a=>a.preds[c.name])]));
    scoreCandidates(pool.map(a=>a.row),raw).forEach((s,i)=>Object.assign(pool[i],s));
  }
  // A drag changes feasibility only. Leave the predictions, goal chances
  // and formula values intact, even for candidates that are now excluded.
  for(const a of pool){
    a.excluded=refusal(a.row,req);
    a.reason=a.excluded||(a.reaped==='no goals set'?'':a.reaped)||''
  }
}
function order(resort=false){
  if(resort||sorted.length!==war.pool.length)sorted=war.pool.slice().sort(byScore);
  const seen=new Set(),ranked=[],eligible={gold:0,steel:0},population={gold:0,steel:0};
  const history=Array(war.generation).fill(null),leaders={};
  for(const a of sorted){
    population[a.side]++;
    if(a.reason)continue;
    eligible[a.side]++;
    leaders[a.side]??=a;
    if(seen.has(a.key))continue;
    seen.add(a.key);ranked.push(a);
    if(history[a.gen-1]==null)history[a.gen-1]=a.score
  }
  for(let i=1;i<history.length;i++)if(history[i-1]!=null&&(history[i]==null||history[i-1]>history[i]))history[i]=history[i-1];
  Object.assign(war,{ranked,eligible,population,history,leaders});
  // Keep the pressure tied to the original random draw. Reinforcements
  // must not make an extremely tight rule look easy.
  const baseline=war.pool.slice(0,N);
  const avg=baseline.reduce((v,a)=>v+(a.reason?0:(a.hit??1)),0)/Math.max(1,baseline.length);
  war.pressure=baseline.length?Math.round((1-avg)*100):0;
}
function vacancies(){
  const open=[];
  for(let i=0;i<war.guard.length;i++)if(war.guard[i].reason)open.push(i);
  return open
}
function recall(){
  const open=vacancies();
  if(!open.length)return;
  // Reuse eligible reserves in draw order, without biasing Chaos by score.
  const present=new Set(war.guard);
  let j=0;
  for(const a of war.pool){
    if(a.side!=='gold'||a.reason||present.has(a))continue;
    war.guard[open[j++]]=a;
    if(j===open.length)break
  }
  if(j)war.guard=war.guard.slice()
}
function waiting(){return !war.activeGoals&&war.generation>=2}
function phase(){
  return war.paused?'Time suspended':waiting()?'Awaiting a goal':war.complete?'Judgment complete':
    !war.guard.length?'Training locally':'Advancing'
}
function invalid(reason){
  war.error=reason;war.recruiting=0;war.drawError='';war.phase='Orders in conflict';
  for(const a of war.pool)a.reason=reason;
  order();send();
}
function reset(){
  sorted=[];targets='';
  Object.assign(war,{pool:[],guard:[],horde:[],ranked:[],history:[],total:0,generation:0,pressure:0,trained:0,error:'',
    complete:false,recruiting:0,drawError:'',leaders:{},population:{gold:0,steel:0},eligible:{gold:0,steel:0}});
}
export function resetBook(previous){
  epoch++;clearTimeout(alarm);want=false;reset();stamp=source=rules='';
  war.seed=previous?.seed??37;war.waves=previous?.waves??10;war.keep=previous?.keep??.25;
  war.paused=false;resumeRows=previous?.rows||[];send();
}
export function checkpoint(){
  return {seed:war.seed,waves:war.waves,keep:war.keep,rows:war.pool.length?
    [...war.guard,...war.ranked.filter(a=>a.side==='steel').slice(0,30)].map(a=>a.row):resumeRows}
}
export function restart(){
  war.seed=(war.seed+1)>>>0;war.paused=false;resumeRows=[];stamp='';sync(true);
}
export function pause(){
  war.paused=!war.paused;
  if(war.paused){epoch++;clearTimeout(alarm);want=false;war.phase='Time suspended';send()}
  else{war.phase=war.error?'Orders in conflict':phase();if(!war.error)queue(20);send()}
}
export function changed(kind){
  if(!state.table||kind==='note')return;
  sync(kind==='data'||kind==='role'||kind==='lookup'||!stamp||!!war.error)
}
function sync(checkFit){
  const outs=outputs();
  war.activeGoals=[...outs,...merits()].filter(c=>c.kind==='category'?c.desiredClass:c.goal).length;
  if(!outs.length||!inputs().length){
    epoch++;clearTimeout(alarm);want=false;stamp='';reset();war.phase=outs.length?'Choose an input':'Choose an outcome';send();return;
  }
  try{
    const bad=inputs().find(c=>c.lookupError);
    if(bad)throw Error(bad.name+': '+bad.lookupError);
    const sig=checkFit?JSON.stringify(outs.map(o=>[o.name,o.kind,signature(o)])):stamp;
    const req=buildRequest();
    const scores=JSON.stringify([state.objective,outs.map(c=>[c.goal,c.desiredClass]),merits().map(c=>[c.name,c.goal,c.formula])]);
    const key=JSON.stringify(req.request);
    for(const m of merits()){
      const f=compileMerit(m);
      if(f.offModel.length)throw Error(m.name+' needs inputs or outcomes: '+f.offModel.join(', '));
    }
    if(sig===stamp&&key===rules&&targets===scores&&!war.error)return;
    const refit=sig!==stamp;
    if(refit){
      // The only edit that stops the battle: the models themselves must be refit.
      const lost=stamp&&war.guard.length?war.total:0;
      if(stamp)resumeRows=[];
      reset();stamp=sig;
      if(lost)bus.emit('war:retrain',{lost});
    }
    war.error='';war.drawError='';
    if(!refit){
      mark(war.pool,req,targets!==scores);
      recall();
      order(targets!==scores)
    }
    rules=key;targets=scores;
    war.recruiting=vacancies().length;
    war.phase=phase();
    queue(refit?180:war.recruiting?1250:650);
    send();
  }catch(e){epoch++;want=false;clearTimeout(alarm);rules='';invalid(e.message||String(e))}
}

function queue(ms){
  epoch++;want=false;clearTimeout(alarm);
  if(war.paused||war.error||(!war.recruiting&&(war.complete||waiting())))return;
  alarm=setTimeout(()=>{want=true;advance()},ms)
}
async function judge(rows,token,req,side,method,gen){
  const preds=await predictAll(rows);
  if(epoch!==token)return null;
  const squad=rows.map((row,i)=>({
    number:war.total+i+1,row,gen,side:method==='saved'&&i>=N?'steel':side,method,slot:i,
    preds:Object.fromEntries(outputs().map(c=>[c.name,preds[c.name][i]]))
  }));
  mark(squad,req);
  war.total+=rows.length;
  war.pool.push(...squad);
  return squad
}
// Draw only for empty gold positions, after the fall and the last input
// event. This shares the model queue, but never advances the tournament.
async function reinforce(token){
  const open=vacancies();
  const seed=(war.seed*7919+war.total*101+0x52ed)>>>0;
  const req=buildRequest();
  const {rows}=await sample(open.length,seed);
  if(token!==epoch)return;
  if(!rows.length)throw Error('No feasible reinforcements');
  const squad=await judge(rows,token,req,'gold','draw',war.generation);
  if(!squad)return;
  const next=war.guard.slice();
  let j=0;
  for(const a of squad){
    if(!a.reason&&j<open.length){a.slot=open[j];a.recruit=true;next[open[j++]]=a}
  }
  war.guard=next;
  war.recruiting=0;
  if(j<open.length)war.drawError='Some slots are still vacant';
  order();war.phase=phase();send();
  bus.emit('war:refill',j);
  queue(950)
}
async function advance(){
  if(work||war.paused||!want||!state.table||!outputs().length)return;
  if(document.hidden)return;
  const token=epoch;work=true;want=false;
  try{
    if(source!==stamp||!war.trained){
      war.phase='Training locally';send();
      await fitAll();
      if(epoch!==token)return;
      source=stamp;war.trained=outputs().length;
    }
    if(war.recruiting){await reinforce(token);return}
    if(war.complete||waiting())return;
    const first=!war.guard.length,req=buildRequest();
    const parents=war.activeGoals?war.ranked.slice(0,Math.max(2,Math.floor(N*war.keep))).map(a=>a.row):[];
    const seed=(war.seed*7919+war.generation*31)>>>0;
    const saved=first&&resumeRows.length>=N&&resumeRows.every(a=>a.length===inputs().length);
    const rows=saved?resumeRows:(parents.length?await evolve(parents,N,seed):await sample(N,seed)).rows;
    if(epoch!==token)return;
    if(!rows.length)throw Error('No feasible plans. Loosen a rule.');
    war.phase=first?'Summoning knights':'Judging challengers';send();
    const squad=await judge(rows,token,req,first?'gold':'steel',saved?'saved':parents.length?'evolve':'draw',war.generation+1);
    if(!squad||epoch!==token)return;
    if(first){
      war.guard=squad.slice(0,N);resumeRows=[];
      war.recruiting=vacancies().length
    }else war.horde=squad;
    war.generation++;
    war.complete=war.generation>=war.waves;
    order();war.phase=phase();send();
    if(war.complete||waiting())bus.emit('war:finish');
    queue(war.recruiting?1250:first?350:1450);
  }catch(e){
    if(token===epoch){
      if(war.recruiting){
        // A failed draw must not wipe out a finished search or retry in a loop.
        war.recruiting=0;war.drawError=e.message||String(e);
        if(!war.ranked.length)war.error=war.drawError;
        war.phase=war.error?'Orders in conflict':phase();send();
        if(!war.error)queue(950)
      }else{
        war.error=e.message||String(e);war.phase='Orders in conflict';send()
      }
    }
  }finally{work=false;if(want&&!war.paused)advance()}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&want)advance()});
bus.on('oracle:status',p=>{
 if(war.phase!=='Training locally'||war.paused)return;
 war.trained=outputs().filter(c=>oracle.status[c.name]?.phase==='ready').length;send()
});

