import {h,bus} from '../brushwork/util.js';
import {chancerySeal} from '../brushwork/chancery.js';
import {goal,goals,selectGoal,targetName,readGear} from '../brushwork/assessment.js?v=concord';
import {useOf,useLabel,shareText} from '../brushwork/choice.js';

// Independent of the champion's purchased equipment and of plan-specific effects.
const heavy=[['gear/plate-0','Vigil Plate'],['gear/weapon-0','Dawnblade'],['gear/helm-0','Helm of the Vigil']];
const relics=[['relics/ring','Ring of the Keep'],['relics/chalice','Silver chalice'],['relics/lion','Lion at the ford'],
  ['relics/guest','Bone charm'],['relics/pyx','Ash vessel'],['gear/seal','Wax seal'],['relics/seed','Prayer bead'],
  ['relics/king','Ivory king'],['relics/crozier','Crooked saint'],['gear/coin','Gold coin'],['relics/census','Reliquary'],['relics/reckoner','Astrolabe']];
export const painting=rank=>rank>0?(heavy[rank-1]||relics[(rank-4)%relics.length]):null;
const lossLabel=v=>Number.isFinite(v)?(Math.abs(v)<.0005?'≈0':(v>0?'+':'')+v.toFixed(3).replace('-','−')):'—';
const slots=new WeakMap();
const countText=data=>data.busy?'Checking goals…':data.usable?'Gear · '+data.usable+(data.usable===1?' goal':' goals'):'Gear · unranked';
const short=(r,data)=>data.busy?'Testing':r?.reason==='Too close to call'?'Tied':r?.reason==='No clear signal'?'Weak':'Unranked';
function paint(node,data){
  const c=slots.get(node),usage=useOf(c),choice=usage==='choose';
  const rec=data.entries?.find(r=>r.name===c.name);
  // Even during a target edit or pending check, context never has an equipment slot.
  const rank=choice?rec?.rank:null,art=painting(rank);
  const current=goal(),name=useLabel(c);
  const equipment=art?'Rank '+rank+' · '+art[1]+' · '+shareText(rec.average)+' overall':
    choice?short(rec,data):'Forecast context · no gear';
  const part=rec?.share;
  const hint=current?targetName(current):'No goal';
  const evidence=choice?(part==null?'No measured share':shareText(part)+' of choice influence'):
    rec?.value!=null?'Forecast error change '+lossLabel(rec.value)+' Brier':'Context only';
  const label=name+' · '+equipment+' · '+hint+' · '+evidence;
  node.title=label;node.setAttribute('aria-label',label);node.dataset.usage=usage;
  node.classList.toggle('slotArt',choice);node.classList.toggle('contextSign',!choice);
  const b=node.closest('.item');
  if(b){
    const limits=b.querySelector('.limits')?.textContent||'';
    b.title=c.name+' · '+label;
    b.setAttribute('aria-label',c.name+' · '+label+' · '+limits+' · column '+b.querySelector('.letter').textContent);
    b.dataset.usage=usage;
    b.querySelector('.useWord').textContent=name;
    const badge=b.querySelector('.slotRank');
    badge.classList.toggle('earned',!!rank);
    badge.textContent=!choice?'Context':rank?shareText(part):short(rec,data);
    badge.title=evidence;
    b.style.setProperty('--share',choice&&rank&&part!=null?part*100+'%':'0%');
  }
  const detail=node.closest('.nameRow')?.querySelector('.rankDetail');
  if(detail){
    detail.textContent=equipment;
    const heading=detail.closest('.nameRow').querySelector('.label');
    if(heading)heading.textContent=name+' · column '+document.querySelectorAll('#rows .chosen .letter')[0]?.textContent;
  }
  const key=usage+'/'+(rank||0);
  if(node.dataset.rendered===key)return;
  node.dataset.rendered=key;
  node.dataset.rank=rank||'';
  node.dataset.tier=rank?(rank<=3?'major':'relic'):choice?'neutral':'context';
  node.replaceChildren(art?
    [h('img.sprite.stillLife',{src:'crown/oils/'+art[0]+'.webp',alt:'',draggable:false}),h('span.kitNumber',{'aria-hidden':'true'},String(rank))]:
    chancerySeal(choice?'choose':'observed',choice?24:31));
}
export function inputArt(c){
  const node=h('span.inputArt',{role:'img'});
  slots.set(node,c);
  return node;
}
export function refreshGear(){
  const data=readGear();
  for(const node of document.querySelectorAll('#inventory .inputArt,#inspect .inputArt'))paint(node,data);
  const picker=document.querySelector('.gearControl select');
  if(picker&&picker.selectedIndex!==goals().indexOf(goal()))picker.selectedIndex=goals().indexOf(goal());
  const progress=document.querySelector('.gearControl .openRanks');
  const key=document.querySelector('.kitScope');
  if(key)key.textContent=countText(data);
  if(progress){
    progress.textContent='Influence ›';
    progress.setAttribute('aria-label',data.busy?'Input influence · measuring '+(data.progress||''):'Input influence');
  }
}
bus.on('influence',refreshGear);

