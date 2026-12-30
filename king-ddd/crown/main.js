import {monitor} from '../brushwork/assessment.js?v=concord';
import {groupChoices,tradeoffs} from './mixes.js';
import {useOf,useLabel} from '../brushwork/choice.js';
import {gearControl,inputArt,refreshGear,showInfluence} from './loadout.js?v=concord';
import {chanceryLegend,chanceryHeading,chancerySeal} from '../brushwork/chancery.js';
import { $, h, bus, fmt,clamp,download,colName,prefersReducedMotion } from '../brushwork/util.js';
import {state,inputs,outputs,merits,col,bandText,describeGroup,touch,LIMITS} from '../brushwork/model.js';
import {grid} from '../brushwork/grid.js?v=chancery';
import {boot,sheetConfig,otherSheets,openBytes,questPreset,modal,toast,columnModal,groupModal,addGroup,meritModal,bandEditor,oracleModal} from '../brushwork/studio.js?v=concord';
import {war,changed,resetBook,restart,pause,checkpoint} from './march.js?v=assay';
import * as vault from './vault.js?v=sealwright';
import {icon,insignia,frame} from './icons.js';
import {fit,fittingScale} from './fitting.js?v=measure';
import {passage,rotation as measureTicks} from './measure.js';
import {fittingSample,loadPoses,turnPose,turnZoom} from './measure-pose.js';
import {skeleton} from './pose.js?v=measure';
import {seal,house,origin,scoreText,comparison,effigy} from './honors.js?v=measure';
import {explain} from './contributions.js?v=assay';
import {illuminate} from './colors.js?v=measure';
import * as sound from './bells.js';
import {threshold,herald,hush,shake,count,embers} from './veil.js?v=elector';

const king=$('#king'),room=()=>king.dataset.screen,world=$('#field');
let hadHorde=false,announced=false,refitting=false;
let screen='arm',tab=0,selected='',shown='',status='Opening',bookID,revision,lastGold=null,activeFile=false;
let saveAlarm,changing=false,dirty=false,commit=Promise.resolve(),loadEpoch=0;
let previousAlive=null,previousDrawn=0,previousGen=-1,wordTimer,lastChime=0,hadError=false,entered=false,battleRule='';
let fallFrom=0,fallNet=0;
let speed=1;
const armor={helm:0,plate:0,weapon:0};
const defaults={fall:'I cast {n} from my ranks.',rise:'By my word, {n} rise again.',finish:'Let the finest stand before me.',start:'I summon the Ashen Host.'};
const script={...defaults};
const art=illuminate(world,war,room,armor,(event,o)=>{
 if(event==='clash')sound.sfx('clash',o);
 if(event==='thunder'){sound.sfx('thunder',{gain:.9});shake(.15)}
});
const prices=[[0,75,115],[0,85,125],[0,90,140]];
const kit=['helm','plate','weapon'];
const titles={helm:['Helm of the Vigil','Winter Antlers','Ash Crown'],plate:['Vigil Plate','Dusk Mail','Thorn Plate'],weapon:['Dawnblade','Saint’s Bell','Cinderfang']};
const groups=['Inputs','Groups','Goals','Formulas'];
const numerals=['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];
const roman=n=>numerals[n]||String(n);
// The progress counter can include unchanged outcomes during a partial refit.
monitor(()=>war.trained>0 && war.phase!=='Training locally');
const symbol=(n,cls='')=>h('span.glyph',{html:icon(n,cls),'aria-hidden':'true'});
const txt=(s,k)=>h('div.'+k,s);
// Sounds are played by one delegated listener. `sfx` names a different one, or 'none'.
function btn(title,action,cls='',ic,label,sfx){
 const b=h('button',{type:'button',class:cls,on:{click:action}},ic?symbol(ic):null,title);
 if(label){b.setAttribute('aria-label',label);b.title=label}
 if(sfx)b.dataset.sfx=sfx;
 return b
}
const marginMark=name=>h('img.marginMark',{src:'crown/oils/passage/'+name+'-small.webp',alt:'',width:23,height:23,draggable:false});
const warPlate=()=>h('a.warPlate',{href:'journal/#war-table',target:'_blank',rel:'noopener','aria-label':'The Needle’s Eye · Open field journal in a new tab'},
  h('img',{src:'crown/oils/passage/needles-eye-table.webp',alt:'',width:720,height:504,decoding:'async'}),
  h('span','The Needle’s Eye',h('i',{'aria-hidden':'true'},'↗')));
const jewelry=()=>h('span.corners',{html:frame.repeat(4),'aria-hidden':'true'});
const panel=(...k)=>h('div.inside',jewelry(),...k);
const glyph=(type,i=armor[type]||0)=>h('img.sprite.stillLife',{src:art.icon(type,i),alt:'',draggable:false});
const roleName={input:'Input',output:'Outcome',ignore:'Ignore',merit:'Formula',id:'Label'};
const clean=s=>String(s||'').replaceAll('_',' ').replace(/^[a-z]/,t=>t.toUpperCase());
const pretty=c=>['search_spend_k','social_spend_k','tv_spend_k','email_spend_k','delivery_cost_k'].includes(c.name)?clean(c.name.slice(0,-2)).replace('Tv ','TV '):c.name==='csat'?'CSAT':c.name==='store_id'?'Store ID':clean(c.name);
const units=c=>/^(search_spend|social_spend|tv_spend|email_spend|delivery_cost)_k$/.test(c.name)?'$ thousands':c.kind==='number'?'Numeric':'Categorical';
const goalText=(c,format=fmt)=>c.kind==='number'?c.goal?bandText(c.goal,format):'No target':c.desiredClass||'No target';
const letter=c=>colName(c.idx+state.table.origin[1]);
const choices=c=>c.lookup&&state.lookups[c.name]?(c.lookup.table||[]).slice(1).map(r=>r[c.lookup.key]):c.stats.cats.map(a=>a[0]);
// An input is restricted once its rule excludes anything the data could offer.
const restricted=c=>c.presence!=='optional'||(c.kind==='number'?!!c.band&&(c.band.mode!=='between'||c.band.lo>c.stats.min||c.band.hi<c.stats.max):c.classes.length<(c.lookup?.table?.length-1||c.stats.cats.length));
function brief(c){
 if(c.role==='output'||c.role==='merit')return goalText(c);
 if(c.presence==='empty')return 'Always blank';
 if(c.kind==='category')return c.classes.length+' of '+choices(c).length+(c.lookup?' keys':' categories');
 return c.band?bandText(c.band,fmt)+(c.name.endsWith('_k')?' k':''):'No values'
}
const options=(picks,initial,on,label)=>h('select.inp',{ 'aria-label':label,on:{change:e=>on(e.target.value)}},picks.map(([v,l])=>h('option',{value:v,selected:String(v)===String(initial)},l)));
const pair=(a,b)=>h('div.pair',a,b);
const label=s=>txt(s,'label');
const small=s=>h('small',s);
const divider=()=>h('div.rule',h('i'));
const note=(s,ic='eye')=>h('div.fine',symbol(ic),h('span',s));
const pct=v=>!Number.isFinite(v)?'—':v>.9995&&v<1?'>99.9%':v>0&&v<.0005?'<0.1%':(v*100).toFixed(1)+'%';
const standing=()=>war.guard.filter(a=>!a.reason).length;
const marching=()=>!!war.guard.length&&!war.error&&!war.paused&&!/complete|Awaiting|conflict|suspended|Choose/.test(war.phase);

// ------------------------------------------------------------------ sound
function syncScene(){
 sound.scene(entered?screen:'title');
 if(room()==='sheet')sound.scene('sheet')
}
function soundState(){
 const b=$('.sound');if(!b)return;
 const on=!sound.prefs.muted;
 b.setAttribute('aria-pressed',String(on));
 b.title=on?'Sound · press M to mute':'Sound is off · press M to enable'
}
async function mute(value=!sound.prefs.muted){
 await sound.setMuted(value);
 if(!value){syncScene();sound.sfx('ok')}
 soundState();
 $('#soundMenu .switch')?.setAttribute('aria-checked',String(!value))
}
function soundMenu(){
 const open=$('#soundMenu');
 if(open){open.remove();return}
 const slider=(name,kind)=>h('label.volume',h('span',name),h('input',{type:'range',min:0,max:100,value:Math.round(sound.prefs[kind]*100),'aria-label':name+' volume','data-sfx':'none',
   on:{input:e=>{sound.setVolume(kind,e.target.value/100);if(kind==='sfx')sound.sfx('select')}}}));
 const power=h('button.switch',{type:'button',role:'switch','aria-checked':String(!sound.prefs.muted),'data-sfx':'none',on:{click:()=>mute()}},h('span','Sound'),h('i'));
 const pop=h('div#soundMenu.popover',{role:'dialog','aria-label':'Sound'},power,slider('Music','music'),slider('Effects','sfx'),
   small('Score, wind and steel are synthesized on this machine. Press M to mute.'));
 $('.global').append(pop);
 const away=e=>{
   if(e.type==='keydown'?e.key!=='Escape':pop.contains(e.target)||e.target.closest('.sound'))return;
   pop.remove();document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',away,true)
 };
 document.addEventListener('pointerdown',away,true);document.addEventListener('keydown',away,true)
}
let closing;
bus.on('reggie',(kind,role)=>{
 clearTimeout(closing);
 if(kind==='modal'){
   hideHonors();
   if(!role?.startsWith('knightReport'))sound.sfx('open')
 }
 if(kind==='modal-closed'){art.release();closing=setTimeout(()=>sound.sfx('close'),40)}
});
bus.on('toast',kind=>sound.sfx(kind==='err'?'error':'ok'));
bus.on('measure',m=>{if(!m.done)sound.sfx('slide',{v:clamp((m.x0+m.x1)/2/innerWidth,0,1)})});
document.addEventListener('click',e=>{
 const b=e.target.closest('button,.tile,.chip,[role=button],[role=radio]');
 if(!b||b.disabled)return;
 const name=b.dataset.sfx||(b.matches('.item,.pickLine,.book,.gearItem,.member,.pip')?'select':b.matches('.viewTab,.category')?'tab':b.matches('.danger')?'remove':'tick');
 if(name!=='none')sound.sfx(name)
},true);
document.addEventListener('pointerover',e=>{
 if(e.pointerType==='touch')return;
 const b=e.target.closest('button,.tile,.chip,.handle');
 if(b&&!b.disabled&&!b.contains(e.relatedTarget))sound.sfx('hover')
},true);
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.type==='range'&&t.dataset.sfx!=='none')sound.sfx('slide',{v:(t.value-t.min)/((t.max-t.min)||1)})
},true);
document.addEventListener('change',e=>{
 if(e.target.tagName==='SELECT'||e.target.type==='checkbox')sound.sfx('toggle',{on:e.target.type!=='checkbox'||e.target.checked})
},true);

