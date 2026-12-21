// A column can forecast an outcome without being equipable. This is an
// Armory annotation, stored alongside existing column preferences. It
// neither alters the feature matrix nor writes to a candidate domain.
export function useOf(c){
  if(!c||c.role!=='input'||c.armoryUse==='observed')return 'observed';
  if(c.presence==='empty')return 'fixed';
  const n=c.kind==='category'
    ?new Set((c.classes||[]).filter(v=>String(v)!=='')).size
    :c.ranges?.some(([a,b])=>a!==b)?2:new Set((c.ranges||[]).map(([a])=>a)).size;
  return n+(c.presence==='optional'?1:0)>1?'choose':'fixed';
}
export const useLabel=c=>({choose:'Choose',observed:'Observed',fixed:'Fixed'})[useOf(c)];
export const shareText=x=>x==null?'—':x===0?'0%':x<.005?'<1%':x>.995&&x<1?'>99%':Math.round(x*100)+'%';

// First screen weak effects, then normalize within each usable goal.
// Each column contributes one equal vote. No sorting touches the workbook.
export function combineEvidence(columns,records){
  const usage=columns.map(useOf);
  const splits=[];
  for(const r of records){
    if(!r?.entries)continue;
    const byName=new Map(r.entries.map(e=>[e.name,e]));
    const weights=columns.map((c,i)=>{
      const e=byName.get(c.name);
      return usage[i]==='choose'&&e?.reliable&&Number.isFinite(e.value)&&e.value>0?e.value:0;
    });
    const sum=weights.reduce((a,b)=>a+b,0);
    if(sum>0)splits.push({record:r,shares:weights.map(v=>v/sum)});
  }
  const entries=columns.map((c,i)=>{
    const average=splits.length?splits.reduce((s,x)=>s+x.shares[i],0)/splits.length:null;
    const reason=usage[i]==='observed'?'Observed context':usage[i]==='fixed'?'Fixed input':
      average>0?'':records.some(r=>r?.entries)?'No clear signal':'No evidence';
    return {name:c.name,usage:usage[i],average:usage[i]==='choose'?average:null,rank:null,reason};
  });
  const ordered=entries.filter(r=>!r.reason).sort((a,b)=>b.average-a.average);
  const close=(a,b)=>b&&Math.abs(a.average-b.average)<=Math.max(.005,.1*Math.max(a.average,b.average));
  ordered.forEach((r,i)=>{
    if(close(r,ordered[i-1])||close(r,ordered[i+1]))r.reason='Too close to call';
    else r.rank=i+1;
  });
  return {entries,splits};
}
