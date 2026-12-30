import {useOf} from '../brushwork/choice.js';

// Category labels are identities, including "0". A numeric allocation is
// switched off by zero or absence. Missing and zero remain distinct in the
// workbook, model, constraints and exact-value comparison.
const empty=v=>v==null||v==='';
function value(c,v){
  return empty(v)?null:c.kind==='category'?String(v):Number(v)
}
function active(c,v){
  const x=value(c,v);
  return c.kind==='category'?x:x!==null&&x!==0
}

// war.ranked is already eligible, exact-row distinct, best-first and
// tie-broken by knight number. Its first member wins each group, including
// ties. Never sort or filter the backing pool from this view.
export function groupChoices(ranked,columns){
  const choices=columns.filter(c=>useOf(c)==='choose');
  const groups=new Map(),members=new Map(),leaders=[];
  const varied=new Set();
  let first;
  for(const a of ranked){
    const pattern=choices.map(c=>active(c,a.inputs[c.name]));
    const key=JSON.stringify(pattern);
    let group=groups.get(key);
    if(!group){
      first??=pattern;
      pattern.forEach((x,i)=>{if(x!==first[i])varied.add(i)});
      group={best:a,pattern,count:0};
      groups.set(key,group);leaders.push(a)
    }
    group.count++;members.set(a,group)
  }
  const axes=choices.map((column,i)=>({column,i})).filter(({i})=>varied.has(i));
  function distance(a,b){
    const left=members.get(a).pattern,right=members.get(b).pattern;
    let count=0;
    for(const {i} of axes)if(left[i]!==right[i])count++;
    return count
  }
  function farthest(a){
    let best=null,max=0;
    for(const b of leaders){
      const d=distance(a,b);
      if(d>max){best=b;max=d}
      if(max===axes.length)break
    }
    return best
  }
  return {leaders,axes,distance,farthest,group:a=>members.get(a)}
}

// Changes are expressed from the other knight to the chosen knight.
// Keep observed differences visible, but out of both grouping and distance.
export function tradeoffs(chosen,other,columns,goals){
  const switches=[],amounts=[],context=[],targets=[];
  for(const c of columns){
    const a=value(c,chosen.inputs[c.name]),b=value(c,other.inputs[c.name]);
    if(a===b)continue;
    if(useOf(c)!=='choose')context.push(c);
    else if(active(c,a)!==active(c,b))switches.push(c);
    else amounts.push(c)
  }
  let gain=null,cost=null;
  for(const c of goals){
    const a=chosen.hitDetail?.[c.name],b=other.hitDetail?.[c.name];
    if(a===undefined&&b===undefined)continue;
    const change=Number.isFinite(a)&&Number.isFinite(b)?100*(a-b):null;
    const goal={column:c,change};
    targets.push(goal);
    if(change>(gain?.change??0))gain=goal;
    if(change<(cost?.change??0))cost=goal
  }
  return {switches,amounts,context,targets,gain,cost}
}