// ------------------------------------------------------------------ frame
function itemSet(){
 if(tab===1)return state.groups;
 if(tab===2)return outputs();
 if(tab===3)return merits();
 return inputs().slice().sort((a,b)=>Number(a.kind==='category')-Number(b.kind==='category'));
}
function current(){
 const list=itemSet();
 const c=list.find(q=>q.name===selected)||list[0];selected=c?.name||'';return c
}
function selectTab(i,c){
 tab=i;selected=c?.name||'';king.classList.remove('mobile-detail');render(true);
}
function editColumn(c){
 if(c.role==='merit')meritModal(c);
 else columnModal(c)
}
function allColumns(){
 modal({kicker:'Control panel',title:'Column roles',gem:symbol('sliders'),body:[note('Choose a column to set its role, data type, limits, goal or lookup.','sliders'),
  chanceryLegend(),
  h('div.caution',symbol('war'),h('span','Changing a role or data type retrains the models and restarts the battle.')),
  h('div.pickList',state.cols.filter(c=>c.name).map(c=>btn([h('strong',letter(c)),h('span',c.name),h('em.role-'+c.role,c.role==='input'?useLabel(c):roleName[c.role]),symbol('right')],()=>editColumn(c),'pickLine')))]})
}
function nav(){
 const brand=btn([h('span.banner',{html:insignia}),h('strong','King ',h('b','DDD'))],openLibrary,'royalBrand',null,'Open local library');
 const tabs=h('nav.views',{'aria-label':'Views'},[['arm','Armory','arm'],['battle','Battlefield','sword'],['sheet','Workbook','grid']].map(([v,t,i],n)=>{
   const b=btn([h('span',t),v==='battle'?h('i.live',{'aria-hidden':'true'}):null],()=>switchTo(v),'viewTab v-'+v,i);b.title=t+' · press '+(n+1);return b
 }));
 const speaker=btn(null,soundMenu,'roundBtn sound',null,'Sound');
 speaker.innerHTML='<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9h4l5-5v16l-5-5H3z"/><path class="wave" d="M16 8q4 4 0 8m3-11q7 7 0 14"/><path class="slash" d="m16 9 6 6m0-6-6 6"/></svg>';
 $('#mast').replaceChildren(brand,tabs,h('div.global',speaker,btn(h('b','?'),help,'roundBtn',null,'How to play')));
 soundState()
}
function switchTo(v){
 if(room()==='sheet')try{grid.commitEdit()}catch{}
 const was=room();
 if(v!=='sheet')screen=v;
 king.dataset.screen=v;
 $('#sheet').inert=v!=='sheet';
 king.classList.remove('mobile-detail');
 art.calm();spot();
 if(v!==was){
   syncScene();
   // The battle never stops for a change of room: the old view dissolves into
   // the new one and both armies are found where the fighting has taken them.
   if(was!=='sheet'&&v!=='sheet')dissolve();
   king.classList.add('arrive','swap');
   hush();hideHonors()
 }
 if(v==='sheet')bus.emit('sheet:visible');
 render(true,true);
 if(v==='battle'&&was!==v&&war.complete)coronation(war.ranked[0])
}
// Carry the outgoing canvas over the first frames of the new room. Leave
// the UI and live pointer surface independent of this short crossfade.
function dissolve(){
 if(prefersReducedMotion())return;
 const src=$('#field'),ghost=h('canvas.ghost',{width:src.width,height:src.height,'aria-hidden':'true'});
 try{ghost.getContext('2d').drawImage(src,0,0)}catch{return}
 src.parentElement.querySelector('.ghost')?.remove();src.after(ghost);
 const done=()=>ghost.remove();
 ghost.animate([{opacity:1},{opacity:0}],{duration:175,easing:'cubic-bezier(.4,0,.2,1)'}).finished.then(done,done)
}
function sheetNav(){
 const table=h('select#tableSheet.inp',{'aria-label':'Training sheet'});
 $('#sheetbar').replaceChildren(btn('Open',importFile,'plain','file'),btn('Export',exportFile,'plain','grid'),
   h('label.tablePicker','Training sheet',table),
   btn('Roles',allColumns,'plain','sliders'),btn('Group',addGroup,'plain','plus'),btn('Formula',()=>meritModal(),'plain','spell'),
   btn('Models',oracleModal,'plain','rune'),btn('Plans',leaderboard,'plain','flag'))
}

// ------------------------------------------------------------------ armory
// A small strip that shows where a rule sits inside the observed data.
function meter(c){
 if(c.kind==='category'){
   if(c.role!=='input')return null;
   const all=choices(c);
   if(all.length>14)return h('span.reach',h('i',{style:{left:0,width:c.classes.length/Math.max(1,all.length)*100+'%'}}));
   return h('span.reach.marks',all.map(v=>h('i',{class:c.classes.includes(v)?'on':''})))
 }
 const band=c.role==='input'?c.band:c.goal,lo=c.stats.min,hi=c.stats.max;
 if(!band||!(hi>lo))return null;
 const at=v=>clamp((v-lo)/(hi-lo),0,1)*100;
 const a=Math.min(band.lo,band.hi),b=Math.max(band.lo,band.hi);
 const spans=band.mode==='atmost'?[[lo,b]]:band.mode==='atleast'?[[a,hi]]:band.mode==='outside'?[[lo,a],[b,hi]]:[[a,b]];
 return h('span.reach'+(c.role==='input'?'':'.aim'),spans.map(([x,y])=>h('i',{style:{left:at(x)+'%',width:Math.max(2,at(y)-at(x))+'%'}})))
}
let orderScroll=0;
function reflectRule(){
 const c=current(),line=$('#rows .chosen');
 if(!line||!c||tab===1)return inventory();
 const name=line.querySelector('.rowname');
 (name.querySelector('.limits')||name.querySelector('small')).textContent=brief(c);
 const reach=meter(c),old=name.querySelector('.reach');
 if(reach)old?old.replaceWith(reach):name.append(reach);
 else old?.remove();
 line.classList.toggle('tight',tab===0?restricted(c):c.kind==='number'?!!c.goal:!!c.desiredClass);
 setText('.categories .category:nth-child(3) i',war.activeGoals+'/'+(outputs().length+merits().length));
 armRevision=tick
}
function inventory(){
 const list=itemSet(),c=current();
 const tally=[inputs().length,state.groups.length,war.activeGoals+'/'+(outputs().length+merits().length),merits().length];
 const buttons=groups.map((title,i)=>{
   const b=btn([title,h('i',tally[i])],()=>selectTab(i),'category');b.setAttribute('aria-pressed',String(i===tab));return b
 });
 const children=list.map(q=>{
   const n=tab===1?q.name:pretty(q);
   const pic=tab===0?inputArt(q):h('span.slotArt',symbol(['arm','war','target','rune'][tab]));
   const tight=tab===0?restricted(q):tab===1||(q.kind==='number'?!!q.goal:!!q.desiredClass);
   const line=btn([pic,h('span.rowname',h('b',n),tab===0?h('small.inputBrief',h('span.useWord',useLabel(q)),h('span.limits',brief(q))):small(tab===1?describeGroup(q):brief(q)),tab===1?null:meter(q)),
     tab===0?h('span.slotSide',h('span.letter',letter(q)),h('span.slotRank',{'aria-hidden':'true'})):h('span.letter',tab===1?q.columns.length:letter(q))],()=>{
      selected=q.name;king.classList.add('mobile-detail');
      const prev=$('#rows .chosen');
      if(prev!==line){
        prev?.classList.remove('chosen');prev?.setAttribute('aria-pressed','false');
        line.classList.add('chosen');line.setAttribute('aria-pressed','true');detail();
      }
     },'item'+(q===c?' chosen':'')+(tight?' tight':''));
   line.setAttribute('aria-pressed',String(c===q));line.title=n;return line;
 });
 const add=[['Column roles',allColumns,'sliders'],['Create group',addGroup,'plus'],['Set outcomes',allColumns,'plus'],['Forge a formula',()=>meritModal(),'plus']][tab];
 $('#inventory').replaceChildren(jewelry(),h('div.shelfhead',label('Your orders'),h('h1',['The Armory','War Table','War Goals','Spell Forge'][tab])),h('div.categories',{role:'tablist'},buttons),
   tab===0&&list.length?gearControl({show:()=>showInfluence(modal,oracleModal,list,pretty),setup:()=>selectTab(2)}):null,
   h('div#rows',tab===1?warPlate():null,children.length?children:note(['Choose controllable inputs.','Combine inputs to limit their count and total.','Choose at least one outcome to start predictions.','Build custom scoring formulas from inputs and outcomes.'][tab])),
   btn(add[0],add[1],'newItem',add[2]));
 if(tab===0)refreshGear();
 const rows=$('#rows');
 rows.onscroll=()=>{if(rows.isConnected)orderScroll=rows.scrollTop};
 if(orderScroll)rows.scrollTop=orderScroll;
}
function categoryBox(c,target=false){
 return h('div.chips',choices(c).map(v=>{
    const b=btn(v,()=>{
      if(target){c.desiredClass=c.desiredClass===v?null:v;touch('goal');detail()}
      else{c.classes=c.classes.includes(v)?c.classes.filter(t=>t!==v):[...c.classes,v];b.setAttribute('aria-pressed',String(c.classes.includes(v)));touch('range')}
    },'chip',null,null,'toggle');
    b.setAttribute('aria-pressed',String(target?c.desiredClass===v:c.classes.includes(v)));return b
 }))
}
function rangeControl(c,tiny=false,chooser){
 const isInput=c.role==='input';
 const band=isInput?c.band:c.goal;
 const change=()=>touch(isInput?'range':'goal');
 if(!band)return note('No numeric range is defined.');
 if(tiny){
   // The whole observed span is the track, the lit stretch is what the order allows.
   const low=Math.min(c.stats.min??0,band.lo),high=Math.max(c.stats.max??1,band.hi),span=high-low||1;
   const ends=band.mode==='atmost'?['hi']:band.mode==='atleast'?['lo']:['lo','hi'];
   const box=h('div.liveBand',{'data-mode':band.mode}),tags={};
   const paint=()=>{
     const at=k=>(band[k]-low)/span*100;
     box.style.setProperty('--a',(ends.includes('lo')?at('lo'):0)+'%');box.style.setProperty('--b',(ends.includes('hi')?at('hi'):100)+'%');
     for(const k of ends){tags[k].textContent=fmt(band[k]);tags[k].style.left=at(k)+'%'}
   };
   const bars=ends.map(k=>h('input.liveBar',{type:'range',min:low,max:high,step:'any',value:band[k],'aria-label':c.name+(k==='lo'?' lower':' upper')+' limit',
     on:{input:e=>{
       let v=+Number(e.target.value).toPrecision(4);
       if(ends.length===2){v=k==='lo'?Math.min(v,band.hi):Math.max(v,band.lo);e.target.value=v}
       band[k]=v;
       if(band.mode==='atmost')band.lo=Math.min(band.lo,v);
       if(band.mode==='atleast')band.hi=Math.max(band.hi,v);
       paint();change()
     }}}));
   for(const k of ends)tags[k]=h('output.'+k);
   box.append(h('i.fill'),...bars,...ends.map(k=>tags[k]));paint();
   return h('div.liveOrder',chooser||h('b',pretty(c)),box)
 }
 return bandEditor(c,band,change)
}
function loosen(c){
 if(c.kind==='number'&&c.band)Object.assign(c.band,{mode:'between',lo:c.stats.min,hi:c.stats.max});
 if(c.kind==='category')c.classes=choices(c).slice();
 c.presence='optional';touch('range');detail()
}
function detail(){
 const c=current(),root=$('#inspect');
 const back=btn('All orders',()=>king.classList.remove('mobile-detail'),'back','right');
 const fresh=shown!==tab+':'+selected;shown=tab+':'+selected;
 const show=(...parts)=>{root.replaceChildren(panel(...parts));if(fresh)root.firstChild.classList.add('fresh')};
 if(!c){
   const text=['Set roles for your columns','No groups yet','No outcomes yet','No formulas yet'][tab];
   show(back,h('h2',text),note('Use the panel on the left to add one.'));return
 }
 if(tab===1){
   const counts=c.counts.slice().sort((a,b)=>a-b).join(' · ');
   show(back,h('div.nameRow',h('span.slotArt',symbol('war')),h('div',label('Group constraint'),h('h2',c.name),small(c.columns.length+' inputs bound together'))),divider(),
     h('div.factGrid',h('div',label('Allowed counts'),h('div.monoValue',counts||'None')),h('div',label('Sum of filled inputs'),h('div.monoValue',c.sum?c.sum.map(x=>fmt(x)).join(' – '):'Unlimited'))),
     note('Only filled inputs count. Zero is a value.'),
     label('Members'),h('div.chips',c.columns.map(x=>btn(x,()=>selectTab(0,col(x)),'chip'))),
     divider(),btn('Edit group',()=>groupModal(c),'goldBtn','war'));
   return
 }
 const head=h('div.nameRow',c.role==='input'?inputArt(c):h('span.slotArt',symbol(c.role==='merit'?'rune':'target')),
  h('div',label((c.role==='input'?useLabel(c):roleName[c.role])+'  ·  column '+letter(c)),h('h2',pretty(c)),small(units(c)),c.role==='input'?h('small.rankDetail'):null));
 const tools=h('span.tools',c.role==='input'&&restricted(c)?btn('Reset',()=>loosen(c),'linker','reset',null,'remove'):null,btn('Configure',()=>editColumn(c),'linker','sliders'));
 const parts=[back,head,divider(),pair(h('b',c.role==='input'?'Allowed values':'Target'),tools)];
 if(c.role==='merit')parts.push(h('code.form',c.formula));
 if(c.role==='input'){
   parts.push(c.kind==='number'?rangeControl(c):categoryBox(c),
     pair(h('b','Blank cells'),options([['optional','Allowed'],['required','Forbidden'],['empty','Required']],c.presence,v=>{c.presence=v;touch('presence')},'Blank cells')),
     h('div.passRate#impact'));
 }else {
   if(c.kind==='number'){
     parts.push(c.goal?rangeControl(c):note('Reported for every plan. Add a target to include it in the ranking.'),
      btn(c.goal?'Remove target':'Add target',()=>{
        c.goal=c.goal?null:{mode:'atleast',lo:c.stats.median??0,hi:c.stats.max??1};touch('goal');detail()
      },'plain',c.goal?'minus':'plus',null,c.goal?'remove':'toggle'))
   }else parts.push(categoryBox(c,true));
   parts.push(h('div.passRate#impact'));
 }
 parts.push(divider(),btn('Inspect plans',leaderboard,'goldBtn','flag'));
 show(...parts);if(c.role==='input')refreshGear();impact()
}
const lastImpact=new WeakMap();
function impact(){
 const el=$('#impact');if(!el||room()!=='arm')return;
 const c=current();if(!c||tab===1)return;
 const bar=(share,text)=>el.replaceChildren(h('span.share',h('i',{style:{width:clamp(share,0,1)*100+'%'}})),h('span',text));
 if(c.role!=='input'){
   const best=war.ranked[0]?.hitDetail[c.name];
   if(best!=null)bar(best,'Best plan has a '+pct(best)+' chance to meet this goal.');
   else el.replaceChildren(h('span','No goal probability yet.'));
   return
 }
 // A new wave cannot change the historic pass rate. Edits advance tick.
 if(lastImpact.get(el)===tick)return;
 lastImpact.set(el,tick);
 const total=state.table.rows.length;
 let hits=0;
 const accepts=row=>{
    const v=row[c.idx];
    if(v===null||v==='')return c.presence!=='required';
    if(c.presence==='empty')return false;
    if(c.kind==='category')return c.classes.includes(String(v));
    return c.ranges?.some(([a,b])=>v>=a&&v<=b)
 };
 for(const row of state.table.rows)if(accepts(row))hits++;
 bar(hits/Math.max(1,total),hits+' of '+total+' historic rows pass this rule.')
}

