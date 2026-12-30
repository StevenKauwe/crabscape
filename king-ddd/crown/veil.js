import {oilURL} from './oils.js?v=elector';
// Stagecraft above the painted scene: the threshold, drifting embers,
// heralds, camera shake and counting numerals. None of it touches the data.
import {$,h,prefersReducedMotion} from '../brushwork/util.js';
import {insignia} from './icons.js';

// The gate shown while the keep loads. A gesture here also unlocks sound.
export function threshold({muted,onWake,onEnter}){
  const root=$('#threshold');
  const status=h('span','Opening the ledger');
  const enter=h('button.th-enter',{type:'button',disabled:true,'data-sfx':'none'},h('span','Enter the keep'));
  const other=h('button.th-quiet',{type:'button',disabled:true,'data-sfx':'none'},muted?'Enter with sound':'Enter in silence');
  const hint=h('small.th-hint',muted?'Sound is off. The keep will be silent.':'Sound on. Every note is forged on this machine.');
  root.replaceChildren(
    h('div.th-rays',{'aria-hidden':'true'}),
    h('div.th-card',
      h('div.th-crest',{html:insignia,'aria-hidden':'true'}),
      h('div.th-kicker','Rule by data · Command by decree'),
      h('h1','King ',h('b','DDD')),
      h('div.th-sub',h('i'),h('span','The Ashen Host'),h('i')),
      h('div.th-load',{'aria-live':'polite'},h('em'),status),
      enter,other,hint));
  let done=false;
  const leave=quiet=>{
    if(done||enter.disabled)return;
    done=true;root.classList.add('leaving');
    document.removeEventListener('keydown',key,true);
    onEnter(quiet);
    setTimeout(()=>{root.remove()},prefersReducedMotion()?0:1500)
  };
  const key=e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();leave(muted)}
  };
  enter.onclick=()=>leave(muted);
  other.onclick=()=>leave(!muted);
  root.addEventListener('pointerdown',e=>{if(!done&&!e.target.closest('button'))onWake()});
  document.addEventListener('keydown',key,true);
  return {
    say(text){if(!done&&enter.disabled)status.textContent=text},
    ready(){
      if(done)return;
      root.classList.add('ready');enter.disabled=other.disabled=false;status.textContent='The host awaits your word';
      enter.focus({preventScroll:true})
    },
    dismiss(){if(!done){done=true;document.removeEventListener('keydown',key,true);root.remove()}}
  }
}

// A line of ceremony across the scene. Big ones carry an action.
let heraldTimer;
export function herald(title,sub,{big=false,action,hold=big?5200:2100,painting}={}){
  const el=$('#herald');
  clearTimeout(heraldTimer);
  el.className=painting?'illumination '+painting:big?'big':'';
  const art=painting?h('img',{src:oilURL('rites/'+painting),alt:''}):h('div.h-rule',h('i'));
  el.replaceChildren(art,h('strong',title),sub?h('span',sub):null,action||null);
  el.classList.add('show');
  heraldTimer=setTimeout(()=>el.classList.remove('show'),hold)
}
export function hush(){clearTimeout(heraldTimer);$('#herald').classList.remove('show')}

export function shake(power=1){
  if(prefersReducedMotion())return;
  const a=Math.min(9,2+power*5),frames=[];
  for(let i=0;i<7;i++){
    const k=1-i/7;
    frames.push({transform:`translate(${(Math.random()*2-1)*a*k}px,${(Math.random()*2-1)*a*k}px) scale(1.012)`})
  }
  frames.push({transform:'none'});
  $('#panorama').animate(frames,{duration:260+power*220,easing:'ease-out'})
}

// Count a numeral toward its new value.
const counting=new WeakMap();
export function count(el,to,format=v=>Math.round(v).toLocaleString()){
  const from=counting.get(el)?.value??to;
  cancelAnimationFrame(counting.get(el)?.frame);
  if(from===to||prefersReducedMotion()||document.hidden){counting.set(el,{value:to});el.textContent=format(to);delete el.dataset.counting;return}
  el.dataset.counting='';
  const start=performance.now(),span=Math.min(600,220+Math.abs(to-from)*4);
  const step=now=>{
    const p=Math.min(1,(now-start)/span),value=from+(to-from)*(1-(1-p)**3);
    el.textContent=format(value);
    if(p>=1)delete el.dataset.counting;
    counting.set(el,{value,frame:p<1?requestAnimationFrame(step):0})
  };
  step(start)
}

// Embers drift over the whole interface, in front of the panels.
export function embers(getMode,getHeat){
  const canvas=$('#embers'),g=canvas.getContext('2d');
  const spark=document.createElement('canvas');spark.width=spark.height=32;
  const sg=spark.getContext('2d'),glow=sg.createRadialGradient(16,16,0,16,16,16);
  glow.addColorStop(0,'#fff1c9');glow.addColorStop(.18,'#ffb055');glow.addColorStop(.5,'#ff5a1c55');glow.addColorStop(1,'#ff3b0000');
  sg.fillStyle=glow;sg.fillRect(0,0,32,32);
  const motes=Array.from({length:54},()=>({x:Math.random(),y:Math.random(),v:.02+Math.random()*.05,size:3+Math.random()**3*20,phase:Math.random()*6.3,sway:.01+Math.random()*.03}));
  let w=0,hgt=0,last=0;
  const fit=()=>{w=canvas.width=Math.ceil(innerWidth/2);hgt=canvas.height=Math.ceil(innerHeight/2)};
  addEventListener('resize',fit);fit();
  function frame(now){
    requestAnimationFrame(frame);
    if(document.hidden)return;
    const dt=Math.min(.1,(now-last)/1000);last=now;
    const mode=getMode();if(document.querySelector('#king.halted')&&mode!=='sheet')return;
    if(document.hidden||mode==='sheet'||prefersReducedMotion()){if(canvas.dataset.clear!=='1'){g.clearRect(0,0,w,hgt);canvas.dataset.clear='1'}return}
    if(canvas.dataset.clear!=='0')canvas.dataset.clear='0';
    const heat=getHeat(),t=now/1000,live=Math.round(motes.length*(.45+.55*heat));
    g.clearRect(0,0,w,hgt);g.globalCompositeOperation='lighter';
    for(let i=0;i<live;i++){
      const m=motes[i];
      m.y-=m.v*dt*(1+heat);m.x+=Math.sin(t*.9+m.phase)*m.sway*dt+.006*dt;
      if(m.y<-.05){m.y=1.05;m.x=Math.random()}
      if(m.x>1.05)m.x=-.05;
      const fade=Math.min(1,(1.05-m.y)*3)*Math.min(1,m.y*2.2+.1);
      g.globalAlpha=fade*(.25+.5*(.5+.5*Math.sin(t*3+m.phase*3)))*(m.size>12?.35:.9);
      g.drawImage(spark,m.x*w-m.size/2,m.y*hgt-m.size/2,m.size,m.size)
    }
  }
  requestAnimationFrame(frame)
}
