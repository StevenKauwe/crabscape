// Local interventional Shapley estimates for the actual goal score. A probe
// changes a raw input (including all fields of its lookup) and runs the same
// models, formulas and goal aggregation as the battle. Probes never enlist.
import {seeded} from '../brushwork/util.js';
import {scoreCandidates} from '../brushwork/model.js';
import {predictAll} from '../brushwork/oracle.js?v=assay';

function shuffle(list,rng){
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(rng()*(i+1));
    [list[i],list[j]]=[list[j],list[i]]
  }
  return list
}

// Each pair of paths shares a reference. Reverse order balances the position
// of every feature. Reuse the two real scores so contributions telescope
// to the exact difference between the plan and the sampled reference mean.
export async function decompose(plan,refs,goals,evaluate,current=()=>true){
  const target=plan.row, rng=seeded(16451);
  const nodes=new Map(),paths=[],unknown=[];
  const vector=a=>[a.hit,...goals.map(name=>a.hitDetail[name])];
  const add=(row,actual)=>{
    const key=JSON.stringify(row);
    if(!nodes.has(key)){
      const node={row,values:actual?vector(actual):null};
      nodes.set(key,node);
      if(!actual)unknown.push(node)
    }
    return nodes.get(key)
  };
  add(target,plan);
  for(const ref of refs)add(ref.row,ref);
  for(const ref of refs){
    const order=shuffle(target.map((_,i)=>i).filter(i=>ref.row[i]!==target[i]),rng);
    for(const ids of [order,order.slice().reverse()]){
      const row=ref.row.slice(),points=[add(ref.row)];
      for(const i of ids){row[i]=target[i];points.push(add(row.slice()))}
      paths.push({ids,points})
    }
  }
  // Keep batches bounded. Stop after the current inference if the user
  // changes the sheet, constraints or goals during a calculation.
  for(let i=0;i<unknown.length;i+=96){
    if(!current())return null;
    const batch=unknown.slice(i,i+96);
    const values=await evaluate(batch.map(node=>node.row));
    if(!current())return null;
    batch.forEach((node,k)=>{node.values=vector(values[k])})
  }
  const metrics=vector(plan).map((value,m)=>{
    const effects=target.map(()=>0);
    let baseline=0,count=0;
    for(let i=0;i<paths.length;i+=2){
      const pair=[paths[i],paths[i+1]];
      if(pair.some(path=>path.points.some(p=>!Number.isFinite(p.values[m]))))continue;
      for(const {ids,points} of pair){
        baseline+=points[0].values[m];count++;
        for(let j=0;j<ids.length;j++)effects[ids[j]]+=points[j+1].values[m]-points[j].values[m]
      }
    }
    if(!count)return null;
    const ranked=effects.map((v,index)=>({index,points:v*100/count}))
      .filter(x=>Math.abs(x.points)>=1e-6).sort((x,y)=>Math.abs(y.points)-Math.abs(x.points));
    return {name:goals[m-1]??null,baseline:baseline/count,value,ranked,count}
  });
  return {metrics:metrics.filter(Boolean),probes:unknown.length}
}

// Every edit that changes eligibility, scoring or the workbook replaces
// war.ranked. The ribbon and the full report share one in-flight analysis.
const cache=new WeakMap();
export function explain(plan,war){
  const ranked=war.ranked;
  if(!cache.has(ranked))cache.set(ranked,new WeakMap());
  const requests=cache.get(ranked);
  if(requests.has(plan))return requests.get(plan);
  const task=(async()=>{
    const others=ranked.filter(x=>x.key!==plan.key&&Number.isFinite(x.hit));
    const gold=others.filter(x=>x.side==='gold'&&x.method==='draw');
    const pool=gold.length?gold:others;
    if(!pool.length||!Number.isFinite(plan.hit))return null;
    // The pool is score-sorted. Draw across its full distribution so a
    // small sample does not accidentally consist entirely of top performers.
    const size=Math.min(pool.length,12,Math.max(2,Math.floor(120/plan.row.length)));
    const rng=seeded(97173);
    const refs=Array.from({length:size},(_,i)=>pool[Math.floor((i+rng())*pool.length/size)]);
    const names=Object.keys(plan.hitDetail);
    const current=()=>war.ranked===ranked;
    const result=await decompose(plan,refs,names.length>1?names:[],async rows=>{
      const predictions=await predictAll(rows);
      return current()?scoreCandidates(rows,predictions):[]
    },current);
    if(!result||!current())return null;
    return {...result,refs:refs.length,house:gold.length?'Chaos':'eligible',ranked}
  })();
  requests.set(plan,task);
  task.catch(()=>requests.delete(plan));
  return task
}