// ------------------------------------------------------------------ battlefield
function layers(){
 const eligible=[...inputs(),...outputs(),...merits()].filter(c=>c.kind==='number'&&(c.role==='input'?c.band:c.goal));
 const c=eligible.find(q=>q.name===battleRule)||(eligible.includes(current())?current():eligible[0]);
 const chooser=eligible.length>1?options(eligible.map(q=>[q.name,pretty(q)]),c.name,v=>{battleRule=v;layers()},'Rule to adjust'):null;
 chooser?.classList.add('ruleChoice');
 const halt=btn(war.paused?'Resume':'Pause',()=>{pause();sound.sfx(war.paused?'pause':'resume');layers();update()},'plain halt',null,'Pause or resume · Space','none');
 halt.dataset.paused=String(war.paused);
 // Who is fighting, who holds the crown, and how far the search has run.
 const side=(cls,id)=>btn([
   h('img.heraldry',{src:'crown/oils/'+cls+'-crest.webp',alt:''}),
   h('span.who',h('strong',seal(cls),house[cls]),h('small#'+id+'Sub')),
   h('b.best#'+id+'N')],()=>champion(cls),'side '+cls,null,null,'none');
 $('#combat').replaceChildren(h('div.scoreboard',
   side('gold','host'),
   btn([h('span.waveLine',h('em#generation'),h('span.waves#wavePips')),h('strong#crownName'),h('small#crownSub')],crownAction,'crownPlate',null,null,'none'),
   side('steel','foe'),
   h('div.tug#tug',{'aria-hidden':'true'},h('i'))),
   h('div.battleBar',
     h('div.set.time',h('div',halt,btn(speed+'×',()=>{speed=speed===1?2:speed===2?.5:1;art.speed(speed);layers();update()},'plain pace',null,'Animation speed'))),
     h('div.set.order',c?rangeControl(c,true,chooser):btn('Set limits',()=>switchTo('arm'),'plain','sliders')),
     h('div.set.council',h('div',btn('Plans',()=>leaderboard(),'plain lead','flag',null),
       btn('New host',()=>{restart();sound.sfx('reset');layers();update()},'plain','reset','New host · '+war.waves+' new waves','none')))));
}
const sideBest=cls=>war.leaders[cls];
function champion(cls){const a=sideBest(cls);a?witness(a):leaderboard(!war.ranked.length)}
// The middle plate always offers the next sensible step.
function crownAction(){
 const best=war.ranked[0];
 if(war.error||!war.guard.length)return statusPanel();
 if(!war.activeGoals){armRevision=-1;tab=2;selected='';return switchTo('arm')}
 if(best)witness(best)
}
let armRevision=-1;
function render(rebuild=false,navigating=false){
 if(!state.table)return;
 if(rebuild){
   for(const v of ['arm','sheet','battle'])$('.v-'+v)?.setAttribute('aria-pressed',String(room()===v));
   if(room()==='arm'&&(!navigating||armRevision!==tick)){
     inventory();detail();armRevision=tick
   }
   if(room()==='battle')layers()
 }
 update()
}
function commander(){
 $('#commander').replaceChildren(
   btn(null,words,'quill','edit','Write your decrees','quill'),
   btn([h('span','The Ashen Host'),h('small#muster','Equip the host')],armory,'company',null,'Equip the host'),
   btn([h('span','To battle'),h('small#front')],()=>switchTo('battle'),'goldBtn toBattle','sword','Watch the battle','none'));
}
function footer(){
 $('#foot').replaceChildren(
   btn([glyph('coin'),h('span',label('Treasury'),h('b#gold'),small('Gold'))],treasury,'purse',null,'Treasury'),
   btn([pair(label('Battle pressure'),h('strong#heat')),h('div.mercury',h('i#fire')),h('small#ranks')],pressureHelp,'gauge',null,'Battle pressure'),
   btn([symbol('rune'),h('div',h('b#phase'),h('small#training'))],statusPanel,'engine',null,'Battle orders'),
   btn([h('span#filename'),h('small#saveStatus')],openLibrary,'archive','file','Local library'))
}
function fees(){
 const a=inputs().filter(c=>c.kind==='number'?c.band&&(c.band.mode!=='between'||c.band.lo>c.stats.min||c.band.hi<c.stats.max):c.classes.length<(c.lookup?.table?.length-1||c.stats.cats.length)).length;
 return [
  ['Equipped gear',kit.reduce((v,k,i)=>v+prices[i][armor[k]],0)],
  ['Inputs',inputs().length*5],['Bounds & categories',a*12],
  ['Groups',state.groups.length*15],['Goals',war.activeGoals*25],['Formulas',merits().length*30]
 ]
}
const balance=()=>1000-fees().reduce((s,row)=>s+row[1],0)
function pay(){
 const gold=balance();
 if(lastGold!==null&&gold!==lastGold&&entered){
   const gain=gold-lastGold;sound.sfx('coin',{refund:gain>0,n:Math.min(6,2+Math.round(Math.abs(gain)/25))});
   const b=h('i.delta',{class:gain>0?'refund':''},(gain>0?'+':'')+gain);
   $('.purse').append(b);setTimeout(()=>b.remove(),1160);
   if(!prefersReducedMotion())for(let i=0;i<9;i++){
      const coin=h('i.doubloon');$('.purse').append(coin);
      const x=Math.random()*140-35,y=Math.random()*80+61;
      coin.animate([{opacity:0,transform:'translate(0,0)'},{opacity:1,offset:.33,transform:'translate('+x*.55+'px,-'+y+'px) rotateY(210deg)'},{opacity:0,transform:'translate('+x+'px,25px) rotateY(560deg)'}],{duration:750+i*25,delay:i*29}).finished.then(()=>coin.remove())
   }
 }
 if(gold!==lastGold)count($('#gold'),gold);
 lastGold=gold;
}
function decree(text,n=0){
 const e=$('#edict');
 clearTimeout(wordTimer);
 const line=text.replaceAll('{n}',String(n)).trim();
 if(!line||!entered){e.classList.remove('spoken');return}
 e.replaceChildren(h('i'),h('span',line),h('i'));
 e.classList.add('spoken');
 sound.sfx('decree');
 wordTimer=setTimeout(()=>e.classList.remove('spoken'),2600)
}
function setText(selector,value){
 const el=$(selector);if(el&&el.textContent!==value)el.textContent=value
}
function update(){
 if(award&&(!war.complete||String(war.ranked[0]?.number)!==award.dataset.knight))hideHonors();
 const alive=standing(),battle=room()==='battle';
 if(refitting&&(war.guard.length||war.error||war.phase.startsWith('Choose'))){
   refitting=false;king.classList.remove('refitting');
   if(battle&&$('#herald').classList.contains('silence'))hush()
 }
 const impactPower=state.table?fees()[2][1]/12:0;
 art.orders(impactPower,war.activeGoals,merits().length,state.groups.length);
 // Count revivals even if the field is already full. Fresh proposals
 // deserve their own arrival cue, not the player's resurrection decree.
 const eligible=war.eligible.gold,drawn=war.population.gold;
 if(eligible!==previousAlive&&previousAlive!==null&&war.guard.length&&previousDrawn===drawn){
    const diff=eligible-previousAlive;
    const kind=diff>0?'rise':'fall';
    const then=performance.now();
    if(then-lastChime>220||Math.sign(diff)!==Math.sign(fallNet))fallFrom=previousAlive;
    fallNet=eligible-fallFrom;lastChime=then;
    if(entered){
      sound.sfx(kind,{n:Math.abs(diff)});
      if(diff>0&&!battle)art.pulse('rise');
      if(diff<0)shake(Math.min(1,-diff/45))
    }
    decree(script[kind],Math.abs(fallNet))
 }
 previousAlive=war.guard.length?eligible:null;previousDrawn=drawn;
 if(previousGen!==war.generation&&war.generation>1&&entered&&war.phase!=='Judgment complete'&&room()!=='sheet'){
   // A wave lands whether or not anyone is watching. From the armory it is heard at a distance.
   sound.sfx('wave',battle?{}:{level:.3});
   if(battle){art.pulse('wave');shake(.22)}
   else{const b=$('.toBattle');b?.classList.add('struck');b?.addEventListener('animationend',()=>b.classList.remove('struck'),{once:true})}
 }
 previousGen=war.generation;
 const fielded=war.horde.length>0;
 if(fielded&&!hadHorde){
   // The challengers march in once, when a new host first meets them.
   art.march();
   if(battle&&entered)sound.sfx('march')
 }
 // The first wave often reaches the field while the Armory is still
 // open. Hold its arrival painting for the first visit, once per host.
 if(!fielded)announced=false;
 else if(!announced&&entered&&battle&&!war.paused&&!war.complete&&!war.error&&!$('.gm-root')){
   announced=true;
   herald('The challengers arrive','',{painting:'arrival',hold:2550})
 }
 hadHorde=fielded;
 if(war.error&&!hadError&&entered)sound.sfx('error');
 hadError=!!war.error;
 sound.mood({pressure:war.pressure/100,active:marching(),paused:war.paused});
 const heat=war.pressure>79?'high':war.pressure>45?'mid':'low';
 if(king.dataset.heat!==heat)king.dataset.heat=heat;
 king.classList.toggle('halted',war.paused);
 setText('#heat',war.guard.length?war.pressure+'%':'—');
 $('#fire').style.width=war.pressure+'%';
 setText('#ranks',war.guard.length?alive+' / '+war.guard.length+' standing   ·   '+(war.recruiting&&!war.paused?'Drawing '+war.recruiting:war.drawError?'No recruits':war.total.toLocaleString()+' judged'):'Awaiting the host');
 const help=war.drawError||'Chaos on the field · '+war.total.toLocaleString()+' plans judged';
 if($('#ranks').title!==help)$('#ranks').title=help;
 setText('#phase',war.phase);
 $('.engine').classList.toggle('isError',!!war.error);
 $('.engine').classList.toggle('busy',marching());
 setText('#training',war.error||war.trained+' / '+outputs().length+' models  ·  Best '+pct(war.ranked[0]?.score));
 const muster=$('#muster');
 if(muster)setText('#muster',war.guard.length?alive+' of '+war.guard.length+' standing · '+(eligible>alive?(eligible-alive).toLocaleString()+' in reserve':'Equip the host'):'Equip the host');
 const front=$('#front');
 if(front){
   // The armory always shows how the battle is going without it.
   const done=/complete|Awaiting/.test(war.phase);
   setText('#front',war.error?'Orders in conflict':war.phase==='Training locally'?'Models training':!war.guard.length?'Summoning':war.paused?'Paused at wave '+roman(war.generation):
     done?(war.activeGoals?'Judged · best '+pct(war.ranked[0]?.score):'Awaiting a goal'):'Wave '+roman(Math.max(1,war.generation))+' of '+roman(war.waves)+(war.ranked[0]?.score!=null?' · best '+pct(war.ranked[0].score):''));
   front.parentElement.classList.toggle('raging',marching())
 }
 const badge=$('.v-battle .live');
 if(badge){setText('.v-battle .live',war.guard.length&&!war.error?roman(Math.max(1,Math.min(war.generation,war.waves))):'');badge.classList.toggle('on',marching())}
 if(battle&&$('#hostN')){
  const best=war.ranked[0],goals=war.activeGoals;
  const g=sideBest('gold'),st=sideBest('steel'),lead=goals&&best?best.side:'';
  let d=1;
  if(g&&st)while(d<3&&g.score!==st.score&&scoreText(g.score,d)===scoreText(st.score,d))d++;
  function sideStats(cls,id,top,method){
    const standing=war.eligible[cls],total=war.population[cls];
    const points=goals?scoreText(top?.score,d):String(standing);
    setText('#'+id+'N',points);
    const count=total?standing.toLocaleString()+' / '+total.toLocaleString():'';
    const status=cls==='gold'&&war.recruiting&&!war.paused?' · +'+war.recruiting:'';
    setText('#'+id+'Sub',count+status);
    const el=$('.side.'+cls),title=house[cls]+' · '+method+' · '+(count?count+' eligible · ':'')+(top?'Inspect knight '+top.number:'Inspect plans');
    if(el.title!==title)el.title=title;
    const aria=title+(goals&&top?' · Score '+points:'');
    if(el.getAttribute('aria-label')!==aria)el.setAttribute('aria-label',aria)
  }
  sideStats('gold','host',g,'Random plans within your rules');
  sideStats('steel','foe',st,!goals?'Random draws until you set a goal':st?.method==='draw'?'Scout drawn without a parent':'Evolves high-scoring plans');
  $('.side.gold').classList.toggle('crowned',lead==='gold');$('.side.steel').classList.toggle('crowned',lead==='steel');
  const top=goals?war.ranked.slice(0,war.guard.length||120):[],mine=top.filter(a=>a.side==='gold').length,tug=$('#tug');
  tug.hidden=!top.length;if(top.length)tug.style.setProperty('--gold',(mine/top.length*100).toFixed(1)+'%');
  setText('#generation',war.generation?'Wave '+roman(Math.min(war.generation,war.waves))+' / '+roman(war.waves):'');
  const plate=$('.crownPlate'),training=war.phase==='Training locally';
  const [name,sub,mood]=war.error?['Orders in conflict','','bad']:
    training?['Models training',war.trained+' / '+outputs().length,'wait']:
    !war.guard.length?['Summoning','','wait']:
    war.paused?['Paused','','wait']:
    !goals?['Set a goal','','ask']:
    !best?['No plan survives','','bad']:
    ['Knight '+best.number,war.complete?'Champion':'Leader',lead];
  setText('#crownName',name);setText('#crownSub',sub);
  if(plate.dataset.mood!==mood)plate.dataset.mood=mood;
  plate.title=mood==='ask'?'Set a goal':mood==='gold'||mood==='steel'?'Inspect the best plan':'See the battle orders';
  const pips=$('#wavePips');
  if(pips.childElementCount!==war.waves)pips.replaceChildren(...Array.from({length:war.waves},()=>h('i')));
  [...pips.children].forEach((p,i)=>{
    const name=i<war.generation?'on':i===war.generation&&marching()?'next':'';
    if(p.className!==name)p.className=name
  })
 }
 setText('#filename',state.fileName||'Opening');
 setText('#saveStatus',status);
 if(!entered)gate?.say(war.error||war.phase);
 if(state.table){pay();impact()}
}

