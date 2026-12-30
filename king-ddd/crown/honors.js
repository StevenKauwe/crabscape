// A knight always carries its original allegiance, including reserves and
// earlier-wave leaders who no longer have a slot on the current field.
import {h,fmt,prefersReducedMotion} from '../brushwork/util.js';
import {col,bandText} from '../brushwork/model.js';
import {fit} from './fitting.js?v=measure';

export const house={gold:'Chaos',steel:'Design'};
export const origin=a=>a.method==='saved'?'Saved plan':a.method==='evolve'?'Evolved from top plans':'Random draw';
const die=`<path d="M12 1.9 22 7v10l-10 5.1L2 17V7z M2 7l10 5 10-5M12 12v10"/>
<g fill="currentColor" stroke="none"><ellipse cx="12" cy="6.9" rx="1.9" ry="1.12"/>
<path d="M5 9.9a1 1.25-24 1 0 .8 2.2 1 1.25-24 1 0-.8-2.2m3 6a1 1.25-24 1 0 .8 2.2 1 1.25-24 1 0-.8-2.2"/>
<circle cx="15" cy="17.8" r="1.13"/><circle cx="17.3" cy="14" r="1.13"/><circle cx="19.5" cy="10.6" r="1.13"/></g>`;
const compass=`<circle cx="12" cy="5.6" r="2.6"/><path d="M12 1v2 M10.3 7.6 4 19l-1 3 2.5-2.2L12 8.2l6.5 11.6L21 22l-1-3-6.3-11.4M2.5 12.6Q12 21 21.5 12.6 M12 14v4"/><path d="M12 5.4v.4" stroke-width="2"/>`;
export function seal(side,meaning=house[side]){
  return h('i.sigil.'+side,{title:meaning,'aria-hidden':'true',html:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.55">${side==='gold'?die:compass}</svg>`})
}

// The same precision is used on both sides. A near miss never rounds to
// certainty. Reveal more precision on the report when the scores are close.
export function scoreText(n,d=2){
  if(!Number.isFinite(n))return '—';
  if(n===0||n===1)return (n*100)+'%';
  const x=(n*100).toFixed(d);
  if(+x===100)return '>'+(100-10**-d).toFixed(d)+'%';
  if(+x===0)return '<'+(10**-d).toFixed(d)+'%';
  return x.replace(/\.?0+$/,'')+'%'
}
export function comparison(a,ranked){
  const rank=ranked.indexOf(a),best=rank===0;
  if(a.reason||!Number.isFinite(a.score))return {rank,best:false};
  if(rank<0)return {rank,best:false,caption:'Same inputs as Knight '+ranked.find(b=>b.key===a.key)?.number};
  const rival=best?(ranked.find(b=>b.side!==a.side)||ranked[1]):ranked[0];
  const tie=best&&ranked[1]?.score===a.score;
  let caption='',gain='';
  if(tie){caption='Tied for first · earlier draw'}
  else if(rival){
    const delta=(a.score-rival.score)*100;
    const against=best&&rival.side!==a.side?house[rival.side]:'Knight '+rival.number;
    const precision=Math.min(5,Math.max(2,1-Math.floor(Math.log10(Math.abs(delta)))));
    const mag=String(+Math.abs(delta).toFixed(precision));
    gain=delta===0?'Tied':Math.abs(delta)<1e-5?(delta>0?'Ahead':'Behind')+' by <0.00001 pt':(delta>0?'+':'−')+mag+' pts';
    caption='vs '+against
  }else caption='Only eligible plan';
  const chances=Object.entries(a.hitDetail||{}).filter(([,v])=>Number.isFinite(v));
  // Show the goal with the largest edge over the comparison plan. For
  // products, a goal is one factor, not an attribution of causality.
  const edge=([name,v])=>v-(rival?.hitDetail?.[name]??0);
  const chosen=chances.sort((u,v)=>edge(v)-edge(u)||v[1]-u[1])[0];
  let focus;
  if(chosen){
    const [name,chance]=chosen,c=col(name);
    if(c){
      const pred=a.preds[name];
      const value=c.role==='merit'?a.merits[name]:pred?.median;
      const target=c.kind==='number'?bandText(c.goal,fmt):c.desiredClass;
      const result=c.kind==='number'?fmt(value):scoreText(chance);
      const detail=c.kind==='number'?target:'P('+target+')';
      const merit=c.role==='merit';
      let reason='';
      if(merit)reason=Number.isFinite(value)?'Formula '+(chance?'passes':'misses')+' at the predicted medians.':'The formula has no value for these inputs.';
      else if(c.kind==='category'){
        const i=pred.proba.indexOf(Math.max(...pred.proba));
        reason='Most likely class · '+pred.labels[i]+' ('+scoreText(pred.proba[i])+')'
      }else if(pred){
        const {q05,q95}=pred,lo=Math.min(c.goal.lo,c.goal.hi),hi=Math.max(c.goal.lo,c.goal.hi);
        if(c.goal.mode==='atleast'&&q05>lo)reason='Even the 5th percentile clears the target at '+fmt(q05)+'.';
        else if(c.goal.mode==='atmost'&&q95<hi)reason='Even the 95th percentile stays under the limit at '+fmt(q95)+'.';
        else if((c.goal.mode==='between'&&q05>=lo&&q95<=hi)||(c.goal.mode==='outside'&&(q05>hi||q95<lo)))reason='The full 5th–95th percentile range meets the goal.';
        else if(c.goal.mode==='atleast'||c.goal.mode==='atmost'){
           const diff=c.goal.mode==='atleast'?value-lo:hi-value;
           reason=diff===0?'The median falls on the target.':'The median '+(diff>0?'clears':'misses')+' the target by '+fmt(Math.abs(diff))+'.'
        }
      }
      focus={name,detail,result,chance,merit,reason,rival:rival?.hitDetail?.[name]}
    }
  }
  return {rank,best,rival,caption,gain,focus,tie}
}

// The engraving is static. Only the crown, ash and the real articulated
// model move. No statistics or workbook data ever go to the painter.
const halo=`<svg aria-hidden="true" viewBox="0 0 300 300" class="aureole" fill="none" stroke="currentColor">
<g stroke-width=".9"><circle cx="150" cy="150" r="109"/><circle cx="150" cy="150" r="105" stroke-dasharray="1 4"/><circle cx="150" cy="150" r="86"/><circle cx="150" cy="150" r="83" stroke-width="1.5"/>
${Array.from({length:48},(_,i)=>`<g transform="rotate(${7.5*i} 150 150)">
<path d="M148 66l2 -${i%6?i%2?19:46:63} 2 ${i%6?i%2?19:46:63}z" opacity="${i%2?.52:.85}" stroke="none" fill="currentColor"/>${i%6?'':'<path d="M150 26l4 14-4 10-4-10z" fill="#402516"/><circle cx="150" cy="40" r="1.5" fill="currentColor"/>'}</g>`).join('')}</g></svg>`;
const crown='<img class="diadem" src="crown/oils/rites/diadem.webp" alt="">';
export function effigy(a,gear,leader,mini=false){
  const enemy=a.side==='steel';
  const style=enemy?(a.slot+(a.slot<115?127:0))%3:0;
  const canvas=h('canvas',{width:624,height:492,'aria-hidden':'true'});
  const portrait=h('div.effigy.'+a.side+(leader?'.anointed':'')+(mini?'.mini':''),{'aria-hidden':'true'},
    h('div.relicSky'),h('div.gilt',{html:halo}),h('div.shadow'),canvas,
    h('div.relicDust'),h('div.chaplet',{html:leader?crown:''}),
    h('div.cinders',Array.from({length:leader?16:7},(_,i)=>h('i',{style:{left:(5+i*53%91)+'%',bottom:(i*19%45)+'%','--drift':(i%2?-1:1)*(5+i*13%16)+'px',animationDelay:-(i*17%41)/10+'s',animationDuration:3+i%5*.47+'s'}}))));
  const g=canvas.getContext('2d');
  const initial=a.number%32;
  let shown=-1;
  function paint(){
    if(!portrait.isConnected||portrait.closest('[inert]'))return;
    if(document.hidden){requestAnimationFrame(paint);return}
    const still=prefersReducedMotion();
    const step=still?initial:(initial+Math.floor(performance.now()/112))%32;
    if(step!==shown){
      shown=step;
      fit(gear,'watch',step,0,canvas,false,image=>{
        if(!canvas.isConnected)return;
        g.clearRect(0,0,624,492);g.drawImage(image,0,0,624,492);
        portrait.classList.add('lit');canvas.removeAttribute('aria-busy')
      },enemy,style)
    }
    if(!still)setTimeout(paint,112)
  }
  queueMicrotask(paint);
  return portrait
}