function picker(){
  const list=goals();
  return h('select.goalLens',{'aria-label':'Goal for input influence',on:{change:e=>selectGoal(list[e.target.selectedIndex])}},
    list.map(o=>h('option',{selected:goal()===o},targetName(o))));
}
export function gearControl({show,setup}){
  if(!goal())return h('button.gearControl.emptyGoal',{on:{click:setup}},'Set a goal to measure influence ›');
  return h('div.gearControl',h('label',h('span','Goal'),picker()),
    h('button.openRanks',{on:{click:show}},'Influence ›'),
    h('div.readGear',h('span.kitScope'),h('span','Selected goal share')));
}
function legend(){
  return h('div.rankKey',[[1,'1 · Plate'],[2,'2 · Blade'],[3,'3 · Helm'],[4,'4+ · Relics']].map(([i,label])=>
    h('span',h('span.legendOil',(i===4?[6,5,4]:[i]).map(n=>h('img',{src:'crown/oils/'+painting(n)[0]+'.webp',alt:''}))),label)));
}
export function showInfluence(modal,models,columns,pretty){
  const list=goals();
  const menu=picker(),pane=h('div.influencePage');
  const report=h('button.btn.openFit',{on:{click:()=>models({outcome:goal()})}},'Model performance');
  const m=modal({role:'influenceModal',kicker:'The Armory · Goal test',title:'Input influence',gem:'✦',instant:false,
    body:h('div.rankBody',h('label.rankPick','Goal',menu),pane,legend(),
      h('p.rankSummary','Gear averages choice shares equally across usable goals. Switching goals changes the share you see. Observed context can help a forecast but never earns gear.'),
      h('details.scoreDetail',h('summary',{tabIndex:0},'How gear is assigned'),
        h('p','We shuffle each input five times on up to 64 held-out rows, moving its blank indicators and linked fields with it. We compare the error in predicting whether each row met this target.'),
        h('p','The error column shows the mean change in Brier score, the squared difference between the estimated chance and the actual hit (1) or miss (0). Larger increases mean the test model relied more on that input.'),
        h('p','We need at least 16 rows, four hits and four misses. The model must beat the training hit rate by more than 0.005. Each ranked increase must exceed 0.005 and one standard error across rows, and be positive in at least four shuffles.'),
        h('p','For each goal, we divide each reliable Choose increase by their sum. A weak increase counts as zero. Goals without a reliable choice or a fitted target are skipped. An average gap within 10% of the larger share or half a percentage point is a tie. Tied places stay open.'),
        h('p','One random split gives a rough ordering. Related inputs can mask one another, and shuffling can create unrealistic combinations. Influence does not establish cause.'))),
    foot:[report]});
  function draw(){
    if(!m.box.isConnected)return;
    const o=goal(),d=readGear(o);
    report.disabled=o?.role!=='output';
    menu.selectedIndex=list.indexOf(o);
    const sample=d.n!=null?d.n+' held out · '+d.yes+' hits · '+(d.n-d.yes)+' misses':'';
    if(!d.entries){
      pane.replaceChildren(h('div.fitNotice',{role:'status'},h('p',d.reason||'Checking all goals… '+(d.progress||''))));
      return;
    }
    const rows=columns.map(c=>{
      const rec=d.entries.find(r=>r.name===c.name);
      const rank=rec?.rank;
      const art=inputArt(c),choice=useOf(c)==='choose';
      const row=h('div.rankLine',art,h('div',h('b',pretty(c)),
        h('small',!choice?useLabel(c)+' · no gear':rank?'Choose · '+shareText(rec.average)+' overall':rec?.reason||'Unranked')),
        h('div.goalNumber',shareText(rec?.share)),
        h('div.lossNumber',lossLabel(rec?.value)));
      paint(art,d);return row;
    });
    pane.replaceChildren(h('div.rankLead',h('span',sample),h('span',countText(d))),
      d.reason?h('p.fitCaution',d.reason):null,
      h('div.rankColumns',h('span','Input'),h('span','Share'),h('span','Δ Brier')),rows);
  }
  const off=bus.on('influence',draw);
  const obs=new MutationObserver(()=>{if(!m.box.isConnected){off();obs.disconnect()}});
  obs.observe(document.body,{childList:true});
  draw();
}