// ------------------------------------------------------------------ the field under the pointer
const tip=$('#spot');
let lastTip='';
function spot(s){
 if(!s?.a){tip.classList.remove('show');return}
 const a=s.a;
 const key=[a.number,a.gen,a.score,!!(a===war.ranked[0]&&war.activeGoals)].join('/');
 if(key!==lastTip)tip.replaceChildren(h('b','Knight '+a.number+(a===war.ranked[0]&&war.activeGoals?' · First of the host':'')),
   h('span',house[a.side]+' · '+(a.score==null?'No goals set':scoreText(a.score))),h('em','Wave '+roman(a.gen)+' · Inspect'));
 lastTip=key;
 tip.style.left=clamp(s.left,90,innerWidth-90)+'px';tip.style.top=s.top+'px';tip.classList.add('show')
}
let aim=null;
window.addEventListener('resize',()=>{art.calm();spot();world.style.removeProperty('--px');world.style.removeProperty('--py')});
world.addEventListener('pointermove',e=>{
 if(e.pointerType==='touch')return;
 const first=!aim;aim=e;
 if(first)requestAnimationFrame(()=>{
   if(!aim)return;
   const box=prefersReducedMotion()?null:$('#world').getBoundingClientRect();
   const s=art.spot(aim.clientX,aim.clientY,true);
   world.style.cursor=s?'pointer':'';spot(s);
   if(box){
     world.style.setProperty('--px',((aim.clientX-box.left)/box.width-.5)*-10+'px');
     world.style.setProperty('--py',((aim.clientY-box.top)/box.height-.5)*-6+'px')
   }
   aim=null
 })
});
world.addEventListener('pointerleave',()=>{aim=null;art.calm();spot()});
world.addEventListener('click',e=>{
 const s=art.spot(e.clientX,e.clientY);
 if(s?.a)witness(s.a)
 else if(s?.portrait&&state.table)armory()
});

// ------------------------------------------------------------------ councils
function guide(t,s){return h('div.guide',h('h3',t),h('p',s))}
const line=(t,value)=>h('div.statLine',h('span',t),h('strong',value));
function help(){
 modal({title:'Command the host',kicker:'Field manual',gem:symbol('spell'),instant:false,body:[
  guide('I    Choose what to predict','Start with the campaign here, or open a local workbook from the file name below. Use the first row for headers. In Column roles, choose the inputs you control and at least one outcome. Each outcome gets a local model.'),
  guide('II    Draw the line','Drag either gold handle on a distribution or type exact bounds. Groups can restrict how many inputs are filled and how much they add up to. Tighten rules to see knights fall. Let them back in to raise the same knights.'),
  guide('III    Name your price','Set goals on outcomes or create a formula like [new_customers] - 10 * [delivery_cost_k]. Brackets refer to your columns. Blank values propagate unless you use coalesce([column], 0).'),
  guide('IV    Watch the battle','Chaos draws random plans within your rules. Design evolves the highest scoring plans each wave. Without a goal or eligible parents it draws randomly. The crown follows the best eligible score. An exact tie goes to the earlier draw. Click either crest or a knight to inspect a plan.'),
  guide('The reserves','Each side can field '+war.size+' knights. Tightening a bound rules out plans immediately. Chaos recalls eligible reserves first, then draws fresh plans into empty slots. Loosen the rule and earlier plans can rank again. New host starts over.'),
  guide('Reading the Armory','In Column roles, set an input to Choose for a decision or Observed for forecast context. Gear averages evidence across usable goals. Selecting another goal changes the share shown beside each choice. Plan comparisons explain individual knights separately.'),
  guide('V    Keep your work','Workbook opens GridCraft. Click a column in the strip to edit its rules. Shift-click several inputs to group them. Each training sheet remembers its own rules. Export to take the spreadsheet with you.'),
  h('div.shortcuts',[['1 2 3','Armory, Battlefield, Workbook'],['Space','Pause the battle'],['M','Mute or restore sound'],['?','This manual']].map(([k,v])=>h('div',h('kbd',k),h('span',v)))),
  note('The solver reads up to '+LIMITS.rows.toLocaleString()+' rows and '+LIMITS.cols+' columns. It searches for strong candidates and cannot guarantee a global optimum.'),
  h('div.actions',btn('Open library',openLibrary,'btn','file'),h('a.btn',{href:'journal/',target:'_blank',rel:'noopener'},'Field journal ↗'))
 ]})
}
function treasury(){
 const gold=balance();
 // Only the selected still life is loaded, on opening the ledger.
 const subject=gold>=750?'coffer':gold>250?'purse':gold>0?'measure':'pledge';
 modal({role:'treasury',title:'Treasury',kicker:'The price of command',gem:symbol('coin'),instant:false,
  foot:[btn('Change equipment',armory,'btn','arm')],body:[
   h('div.cashBook',
     h('img',{src:'crown/oils/treasury/'+subject+'.webp',alt:'',width:536,height:536,decoding:'async',draggable:false}),
     line('Starting gold','1,000'),
     h('div.fees',fees().map(([k,v])=>line(k,v?'−'+v:'0'))),
     h('div.statLine.total',h('span','Balance'),h('strong',gold.toLocaleString()))),
   note('Each input costs 5 gold. A restricted input costs 12 more. Groups cost 15, targets 25 and formulas 30. Removing an order refunds its cost.'),
   note('Gold is symbolic. Even a debt leaves every calculation available. Equipment changes the look of the host.','coin')
 ]})
}
function pressureHelp(){
 const live=standing();
 modal({kicker:'Battle pressure',title:war.pressure+'% pressure',gem:symbol('bolt'),instant:false,body:[
   h('div',line('Standing',live),line('Fallen',war.guard.length-live),line('Distinct eligible plans',war.ranked.length),line('Best score',pct(war.ranked[0]?.score))),
   guide('How pressure builds','Pressure follows the original draw so reinforcements cannot hide a tight rule. It is 100% minus the mean goal score. Fallen plans count as zero. With no goals, eligible plans count as one.'),
   guide('How a plan ranks','The score multiplies estimated goal probabilities, assuming independent outcomes. Numeric goals use fitted quantiles. Class goals use the selected class probability. Formula goals pass or fail at the predicted medians.'),
   note('These are estimates. Related outcomes may violate the independence assumption.'),
   btn('Inspect plans',leaderboard,'btn','flag')
 ]})
}
function statusPanel(){
 const s=h('div');
 const draw=()=>s.replaceChildren(line('Status',war.phase),line('Wave',war.generation+' / '+war.waves),line('Plans judged',war.total.toLocaleString()),line('Outcomes fitted',war.trained+' / '+outputs().length),
   war.error?h('div.err-text',war.error):null,
   h('div.trace',war.history.map((a,i)=>h('span',{title:'Wave '+(i+1)+' · '+pct(a),style:{height:Math.max(2,(a||0)*100)+'%'}}))));
 const end=()=>{stop();m.close()};
 const wave=options([2,5,10,20,30].map(v=>[v,v+' waves']),war.waves,v=>{war.waves=+v;schedule()},'Waves');
 const keep=options([.1,.25,.5,.75].map(v=>[v,(v*100)+'%']),war.keep,v=>{war.keep=+v;schedule()},'Parent fraction');
 const m=modal({kicker:'Local optimization',title:'Battle orders',gem:symbol('rune'),instant:false,body:[
   s,pair('Search length',wave),pair('Top fraction kept as parents',keep),
   note('New host starts a fresh search. Each wave tests up to '+war.size+' plans. Changing a bound keeps the current wave.'),
   h('div.actions',btn('Models',oracleModal,'btn','rune'),btn('Roles',allColumns,'btn','sliders'),btn(war.paused?'Resume':'Pause',()=>{pause();sound.sfx(war.paused?'pause':'resume');end();render(true)},'btn',null,null,'none'),btn('New host',()=>{restart();sound.sfx('reset');end();render(true)},'btn','reset',null,'none')),
   btn('Inspect plans',leaderboard,'btn','flag')
 ]});
 const stop=observe(m,draw);draw()
}
function observe(m,fn){
 const off=bus.on('war',fn);
 const ob=new MutationObserver(()=>{if(!m.box.isConnected)stop()});
 const stop=()=>{off();ob.disconnect()};
 ob.observe(document.body,{childList:true});
 return stop
}
function words(){
 const fields=[['start','When the host gathers','hart'],['fall','When knights fall','hound'],
   ['rise','When knights return','swan'],['finish','When judgment ends','owl']];
 modal({role:'bestiary',kicker:'Voice of the sovereign',title:'Your decrees',gem:symbol('edit'),body:[
   note('Write the narration in your own voice. Use {n} for the number of knights. Leave a line empty for silence.','edit'),
   fields.map(([key,title,portrait])=>h('label.decree',
     h('img.decreeBeast',{src:'crown/oils/bestiary/'+portrait+'.webp',alt:'',width:72,height:72,decoding:'async',draggable:'false'}),
     h('span',title),h('input.inp',{value:script[key],maxlength:95,on:{input:e=>{script[key]=e.target.value;schedule()}}}))),
   h('div.actions',btn('Preview',()=>{$('.gm-close').click();setTimeout(()=>decree(script.fall,37),200)},'btn','eye'),
   btn('Restore lines',()=>{Object.assign(script,defaults);schedule();words()},'btn','reset'))
 ]})
}
// The nine painted originals are still the cabinet's first page. The studio
// renders are requested on demand and never change the equipped kit.
function inspectOil(type,index){
 const items=kit.flatMap(t=>titles[t].map((title,i)=>({title,t,i})));
 let page=items.findIndex(item=>item.t===type&&item.i===index),model=false;
 const title=h('h3#paintingTitle',{'aria-live':'polite'}),plate=h('img',{draggable:false}),folio=small('');
 const choose=[btn('Painting',()=>select(false),'studyMode'),btn('Model',()=>select(true),'studyMode')];
 const change=h('span.studySwitch',{role:'group','aria-label':'View artwork'},choose);
 const flip=step=>{
   page=(page+items.length+step)%items.length;
   const item=items[page];
   for(let n=0;n<2;n++)choose[n].setAttribute('aria-pressed',String(n===+model));
   plate.setAttribute('aria-busy','true');
   plate.src=model?new URL('./oils/studio/'+item.t+'-'+item.i+'.webp',import.meta.url).href:art.icon(item.t,item.i);
   plate.alt=item.title+(model?' · Render of the full-detail model':' · Oil painting');
   title.textContent=item.title;
   folio.textContent=(page+1)+' / '+items.length
 };
 const select=value=>{if(model!==value){model=value;flip(0)}};
 plate.onload=()=>plate.removeAttribute('aria-busy');
 plate.onerror=()=>{plate.removeAttribute('aria-busy');if(model){select(false);folio.textContent='Model unavailable'}};
 const box=h('dialog.artView',{'aria-labelledby':'paintingTitle'},
   h('header',change,btn('×',()=>box.close(),'dismiss',null,'Close painting')),plate,
   h('div',btn('‹',()=>flip(-1),'',null,'Previous painting'),h('span',title,folio),btn('›',()=>flip(1),'',null,'Next painting')));
 box.addEventListener('keydown',e=>{
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();flip(e.key==='ArrowLeft'?-1:1)}
 });
 box.addEventListener('click',e=>{if(e.target===box)box.close()});
 box.addEventListener('close',()=>box.remove(),{once:true});
 flip(0);document.body.append(box);box.showModal()
}

function armory(){
 const display=h('div.wardrobe');
 const density=fittingScale();
 const mannequin=h('canvas',{width:208*density,height:164*density,tabIndex:0,'aria-label':'Turn the knight with the arrow keys. Space plays or pauses.'});
 const g=mannequin.getContext('2d');g.scale(density,density);
 let yaw=0,from,rotation,action='watch',running=!prefersReducedMotion(),cycle=0,previous=0,drawn='';
 const duration={watch:5470,march:1120,duel:measureTicks*1000/60,fall:3510};
 let bank;
 loadPoses().then(data=>{
    bank=data;
    if(mannequin.isConnected&&action==='duel')turn(yaw)
 }).catch(()=>{duration.duel=2990});
 const pauseBtn=btn(null,()=>play(!running),'motionToggle');
 const scrub=h('input.motionTime',{type:'range',min:0,max:1000,value:0,'aria-label':'Pose in animation','data-sfx':'none',on:{
    input:e=>{play(false);cycle=+e.target.value/1000;paint()}
 }});
 const types=[['watch','Watch',.18],['march','March',.21],['duel','Clash',.219],['fall','Fall',.145]];
 const modes=types.map(([id,name,still])=>btn(name,()=>{
    action=id;cycle=running?0:still;refresh();turn(yaw)
 },'motionChoice'));
 const preview=h('div.showpiece',label('The Vesper Guard'),mannequin,
    h('div.turn',btn(null,()=>turn(yaw-2),'quill','right','Turn left'),small('Drag to turn'),btn(null,()=>turn(yaw+2),'quill','right','Turn right')),
    h('div.routine',scrub,h('div.moves',{role:'group','aria-label':'Animation'},pauseBtn,modes)));
 function play(value){
    running=value;previous=0;refresh()
 }
 function refresh(){
    for(let i=0;i<modes.length;i++)modes[i].setAttribute('aria-pressed',String(types[i][0]===action));
    pauseBtn.setAttribute('aria-label',pauseBtn.title=running?'Pause animation':'Play animation');
    pauseBtn.dataset.playing=String(running);
    preview.dataset.motion=action
 }
 function paint(){
    let state=action,phase=cycle;
    const cue=action==='duel'&&bank?passage(2,cycle*measureTicks):null;
    if(cue)state='measure';
    else if(action==='duel'){state=cycle<.5?'duel':'guard';phase=cycle*2%1}
    if(action==='fall'){
       state=cycle<.48?'fall':'rise';
       phase=state==='fall'?clamp(cycle/.36,0,1):clamp((cycle-.48)/.49,0,1)
    }
    const samples=action==='watch'?96:action==='march'?40:48;
    const n=cue?cue.clip.start+cue.index:Math.round(phase*samples),src=state+n;
    scrub.value=Math.round(cycle*1000);
    if(drawn===src)return;
    drawn=src;
    const duel=action==='duel'&&!cue,origin=104-(duel?6*Math.cos(yaw*Math.PI/12):0);
    const low=state==='fall'?phase:state==='rise'?1-phase:0;
    const sample=cue?fittingSample(bank,cue):null;
    const view=sample?turnPose(sample,yaw*Math.PI/12,armor):null;
    const rad=view?view.angle:yaw*Math.PI/12;
    const stance=view?[view.bones.footN,view.bones.footF]:
       skeleton({state,phase:n/samples,transfer:state==='watch',gear:armor}).legs.map(l=>l.foot);
    const feet=stance.map(foot=>{
       const h=foot.at(0,-6.2,-4.65),t=foot.at(0,-6.2,11);
       const x=p=>origin+(p[0]*Math.cos(rad)+p[2]*Math.sin(rad))*(view?turnZoom:1);
       return {x:(x(h)+x(t))*.5,w:5+Math.abs(x(h)-x(t))*.47,lift:Math.min(h[1],t[1])}
    });
    fit(armor,state,n,yaw,mannequin,!running,(image,intermediate)=>{
      if(!mannequin.isConnected)return;
      g.clearRect(0,0,208,164);
      g.save();g.translate(origin,153);g.scale(32+24*low,5);
      const umbra=g.createRadialGradient(0,0,0,0,0,1);
      umbra.addColorStop(0,'#07040799');umbra.addColorStop(1,'#08050800');
      g.fillStyle=umbra;g.fillRect(-1,-1,2,2);g.restore();
      for(const f of feet)if(f.lift<1.1){
        g.fillStyle='#100a0bb5';g.beginPath();g.ellipse(f.x,153,f.w,1.24,0,0,Math.PI*2);g.fill()
      }
      g.drawImage(image,duel&&state==='guard'?Math.round(origin-104):0,0,208,164);
      if(!intermediate)mannequin.removeAttribute('aria-busy')
    },false,0,samples,state==='watch',sample)
 }
 function turn(value){
    yaw=(value+24)%24;drawn='';paint()
 }
 function tick(now){
    if(!mannequin.isConnected)return;
    if(previous&&running&&!document.hidden){
       cycle=(cycle+Math.min(75,now-previous)/duration[action])%1;paint()
    }
    previous=now;requestAnimationFrame(tick)
 }
 mannequin.onpointerdown=e=>{from=e.clientX;rotation=yaw;mannequin.setPointerCapture(e.pointerId)};
 mannequin.onpointermove=e=>{if(!mannequin.hasPointerCapture(e.pointerId))return;
    const n=(rotation+Math.round((e.clientX-from)/12)+2400)%24;if(n!==yaw)turn(n)};
 mannequin.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();turn(yaw+(e.key==='ArrowRight'?1:-1))}
    if(e.key===' '){e.preventDefault();play(!running)}
 };
 refresh();
 const draw=()=>display.replaceChildren(h('div.statLine.total',h('span','Treasury'),h('strong',balance().toLocaleString()+' gold')),kit.map((type,k)=>{
   const picks=titles[type].map((title,i)=>{
      const pick=btn([glyph(type,i),h('b',title),small(i===armor[type]?'Equipped':prices[k][i]?prices[k][i]+' gold':'Included')],()=>{
        if(armor[type]===i)return;
        sound.sfx('equip');shake(.3);
        const prev=armor[type],old=display.querySelectorAll('.gearItem')[k*3+prev];
        art.equip({[type]:i});turn(yaw);pay();
        old.setAttribute('aria-pressed','false');pick.setAttribute('aria-pressed','true');
        old.querySelector('small').textContent=prices[k][prev]?prices[k][prev]+' gold':'Included';
        pick.querySelector('small').textContent='Equipped';
        display.querySelector('.total strong').textContent=balance().toLocaleString()+' gold';
        for(const el of king.querySelectorAll('img.stillLife'))if(el.src===art.icon(type,prev))el.src=art.icon(type,i);
        schedule();
      },'gearItem',null,null,'none');
      pick.setAttribute('aria-pressed',String(i===armor[type]));
      pick.style.setProperty('--oil','url("'+art.icon(type,i)+'")');
      return h('div.gearCell',pick,btn('',()=>inspectOil(type,i),'loupe','eye','View painting · '+title))
   });
   return h('div',label(['Helm','Armor','Weapon'][k]),h('div.gearRow',picks))
 }));
 draw();
 modal({role:'equipment',kicker:'The Ashen Host',title:'Equip the army',gem:symbol('arm'),body:[h('div.fitting',preview,display),note('The previous item is refunded immediately. Your choice leaves the scores unchanged.','coin')]});
 turn(0);requestAnimationFrame(tick)
}

function prediction(c,p){
 if(!p)return '—';
 if(c.kind==='number')return fmt(p.median)+'   ('+fmt(p.q05)+' – '+fmt(p.q95)+')';
 const i=p.proba.indexOf(Math.max(...p.proba));return p.labels[i]+' · '+pct(p.proba[i])
}
// The medal and the report use one comparison. Ties, missing goals and
// exclusions get their own treatment. A score is always the model's estimate.
function distinction(a,info){
 const {rank,best,rival,focus,gain,caption}=info;
 if(a.reason)return h('div.verdictLine.down',symbol('cross'),h('span',a.reason));
 if(!Number.isFinite(a.score))return note('Set a goal to rank predictions.','target');
 const rating=h('div.honorScore',
   h('div',label('Goal score'),h('strong',{title:String(a.score*100)+'%'},scoreText(a.score))),
   h('div.advantage',h('b',gain),small(caption)));
 let edge=null;
 if(focus){
   const {name,detail,chance,result,merit}=focus;
   const theirs=rival&&Number.isFinite(focus.rival);
   const other=theirs?(best&&rival.side!==a.side?house[rival.side]:'Knight '+rival.number):'';
   const target=col(name);
   const chanceLabel=x=>merit?(x?'Pass':'Miss'):scoreText(x);
   edge=h('div.goalBreak',
     h('div.edgeTitle',h('span',pretty(target),' ',h('em',detail)),h('strong',result)),
     h('div.measureGold',{'aria-hidden':'true'},h('i',{style:{width:chance*100+'%'}}),
       theirs?h('b',{style:{left:focus.rival*100+'%'}}):null),
     h('div.edgeOdds',h('span',merit?'Formula · ':target.kind==='number'?'Goal chance · ':'Selected class · ',chanceLabel(chance)),
       theirs?h('span',other+' · '+chanceLabel(focus.rival)):null),
     focus.reason?h('div.reasonLine',focus.reason):null)
 }
 return h('div.distinction',rating,rank>=0?h('div.placing',symbol(best?'crown':'flag'),h('span','Rank '+(rank+1).toLocaleString()+' of '+war.ranked.length.toLocaleString())):null,edge)
}
// The report explains one knight. A column sign keeps it separate from held-out ranks.
const effectIcon=c=>h('span.planColumn.'+(useOf(c)==='choose'?'slotArt':'contextSign'),{role:'img','aria-label':useLabel(c)+' · column '+letter(c)},chancerySeal(useOf(c)==='choose'?'choose':'observed',22),h('b',letter(c)));
function pointLabel(v){
 const n=Math.abs(v);
 return (v<0?'−':'+')+(n<.01?'<0.01':Number(n.toFixed(n<1?2:1)))+' pt'
}
function effectValue(c,raw){
 if(raw===''||raw==null)return 'Blank';
 if(c.kind!=='number')return raw;
 return units(c)==='$ thousands'?'$'+fmt(+raw)+'k':fmt(+raw,3)
}
function gearReport(a,best){
 const panel=h('section.winningGear',{'aria-label':'Input contributions'});
 const heading=h('b','This plan’s inputs');
 const body=h('div.impacts',{'aria-live':'polite'},small('Measuring input effects…'));
 const head=h('div.impactHead',heading);
 panel.append(head,body);
 const missing=msg=>body.replaceChildren(small(msg));
 explain(a,war).then(data=>{
   if(!panel.isConnected)return;
   if(!data)return missing('No other eligible plan to compare.');
   if(!data.metrics.length)return missing('No reliable score comparison for these inputs.');
   const features=inputs();
   if(data.metrics.length>1)head.append(options(data.metrics.map((m,i)=>[i,m.name?pretty(col(m.name)):'Goal score']),0,k=>draw(+k),'Explain score or goal'));
   function draw(k,expanded=false){
     const {baseline,value,ranked,count}=data.metrics[k];
     const max=Math.abs(ranked[0]?.points||1);
     const line=({index,points})=>{
       const c=features[index],v=effectValue(c,a.row[index]);
       return h('div.effect.'+(points<0?'cost':'lift'),{title:c.name+' · '+v},
         effectIcon(c),
         h('div.effectDetail',h('div',h('b',pretty(c)),h('span',v)),
          h('div.inkTrack',{'aria-hidden':'true'},h('i',{style:{width:Math.abs(points)/max*100+'%'}}))),
         h('strong',pointLabel(points)))
     };
     const notes=h('p.impactNotes',{hidden:true},'Permutation SHAP estimates how many percentage points each input adds or costs. We swap in this knight’s input values in '+count+' orders, predicting and scoring each step. The bars show effect size. Some combinations can fall outside group rules. Model effects cannot establish causation.');
     const how=btn('How it works',()=>{notes.hidden=!notes.hidden;how.setAttribute('aria-expanded',String(!notes.hidden))},'impactLink');
     how.setAttribute('aria-expanded','false');
     const more=ranked.length>3?btn(expanded?'Show top 3':'All '+ranked.length+' effects',()=>{draw(k,!expanded);body.querySelector('.expandEffects')?.focus({preventScroll:true})},'impactLink expandEffects'):null;
     body.replaceChildren(
       h('div.impactBaseline',h('span',count/2+' '+data.house+(count===2?' plan':' plans')+' · average'),h('b',scoreText(baseline,2)+' → '+scoreText(value,2))),
       ranked.length?ranked.slice(0,expanded?ranked.length:3).map(line):small('No measurable input effects for this score.'),
       h('div.impactFoot',how,more),notes)
   }
   draw(0)
 }).catch(()=>missing('Input effects could not be calculated. The plan score is unchanged.'));
 return panel
}
// Ranks move between waves and the same inputs can come back under a
// different knight number after loading a checkpoint. The row is the plan.
let lastPlan;
const planScope=()=>JSON.stringify([war.seed,state.sheets[state.dataSheet],inputs().map(c=>[c.name,c.kind])]);
function rememberPlan(a){
 if(war.pool[a.number-1]!==a)return;
 lastPlan={scope:planScope(),key:a.key,number:a.number};
 // As with audio preferences, inspection still works without persistent storage.
 vault.bookmark(bookID,lastPlan).catch(()=>{})
}
function lastOpened(){
 if(!lastPlan||!war.pool.length||lastPlan.scope!==planScope())return;
 const exact=war.pool[lastPlan.number-1];
 if(exact?.key===lastPlan.key&&exact.reason)return exact;
 // The ranked list shows one representative per set of inputs.
 return war.ranked.find(a=>a.key===lastPlan.key)||war.pool.find(a=>a.key===lastPlan.key)
}
const swallow=()=>h('img.swallow',{src:'crown/oils/sealwright/swallow.webp',width:32,height:32,alt:'',draggable:false});
let lastFanfare=-Infinity;
function witness(a,fallen=false,grouped=false){
 hideHonors();aim=null;spot();
 const info=comparison(a,war.ranked);
 const portrait=h('aside.portrait.'+a.side);
 const readout=h('div.readoutTop');
 const influence=h('div.influence');
 const models=btn('Model performance',()=>oracleModal({test:true,back:()=>witness(a,fallen,grouped),knight:a.number}),'modelAccess','rune');
 const report=[readout,influence,models,chanceryHeading('predicted','Median and 5th–95th percentiles'),
   h('div',outputs().map(c=>line(c.name,prediction(c,a.preds[c.name]))))];
 for(const c of outputs())if(c.kind==='category'&&a.preds[c.name]){
   const p=a.preds[c.name];report.push(label(c.name+' · class probabilities'),h('div',p.labels.map((s,i)=>line(s,pct(p.proba[i])))))
 }
 if(merits().length)report.push(label('Formula results'),h('div',merits().map(c=>line(c.name,fmt(a.merits[c.name])))));
 if(Object.keys(a.hitDetail).length&&(!info.focus||Object.keys(a.hitDetail).length>1))report.push(label('Goal scores'),h('div',Object.entries(a.hitDetail).map(([n,v])=>line(n+'   '+goalText(col(n)),scoreText(v)))));
 for(const sign of ['choose','observed']){
   const set=inputs().filter(c=>(useOf(c)==='choose')===(sign==='choose'));
   if(set.length)report.push(chanceryHeading(sign,sign==='choose'?'Plan inputs':'Forecast context'),
     h('div',set.map(c=>line(c.name,a.inputs[c.name]===''?'∅':c.kind==='number'?fmt(Number(a.inputs[c.name]),4):a.inputs[c.name]))));
 }
 const m=modal({role:a.reason?'knightReport.fallenReport':'knightReport',kicker:'Field report',title:'Knight '+a.number,gem:seal(a.side),
   instant:false,body:[portrait,h('section.ledger',report)],
   foot:[btn(grouped?'Best per mix':'All plans',()=>leaderboard(fallen,grouped),'btn','flag'),
     !a.reason?btn('Write plan to sheet',()=>inscribe([a]),'btn','grid',null,'none'):null]});
 rememberPlan(a);
 art.spotlight(a);
 const {box}=m;
 box.dataset.knight=a.number;box.dataset.side=a.side;
 let prior,priorTitle;
 function updateReport(details){
    const title=a.reason?'Fallen':details.best?(war.complete?'Champion':'Leader'):'Field report';
    if(title!==priorTitle){
      box.classList.toggle('champion',details.best);
      box.classList.toggle('judged',details.best&&war.complete);
      $('.gm-kicker',box).textContent=title+' · Wave '+roman(a.gen);
      const picture=a.reason?h('div.mercyPlate'):effigy(a,armor,details.best);
      const caption=h('div.allegiance',h('img',{src:'crown/oils/'+a.side+'-crest.webp',alt:''}),
        h('div',h('b',house[a.side]),small(origin(a))));
      portrait.replaceChildren(picture,caption);
      priorTitle=title
    }
    prior=war.ranked;
    readout.replaceChildren(distinction(a,details));
    influence.replaceChildren(war.complete&&!a.reason&&Number.isFinite(a.hit)?gearReport(a,details.best):null)
 }
 updateReport(info);
 observe(m,()=>{if(prior!==war.ranked)updateReport(comparison(a,war.ranked))});
 if(a.reason)sound.sfx('inspect');
 else sound.sfx('honor',{champion:info.best&&performance.now()-lastFanfare>4200,steel:a.side==='steel'})
}

// Show the winning knight even when it came from a wave that has since
// left the screen. The ribbon never takes keyboard focus or opens a modal.
let award,awardTimer;
function hideHonors(){
 clearTimeout(awardTimer);
 if(award){award.remove();award=null}
}
function coronation(a){
 if(!a||!war.activeGoals||!war.complete||a.reason||room()==='sheet'||$('.gm-root'))return;
 hideHonors();hush();
 const info=comparison(a,war.ranked),f=info.focus;
 const line=f?pretty(col(f.name))+' '+f.detail+' · '+f.result:'Rank 1 of '+war.ranked.length.toLocaleString();
 const kitRow=h('div.awardGear',{'aria-label':'Champion inputs'});
 award=btn([h('div.laureate',effigy(a,armor,true,true)),
    h('div.awardText',h('small',seal(a.side),house[a.side]+' · Champion'),h('strong','Knight '+a.number),
      h('span',line),kitRow),h('img.verdictOil',{src:'crown/oils/rites/verdict.webp',alt:''}),symbol('right')],()=>witness(a),'coronation '+a.side,null,'See the champion · Knight '+a.number,'none');
 award.dataset.knight=a.number;
 $('#world').append(award);
 const card=award;
 explain(a,war).then(data=>{
   if(award!==card||data?.ranked!==war.ranked)return;
   const impacts=data.metrics.find(m=>m.name===null)?.ranked;
   if(!impacts?.length)return;
   const features=inputs();
   kitRow.replaceChildren(impacts.slice(0,3).map(({index,points})=>{
     const c=features[index];
     return h('div.'+(points<0?'cost':'lift'),{title:pretty(c)+' · '+effectValue(c,a.row[index])+' · '+pointLabel(points)},
       effectIcon(c),h('span',pretty(c)),h('b',pointLabel(points)))
   }));
   card.classList.add('hasGear')
 }).catch(()=>{/* The original ceremony still stands if a probe failed. */});
 awardTimer=setTimeout(hideHonors,8500)
}
function inscribe(rows){
 if(!rows.length)return;
 try{
   const heads=['Knight','Wave','Score',...inputs().map(c=>c.name),...outputs().flatMap(c=>c.kind==='number'?[c.name+' median',c.name+' q05',c.name+' q95']:[c.name,c.name+' probability']),...merits().map(c=>c.name),...Object.keys(rows[0].hitDetail).map(n=>n+' goal')];
   const body=rows.map(a=>[a.number,a.gen,a.score,...inputs().map(c=>{const v=a.inputs[c.name];return v===''?null:c.kind==='number'?Number(v):v}),
     ...outputs().flatMap(c=>{const p=a.preds[c.name];if(c.kind==='number')return [p.median,p.q05,p.q95];const mx=Math.max(...p.proba);return [p.labels[p.proba.indexOf(mx)],mx]}),
     ...merits().map(c=>a.merits[c.name]),...Object.values(a.hitDetail)]);
   const name=grid.insertSheet('Best plans');grid.write(name,0,0,[heads,...body]);grid.activate(name);
   $('.gm-close')?.click();switchTo('sheet');sound.sfx('quill');toast('Wrote '+rows.length+(rows.length===1?' plan to ':' plans to ')+name,'ok')
 }catch(e){toast(e.message||String(e),'err')}
}
// A comparison is local to this dialog. Never reorder the host, change
// the champion, or write a choice back to the workbook behind the user.
function choiceValue(c,v){
 if(v==null||v==='')return '—';
 if(c.kind==='category')return String(v);
 const val=fmt(Number(v));
 return units(c)==='$ thousands'?'$'+val+'k':c.name==='discount_pct'?val+'%':val
}
function pointGap(x){
 const v=Math.abs(x);
 return v===0?'0':v<.001?'<0.001':String(+v.toFixed(3))
}
function comparisonTable(pair,chosen,diffs){
 function values(fn){
   return pair.map((a,i)=>h('td',{class:i===chosen?'preferred':''},fn(a,i===chosen)))
 }
 function section(title,rows){
   if(!rows.length)return null;
   return h('tbody',h('tr.section',h('th',{scope:'rowgroup',colspan:3},title)),rows)
 }
 function inputRow(c){
   const labels=pair.map(a=>choiceValue(c,a.inputs[c.name]));
   return h('tr',h('th',{scope:'row'},pretty(c)),values((a,on)=>{
     const raw=a.inputs[c.name],text=labels[on?chosen:1-chosen];
     // Do not round two different values into an apparent tie.
     return h('bdi',{title:String(raw??'')},labels[0]===labels[1]?String(raw):text)
   }))
 }
 const {targets,gain,cost,context,switches,amounts}=diffs;
 const goalRows=targets.map(g=>{
   const c=g.column,change=g.change;
   const flag=targets.length>1&&(g===gain||g===cost);
   const sign=change>0?'+':'−';
   return h('tr',h('th',{scope:'row'},pretty(c),small(goalText(c,v=>choiceValue(c,v)))),
     values((a,on)=>[scoreText(a.hitDetail?.[c.name]),on&&change!=null&&change!==0?
       h('small.'+(change>0?'gain':'cost'),flag?(change>0?'Best gain · ':'Tradeoff · '):'',sign+pointGap(change)+' pt'):null]))
 });
 const forecastRows=outputs().map(c=>h('tr',h('th',{scope:'row'},pretty(c)),values(a=>{
   const p=a.preds[c.name];
   return p&&c.kind==='number'?choiceValue(c,p.median):prediction(c,p)
 })));
 const heading=h('tr',h('th',{scope:'col'},'Comparison'),pair.map((q,i)=>
   h('th',{scope:'col',class:i===chosen?'preferred':''},'Knight '+q.number)));
 return [
  context.length?h('p.contextWarning','Observed conditions differ. The scores include those differences.'):null,
  h('table',h('thead',heading),
   section('Goal chances',goalRows),
   section('Different choices',switches.map(inputRow)),
   section('Changed amounts',amounts.map(inputRow)),
   section('Observed conditions',context.map(inputRow)),
   section('Predictions',forecastRows)),
  small('Goal changes are percentage points for the chosen knight. Predictions show medians or the most likely category.')]
}
function comparePlans(grouped=false){
 const board=h('div.clasps');
 const delta=h('p.planDelta',{'aria-live':'polite'});
 const forecasts=h('div.forecasts');
 const back=btn(grouped?'Best per mix':'All plans',()=>leaderboard(false,grouped),'btn');
 const inspect=btn([marginMark('final'),'Inspect chosen'],()=>{
   const plan=pairing[chosen];
   if(war.ranked.includes(plan)&&!plan.reason)witness(plan,false,grouped);
   else draw()
 },'btn',null,null,'none');
 const count=h('strong');
 const far=btn('Most different',()=>{
   const next=mixes.farthest(pairing[chosen]);
   if(next){pairing[1-chosen]=next;sync();show()}
 },'btn sm');
 const distance=h('div.mixDistance',h('div',count,small('Active inputs and categories')),far);
 const m=modal({role:'elector',kicker:grouped?'Best per mix':'Council of war',title:'Compare plans',gem:symbol('crown'),
   instant:false,body:[board,delta,distance,forecasts],foot:[back,inspect]});
 let prior,ordered,mixes,chosen=0;
 const pairing=[null,null];
 const cards=[0,1].map(i=>{
   const status=h('span.claspStatus'),score=h('b'),rank=h('b');
   const face=btn([status,h('span.claspStats',
     h('span',score,small('Goal score')),h('span',rank,small(grouped?'Mix rank':'Rank')))],()=>{
       chosen=i;show()
     },'claspFace');
   const select=h('select',{'aria-label':i?'Second plan':'First plan',on:{change:()=>{
     const next=ordered.find(a=>String(a.number)===select.value);
     if(next&&next!==pairing[1-i]){pairing[i]=next;sync();show()}
   }}});
   board.append(h('div.clasp',face,h('span.claspPick',select)));
   return {face,select,status,rank,score}
 });
 function sync(){
   cards.forEach(({select},i)=>{
     select.value=String(pairing[i].number);
     for(const item of select.options){
       const used=item.value===String(pairing[1-i].number);
       if(item.disabled!==used)item.disabled=used
     }
   })
 }
 function show(){
   cards.forEach(({face,status,score,rank},i)=>{
     const a=pairing[i];
     face.dataset.knight=a.number;
     face.setAttribute('aria-pressed',String(chosen===i));
     status.textContent=i===chosen?'Chosen':'Option';
     rank.textContent=(ordered.indexOf(a)+1).toLocaleString();
     status.dataset.rank=rank.textContent;
     score.textContent=scoreText(a.score);
     face.setAttribute('aria-label','Choose Knight '+a.number+', goal score '+score.textContent+(grouped?', mix rank ':', rank ')+rank.textContent)
   });
   const a=pairing[chosen],b=pairing[1-chosen],gap=(a.score-b.score)*100;
   const amount=pointGap(gap);
   delta.textContent=gap===0?'These plans have the same goal score.':
     'Knight '+a.number+' is '+(gap>0?'ahead':'behind')+' by '+(amount==='<0.001'?'less than 0.001':amount)+' percentage '+(amount==='1'?'point.':'points.');
   const farthest=mixes.farthest(a);
   const d=mixes.distance(a,b),n=mixes.axes.length;
   count.textContent=n>1?d+' of '+n+' choices differ':d?'1 choice differs':'Same active choices';
   far.hidden=!farthest;
   far.textContent=b===farthest?'✓ Most different':'Most different';
   far.disabled=b===farthest;
   far.title='Compare with the highest-scoring knight among the most different mixes.';
   forecasts.replaceChildren(comparisonTable(pairing,chosen,tradeoffs(a,b,inputs(),[...outputs(),...merits()])))
 }
 function draw(){
   if(prior===war.ranked)return;
   prior=war.ranked;
   mixes=groupChoices(prior,inputs());
   ordered=grouped?mixes.leaders:prior;
   const ready=war.activeGoals&&ordered.length>1&&ordered.slice(0,2).every(a=>Number.isFinite(a.score));
   inspect.disabled=board.hidden=distance.hidden=forecasts.hidden=!ready;
   if(!ready){delta.textContent=grouped?'Two different eligible mixes are needed.':'Two eligible plans with goal scores are needed.';return}
   // Keep the selected knight as waves arrive. In grouped mode a new
   // leader of its mix takes its place without changing the comparison.
   if(grouped)for(const i of [0,1])pairing[i]=mixes.group(pairing[i])?.best;
   const other=1-chosen;
   if(!ordered.includes(pairing[chosen]))pairing[chosen]=ordered.find(a=>a!==pairing[other]);
   if(!ordered.includes(pairing[other])||pairing[other]===pairing[chosen]){
     pairing[other]=ordered.find(a=>a!==pairing[chosen])
   }
   const menu=document.createDocumentFragment();
   for(const a of ordered)menu.append(h('option',{value:String(a.number)},'Knight '+a.number));
   cards[0].select.replaceChildren(menu.cloneNode(true));
   cards[1].select.replaceChildren(menu);
   sync();show()
 }
 observe(m,draw);draw()
}

function mixLabel(mixes,a){
 const pattern=mixes.group(a).pattern;
 const parts=[];
 for(const {column:c,i} of mixes.axes){
   if(c.kind==='category'){
     parts.push(pattern[i]??('No '+pretty(c)));
   }else if(pattern[i]){
     parts.push(pretty(c).replace(/ spend$/i,'').replace(/ pct$/i,''))
   }
 }
 return parts.join(' · ')||(mixes.axes.length?'No active options':'Same active inputs')
}

function leaderboard(fallen=false,grouped=false){
 fallen=fallen===true;
 const list=h('div.planList'),head=h('div');
 let selected=war.ranked;
 const write=btn('Write top 25 to sheet',()=>inscribe(selected.slice(0,25)),'btn','grid',null,'none');
 let limit=60;
 const more=btn('Show more',()=>{limit+=60;lastRanking=null;draw()},'btn morePlans','plus');
 const m=modal({role:fallen?'council.fallen':'council.bestPlans',kicker:'Council of war',title:fallen?'The fallen':'Best plans',gem:symbol(fallen?'cross':'crown'),instant:false,body:[head,list,more],foot:[write]});
 const summary=small(''),picks=new WeakMap();
 const compare=btn([marginMark('compared'),'Compare plans'],()=>comparePlans(grouped),'btn sm');
 let marked;
 const resume=btn([],()=>{if(marked)witness(marked,!!marked.reason,grouped)},'resumePlan',null,null,'none');
 head.append(h('div.planTools',h('div.planOverview',summary,resume),fallen?null:compare,btn(fallen?'Best plans':'Fallen host',()=>leaderboard(!fallen,grouped),'btn sm','flag')));
 const filters=['All plans','Best per mix'].map((label,i)=>btn([label,small('')],()=>{
   if(grouped===!!i)return;
   grouped=!!i;limit=60;lastRanking=null;draw()
 },'mixMode'));
 const modes=h('div.mixModes',{role:'group','aria-label':'Rank plans'},filters);
 const description=h('small.mixHint','One winner per set of active inputs and categories. Blank or zero amounts count as off.');
 if(!fallen)head.append(modes,description);
 let lastRanking,revision=0,mixes;
 function draw(){
   if(lastRanking===war.ranked&&war.ranked.length&&!fallen)return;
   lastRanking=war.ranked;
   const token=++revision;
   if(!fallen){
     mixes=groupChoices(war.ranked,inputs());
     if(!war.activeGoals)grouped=false;
     modes.hidden=!war.activeGoals||(!grouped&&war.ranked.length<2);
     description.hidden=!grouped;
     filters.forEach((f,i)=>{
       f.setAttribute('aria-pressed',String(grouped===!!i));
       f.lastChild.textContent=(i?mixes.leaders:war.ranked).length.toLocaleString()
     });
     m.box.classList.toggle('grouped',grouped)
   }
   selected=grouped&&!fallen?mixes.leaders:war.ranked;
   const all=fallen?war.pool.filter(a=>a.reason):selected;
   const rows=all.slice(0,limit);
   marked=lastOpened();
   const position=marked?all.indexOf(marked):-1;
   // A deep result can be well beyond Show more. Offer a direct way back
   // without duplicating it at the top or changing the ranking.
   resume.hidden=!marked||(position<0?fallen:position<Math.max(1,Math.floor((innerHeight-314)/62)));
   if(!resume.hidden&&resume.dataset.knight!==String(marked.number)){
     resume.dataset.knight=marked.number;
     resume.replaceChildren(swallow(),'Last opened · Knight '+marked.number)
   }
   more.hidden=rows.length>=all.length;
   compare.hidden=fallen||!war.activeGoals||rows.length<2||!rows.slice(0,2).every(a=>Number.isFinite(a.score));
   const n=Math.min(selected.length,25);
   write.disabled=!selected.length;
   write.lastChild.textContent=grouped&&!fallen?'Write '+n+(n===1?' mix':' mixes')+' to sheet':'Write top '+n+' to sheet';
   summary.textContent=war.total.toLocaleString()+' judged · '+war.ranked.length.toLocaleString()+' eligible';
   if(!rows.length){
     list.replaceChildren(note(fallen?'No fallen knights in this host.':war.error||war.phase));return
   }
   const c=outputs().find(o=>o.goal||o.desiredClass)||outputs()[0];
   // Open with a full viewport. Defer offscreen rows to the next paint,
   // invalidating pending work if a wave arrives or the report closes.
   const visible=list.childElementCount?rows.length:Math.min(rows.length,Math.ceil(innerHeight/46)+1);
   for(let i=0;i<visible;i++)place(i);
   if(visible<rows.length)requestAnimationFrame(()=>setTimeout(()=>{
     if(token!==revision||!list.isConnected)return;
     for(let i=visible;i<rows.length;i++)place(i)
   },0));
   // Keep each button tied to its candidate as challengers arrive.
   function place(i){
     const a=rows[i];
     let row=picks.get(a);
     if(!row){
       const rank=h('strong'),description=small(''),score=h('em'),metric=h('span.planScore',score);
       const element=btn([rank,seal(a.side),h('span.planReadout','Knight '+a.number,description),metric,symbol('right')],()=>witness(a,fallen,grouped),'pickLine '+a.side+(fallen?' down':''),null,null,'none');
       element.dataset.knight=a.number;
       row={element,rank,description,score,metric,marked:false};picks.set(a,row)
     }
     const {element,rank,description,score}=row;
     if(row.marked!==(a===marked)){
       row.marked=a===marked;
       if(row.marked){
         element.setAttribute('aria-current','true');
         row.metric.append(small('Last opened'));
         element.lastElementChild.replaceWith(swallow())
       }else{
         element.removeAttribute('aria-current');
         row.metric.replaceChildren(score);
         element.lastElementChild.replaceWith(symbol('right'))
       }
     }
     if(row.index!==i){
       rank.textContent=fallen?'×':i+1;
       element.classList.toggle('lead',!fallen&&i<3);row.index=i
     }
     const p=!fallen&&a.preds[c.name];
     const group=!fallen&&grouped?mixes.group(a):null;
     const value=fallen?a.reason:group?mixLabel(mixes,a):pretty(c)+' · '+prediction(c,p);
     if(group&&!row.marked){
       if(!row.count)row.count=small('');
       row.count.textContent=group.count>1?'Best of '+group.count.toLocaleString():'Only plan';
       if(!row.count.isConnected)row.metric.append(row.count)
     }else row.count?.remove();
     if(row.value!==value||row.grouped!==!!group){
       row.grouped=!!group;
       row.value=description.title=value;
       if(!group&&p&&c.kind==='number'){
         description.replaceChildren(h('bdi',pretty(c)),' · '+fmt(p.median),
           h('i.interval',' ('+fmt(p.q05)+' – '+fmt(p.q95)+')'))
       }else description.textContent=value
     }
     if(!fallen&&score.textContent!==scoreText(a.score))score.textContent=scoreText(a.score);
     if(element!==list.children[i])list.insertBefore(element,list.children[i]||null)
   }
   while(list.children.length>rows.length)list.lastElementChild.remove()
 }
 observe(m,draw);draw()
}


// ------------------------------------------------------------------ the vault
function keepConfig(){
 return {name:state.fileName,rows:state.table.rows.length,sheet:state.dataSheet,...sheetConfig(),profiles:otherSheets(),armor,script,war:checkpoint()}
}
function storageStatus(s){
 status=s;
 $('#saveStatus').textContent=s;
 $('.archive').classList.toggle('isError',s==='Save failed');
 $('.archive').classList.toggle('busy',s==='Saving locally…')
}
function schedule(){
 if(!activeFile||changing||!state.table)return;
 dirty=true;storageStatus('Saving locally…');
 clearTimeout(saveAlarm);
 saveAlarm=setTimeout(flush,450)
}
let saveError='';
function flush(){
 clearTimeout(saveAlarm);
 if(!dirty||!state.table||!activeFile)return commit;
 const epoch=loadEpoch,id=bookID;
 dirty=false;
 commit=commit.then(async()=>{
   if(epoch!==loadEpoch||!state.table)return;
   try{
     const xlsx=grid.export('xlsx');
     const rev=await vault.save(id,revision,xlsx,structuredClone(keepConfig()));
     if(loadEpoch===epoch){
       revision=rev;saveError='';if(!dirty)storageStatus('Saved locally')
     }
   }catch(e){
     if(loadEpoch!==epoch)return;
     const why=e.message||String(e);dirty=true;
     if(saveError!==why)toast(why,'err');saveError=why;storageStatus('Save failed')
   }
 });
 return commit
}
async function openProject(cfg){
 if(changing)return;
 try{
   if(activeFile){
     grid.commitEdit();await flush();
     if(dirty&&saveError){toast('Save a copy or export before switching.','err');return}
   }
   changing=true;
   const name=cfg.name||'Campaign.xlsx';
   const readName=cfg.id?name.replace(/\.(csv|tsv|txt)$/i,'.xlsx'):name;
   openBytes(cfg.xlsx,readName,{cols:cfg.cols,groups:cfg.groups,profiles:cfg.profiles},cfg.sheet??0);
   state.fileName=name;
   bookID=cfg.id||crypto.randomUUID();revision=cfg.revision||null;loadEpoch++;
   lastPlan=cfg.lastPlan;
   activeFile=true;lastGold=null;previousAlive=null;previousGen=-1;saveError='';dirty=false;
   selected='';tab=0;armRevision=-1;orderScroll=0;lastChime=-999;king.classList.remove('mobile-detail');
   Object.assign(script,defaults,cfg.script);
   const next={helm:0,plate:0,weapon:0,...cfg.armor};
   if(kit.some(k=>armor[k]!==next[k]))art.equip(next);
   art.reset();resetBook(cfg.war);storageStatus('Reading workbook…');
   if(!cfg.id&&!cfg.groups)switchTo('sheet');
   if(!cfg.id&&cfg.groups){king.dataset.screen='arm';$('#sheet').inert=true;screen='arm'}
 }catch(e){toast('Could not open workbook. '+(e.message||String(e)),'err')}
 finally{changing=false}
}
async function sampleBook(){
 const r=await fetch('data/launch-quest.xlsx');if(!r.ok)throw Error('Sample workbook unavailable');
 await openProject({...questPreset,xlsx:new Uint8Array(await r.arrayBuffer()),name:'Launch Quest.xlsx'})
}
async function restore(id){
 try{await openProject(await vault.load(id))}
 catch(e){toast(e.message||String(e),'err');if(!activeFile)await sampleBook()}
}
function importFile(){$('#fileInput').click()}
$('#fileInput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 e.target.value='';
 try{
   await openProject({xlsx:new Uint8Array(await file.arrayBuffer()),name:file.name});
 }catch(err){toast(err.message||String(err),'err')}
});
function exportFile(){
 if(!state.table)return;
 try{
   grid.commitEdit();download(grid.export('xlsx'),state.fileName.replace(/\.[^.]+$/,'')+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
 }catch(e){toast(e.message||String(e),'err')}
}
function saveCopy(){
 const field=h('input.inp',{value:state.fileName.replace(/\.[^.]+$/,'')+' copy','aria-label':'New project name','data-autofocus':true});
 const m=modal({role:'scriptorium.copyist',title:'Save a copy',kicker:'Local library',gem:symbol('stack'),instant:false,body:[field,
   btn('Save and switch',async()=>{
     if(!field.value.trim())return;
     await commit;
     const name=field.value.trim().replace(/\.xlsx$/i,'')+'.xlsx',id=crypto.randomUUID();
     try{
       const rev=await vault.save(id,null,grid.export('xlsx'),structuredClone({...keepConfig(),name}));
       loadEpoch++;bookID=id;revision=rev;state.fileName=name;saveError='';dirty=false;
       lastPlan=null;
       storageStatus('Saved locally');m.close();render(true);schedule()
     }catch(e){toast(e.message||String(e),'err')}
   },'btn gold','file')
 ]})
}
// One physical tab follows the open section. The current project is a
// separate state, identified by its vault ID even when filenames coincide.
function libraryIndex(list){
 const tab=h('img.indexBrass',{src:'crown/oils/lantern-index/tab.webp',width:32,height:32,alt:'',draggable:false});
 const panels=[
   h('div.indexPane#libraryProjects',list,
     state.table?h('div.indexActions',btn([marginMark('saved'),'Save a copy'],saveCopy,'btn'),
       btn('Export .xlsx',exportFile,'btn','grid')):null,
     h('small.indexNote','Excel includes sheets and any plans written to them. Rules and gear stay in the local project.')),
   h('div.indexPane#libraryNew',
     btn([symbol('file'),h('span','Import workbook',small('Excel, CSV, TSV or text')),symbol('right')],importFile,'indexChoice'),
     btn([symbol('plus'),h('span','New sample',small('A fresh copy of Launch Quest')),symbol('right')],sampleBook,'indexChoice'),
     h('small.indexNote','Each opens as a new project. Your original file stays unchanged.'))
 ];
 const tabs=['Projects','New or import'].map((name,i)=>{
   const t=btn(name,()=>select(i),'indexTab',null,null,'tab');
   t.id=panels[i].id+'Tab';
   t.setAttribute('role','tab');
   t.setAttribute('aria-controls',panels[i].id);
   panels[i].setAttribute('role','tabpanel');
   panels[i].setAttribute('aria-labelledby',t.id);
   return t
 });
 function select(index){
   tabs.forEach((t,i)=>{
     t.setAttribute('aria-selected',String(i===index));
     t.tabIndex=i===index?0:-1;
     panels[i].inert=i!==index
   });
   tabs[index].prepend(tab)
 }
 function move(e){
   const i=tabs.indexOf(e.target);
   if(i<0||e.altKey||e.metaKey||e.ctrlKey)return;
   const next={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
   if(next==null)return;
   e.preventDefault();select(next);tabs[next].focus()
 }
 select(0);
 return [h('div.indexTabs',{role:'tablist','aria-label':'Library sections',on:{keydown:move}},tabs),
   h('div.indexPages',panels)]
}
async function openLibrary(){
 const list=h('div.indexBooks',{'aria-busy':'true'},small('Reading projects…'));
 const m=modal({role:'scriptorium.keeper',title:'Local library',kicker:'Workbooks & campaigns',gem:symbol('database'),instant:false,
   body:libraryIndex(list),foot:[note('Saved in this browser only. Clearing site data deletes your projects.','database')]});
 try{
   await flush();
   const books=await vault.library();
   const when=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
   const time=new Intl.DateTimeFormat(undefined,{timeStyle:'short'}),today=new Date().toDateString();
   list.replaceChildren(saveError?txt(saveError,'err-text'):null,books.length?books.map(b=>{
     const selected=b.id===bookID;
     const date=new Date(b.at),stamp=date.toDateString()===today?'Today, '+time.format(date):when.format(date);
     const info=h('small',{title:date.toLocaleString()},b.rows.toLocaleString()+' rows · '+stamp);
     const entry=btn([symbol(selected?'check':'file'),h('span',b.name,info),selected?small('Current'):symbol('right')],()=>selected?m.close():restore(b.id),'book');
     if(selected)entry.setAttribute('aria-current','true');
     return h('div.bookRow',entry,!selected?btn('Delete',()=>{
        modal({role:'scriptorium.lastBreath',title:'Delete this project?',gem:symbol('cross'),kicker:'Local library',instant:false,body:[
          h('p',b.name+' and its saved configuration will be removed from this browser.'),
          h('div.actions',btn('Cancel',openLibrary,'btn'),btn('Delete permanently',async()=>{
            try{await vault.remove(b.id);openLibrary()}catch(e){toast(e.message,'err')}
          },'btn danger'))
        ]})
     },'btn sm',null,'Delete '+b.name):null)
   }):note('Your first save will appear here.'))
 }catch(e){list.replaceChildren(txt('Local storage unavailable. '+e.message,'err-text'))}
 finally{list.setAttribute('aria-busy','false')}
}

// ------------------------------------------------------------------ events
let tick=0,firstData=true;
bus.on('model:changed',({kind})=>{
 const id=++tick;
 queueMicrotask(()=>{
   if(id!==tick||!state.table||!activeFile)return;
   const loading=firstData||status==='Reading workbook…';
   firstData=false;
   hideHonors();changed(kind);
   if(loading){
    if(state.table.truncated||state.table.widthLimited)toast('Models use up to '+LIMITS.rows+' rows and '+LIMITS.cols+' columns. The grid keeps the rest.');
    if(revision)storageStatus('Saved locally');
    if(outputs().length)decree(script.start);
    gate.ready()
   }
   if((kind==='range'||kind==='goal')&&!$('.gm-root')&&room()!=='sheet'){
     if(room()==='arm')reflectRule();
     // A changed domain already published the current war. Avoid a
     // duplicate DOM pass for each thumb movement.
     if(!war.guard.length)update()
   }else render(true);
   if(!loading||!revision)schedule()
 })
});
// Cosmetic column metadata uses the existing config and autosave path.
bus.on('input:use',()=>{armRevision=-1;if(room()==='arm')render(true);schedule()});
bus.on('war',update);
bus.on('war:refill',n=>{
 schedule();
 if(n&&entered&&room()!=='sheet'){
   sound.sfx('march',{level:.32});
   decree('{n} '+(n===1?'reinforcement':'reinforcements'),n)
 }
});
// Changing the ledger or a column's role is the one thing that halts the battle.
bus.on('war:retrain',({lost})=>{
 if(!entered)return;
 sound.sfx('horn');
 refitting=true;king.classList.add('refitting');
 const line=lost.toLocaleString()+(lost===1?' plan':' plans')+' dismissed';
 if(room()==='sheet'||$('.gm-root')){
   toast('Models retraining · '+line,'warn');
   $('#toasts').lastElementChild?.classList.add('unfurled')
 }else herald('The models retrain',line,{painting:'silence',hold:2650})
});
bus.on('war:finish',()=>{
 schedule();
 const best=war.ranked[0];
 if(!war.activeGoals||!entered||!best||!war.complete)return;
 lastFanfare=performance.now();
 sound.sfx('victory');art.pulse('finish');
 decree(script.finish);
 if(room()!=='sheet')coronation(best)
});
bus.on('measure',({x0,x1,y,text,done})=>{
 let el=$('#measure');
 if(done){el?.remove();return}
 if(!el){el=h('div#measure');document.body.append(el)}
 el.style.left=clamp((x0+x1)*.5,88,innerWidth-88)+'px';el.style.top=Math.max(38,y-8)+'px';el.textContent=text;
});
document.addEventListener('keydown',e=>{
 if(!entered||e.defaultPrevented||$('.gm-root')||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.target.isContentEditable)return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();grid.commitEdit();schedule();flush();return}
 if(e.ctrlKey||e.metaKey||e.altKey||room()==='sheet')return;
 if(room()==='battle'&&e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();pause();sound.sfx(war.paused?'pause':'resume');layers();update()}
 else if(e.key==='m'||e.key==='M')mute();
 else if(e.key==='?')help();
 else if(e.key==='1'||e.key==='2'||e.key==='3'){sound.sfx('tab');switchTo(['arm','battle','sheet'][e.key-1])}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
window.addEventListener('pagehide',flush);

// ------------------------------------------------------------------ the threshold
function admit(){
 entered=true;king.inert=false;
 document.body.classList.remove('gated');
 king.classList.add('arrive');
}
const gate=threshold({
 muted:sound.prefs.muted,
 onWake(){if(!sound.prefs.muted)sound.unlock().then(()=>{if(!entered)sound.scene('title')})},
 onEnter(quiet){
   admit();
   fit(armor,'watch',0,0);
   Promise.resolve(sound.setMuted(quiet)).then(()=>{
     soundState();
     if(!quiet){sound.sfx('enter');syncScene()}
   });
   art.pulse('finish');shake(.5);
   if(!prefersReducedMotion())setTimeout(()=>{if(room()==='arm'&&!$('#herald').classList.contains('show'))herald('The Armory','Set your edicts. The host obeys.')},650);
   if(outputs().length)setTimeout(()=>decree(script.start),prefersReducedMotion()?0:2900)
 }
});
king.inert=true;
embers(()=>entered?room():'arm',()=>war.pressure/100);
nav();sheetNav();commander();footer();update();
// Resolve the report's blank-value glyph while the gate is still loading.
// A cold system font lookup here can otherwise cost several refreshes.
{
 const probe=document.createElement('canvas').getContext('2d');
 probe.font='600 13px Host, sans-serif';
 probe.measureText('∅')
}
try{
 const [,books]=await Promise.all([boot(),vault.library().catch(()=>[])]);
 if(books.length)await restore(books[0].id);
 else await sampleBook()
}catch(e){
 console.error(e);storageStatus('Cannot start');gate.dismiss();admit();
 modal({title:'Unable to start',kicker:'King DDD',instant:false,body:[txt(e.message||String(e),'err-text'),btn('Try again',()=>location.reload(),'btn')]})
}
