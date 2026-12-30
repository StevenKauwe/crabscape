// A linear chart on a square field. Brass and paper are decoration, every
// pin has one held-out observation behind it. No jitter or interpolated data.
import {h} from './util.js';
import {unit,outcomeName} from './assessment.js?v=concord';

function svg(tag,attrs={},...children){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,v] of Object.entries(attrs))node.setAttribute(key,String(v));
  node.append(...children);
  return node;
}
const line=(x1,y1,x2,y2,cls)=>svg('line',{x1,y1,x2,y2,class:cls});
const text=(x,y,str,cls,anchor='middle')=>svg('text',{x,y,'text-anchor':anchor,class:cls},str);
const circ=(cx,cy,r,cls)=>svg('circle',{cx,cy,r,class:cls});
const val=x=>x.toLocaleString('en-US',{maximumSignificantDigits:6});
function extent(values){
  const lo=Math.min(...values),hi=Math.max(...values);
  if(lo===hi){const d=Math.max(.5,Math.abs(lo)*.05);return [lo-d,hi+d]}
  const step=(hi-lo)/4,mag=10**Math.floor(Math.log10(step));
  const unit=([1,2,2.5,5,10].find(k=>k*mag>=step)||10)*mag;
  return [Math.floor(lo/unit)*unit,Math.ceil(hi/unit)*unit];
}
function tick(n){
  if(!n)return '0';
  if(Math.abs(n)<.001||Math.abs(n)>99999)return n.toExponential(1);
  return n.toLocaleString('en-US',{maximumSignificantDigits:4});
}
function windrose(x,y){
  const rose=svg('g',{class:'windRose',transform:'translate('+x+' '+y+')','aria-hidden':'true'},
    circ(0,0,16,'rim'),circ(0,0,12,'rim'));
  for(let i=0;i<8;i++){
    const d=i%2?11:20;
    rose.append(svg('g',{transform:'rotate('+45*i+')'},
      svg('path',{d:'M0 0 L-3 -3 L0 -'+d+' Z',class:'shade'}),
      svg('path',{d:'M0 0 L3 -3 L0 -'+d+' Z',class:'lit'})));
  }
  rose.append(circ(0,0,2.5,'heart'));return rose;
}
function chart(o,r,residual,select){
  const values=r.points.flatMap(p=>[p.actual,p.predicted]);
  const x=extent(values),ys=extent([0,...r.points.map(p=>p.actual-p.predicted)]);
  const limit=Math.max(Math.abs(ys[0]),Math.abs(ys[1]));
  const y=residual?[-limit,limit]:x;
  const l=62,t=32,side=230,b=t+side,right=l+side;
  const X=v=>l+(v-x[0])/(x[1]-x[0])*side;
  const Y=v=>b-(v-y[0])/(y[1]-y[0])*side;
  const axis=residual?'Residual':'Forecast';
  const over=r.points.filter(p=>p.predicted>p.actual).length,under=r.points.filter(p=>p.predicted<p.actual).length;
  const desc=outcomeName(o)+' · '+r.held+' held-out rows in '+unit(o)+'. Horizontal axis Actual, vertical axis '+axis+
    (residual?', actual minus forecast. Dashed line at zero.':'. The line of accord is forecast equals actual. '+over+' high, '+under+' low, '+(r.held-over-under)+' exact.')+
    ' The pin controls and table give individual values.';
  const s=svg('svg',{class:'fitPlot warMap',viewBox:'0 0 350 314',role:'img','aria-label':desc},svg('title',{},desc));
  const frame=svg('g',{'aria-hidden':'true'});
  frame.append(svg('rect',{x:6,y:6,width:338,height:302,rx:2,class:'outerRail'}),
    svg('rect',{x:9,y:9,width:332,height:296,rx:1,class:'innerRail'}));
  for(const [x,y,k] of [[12,12,0],[338,12,90],[338,302,180],[12,302,270]]){
    frame.append(svg('path',{d:'M0 16V0H16 M2 8 Q10 9 8 2 M2 3 L4 3 3 5 Z',class:'cornerTool',transform:'translate('+x+' '+y+') rotate('+k+')'}));
  }
  frame.append(windrose(317,36),
    svg('path',{class:'rim',d:'M76 292 H137 m-6 -3 l6 3 -6 3 M217 292 H278 M223 289 l-6 3 6 3'}),
    svg('path',{class:'rim',d:'M317 67 V242 M314 76 L317 67 320 76 317 83Z M314 232 L317 242 320 232 317 225Z'}));
  // Engraving lives outside the field and carries no quantities.
  for(const [x,y,k] of [[317,152,1],[317,152,-1]]){
    frame.append(svg('path',{class:'vine',transform:'translate('+x+' '+y+') scale(1 '+k+')',
      d:'M0 3 Q-19 14 -8 28 Q1 36 -4 42 Q-12 43 -9 36 Q-7 32 -5 37 M0 13 Q16 26 6 37 Q0 43 5 49 Q14 50 10 42 Q8 38 7 43 M0 1 L-3 6 0 12 3 6 Z'}));
  }
  const path=residual?'M62 32 H292 V147 H62Z':'M62 32 H292 L62 262 Z';
  frame.append(svg('rect',{x:l,y:t,width:side,height:side,class:'south'}),
    svg('path',{d:path,class:'north'}));
  for(let n=0;n<=4;n++){
    const xx=l+side*n/4,yy=b-side*n/4;
    frame.append(line(l,yy,right,yy,'graticule'),line(xx,t,xx,b,'graticule'));
    if(n%2===0){
      frame.append(text(l-6,yy+4,tick(y[0]+(y[1]-y[0])*n/4),'ruler','end'),
        text(xx,b+16,tick(x[0]+(x[1]-x[0])*n/4),'ruler'));
    }
  }
  frame.append(text(l,t-9,axis,'axisTitle','start'),text(l+side/2,b+35,'Actual','axisTitle'));
  for(let i=0;i<=40;i++){
    const d=side*i/40,len=i%5?2.2:4.5;
    frame.append(line(l-len,t+d,l,t+d,'notch'),line(l+d,b,l+d,b+len,'notch'));
  }
  frame.append(svg('rect',{x:l,y:t,width:side,height:side,class:'survey'}),
    line(l,residual?Y(0):b,right,residual?Y(0):t,'goldRoad'),
    line(l,residual?Y(0):b,right,residual?Y(0):t,'accord'));
  const points=r.points.map((p,k)=>({x:X(p.actual),y:Y(residual?p.actual-p.predicted:p.predicted),p,k}));
  if(!residual){
    for(const [x,y,word] of [[111,66,'Overcall'],[240,237,'Undercall']]){
      if(!points.some(p=>Math.abs(p.x-x)<42&&Math.abs(p.y-y)<15))
        frame.append(text(x,y,word,'territory'));
    }
  }
  s.append(frame);
  const markers=svg('g',{class:'surveyPins'}),rad=r.held>100?2.65:r.held>40?3.45:4.15;
  for(const pin of points){
    const {x,y,p,k}=pin;
    const mark=svg('g',{'data-row':k,class:'surveyPin',transform:'translate('+x+' '+y+')'},
      svg('title',{},'Actual '+val(p.actual)+' · Forecast '+val(p.predicted)),
      circ(.6,1.2,rad+.45,'cast'),circ(0,0,rad,'pinEdge'),circ(0,0,rad*.76,'pinFace'),
      circ(-rad*.21,-rad*.24,rad*.24,'sparkle'));
    markers.append(mark);
  }
  const current=svg('g',{class:'pinStandard','aria-hidden':'true'},circ(0,0,7.3,'pinHalo'),
    svg('path',{class:'pike',d:'M0 -5V-28'}),
    svg('path',{class:'pennant',d:'M0 -26Q5 -28 11 -25L19 -26L14 -20L19 -16Q13 -14 9 -17Q4 -18 0 -16Z'}),
    svg('path',{class:'blazon',d:'M5 -22L7 -25L9 -22L12 -21L9 -20L7 -18L5 -20L3 -21Z'}),circ(0,-28,1.5,'finial'));
  s.append(markers,current);
  s.addEventListener('click',e=>{
    const matrix=s.getScreenCTM();
    if(!matrix)return;
    const v=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    let best=18,found=null;
    for(const pin of points){const d=Math.hypot(pin.x-v.x,pin.y-v.y);if(d<best){best=d;found=pin}}
    if(found)select(found.k);
  });
  return {s,focus:k=>{
    const p=points[k];
    current.setAttribute('transform','translate('+p.x+' '+p.y+') scale('+(p.x>right-22?-1:1)+' '+(p.y<t+28?-1:1)+')');
  }};
}
export function campaignMap(o,r){
  const panel=h('section.chartPanel.campaign',{role:'group','aria-label':'Inspect held-out forecasts'});
  const sheet=h('div.parchment'),key=h('div.mapLegend'),readout=h('div.pinDetails',{'aria-live':'polite','aria-atomic':'true'});
  let mode=0,k=0,field;
  const tabs=['Campaign map','Residual'].map((s,i)=>h('button',{type:'button',on:{click:()=>draw(i)}},s));
  const step=(label,n)=>h('button.stepPin',{'aria-label':label,title:label,on:{click:()=>select(k+n)}},n<0?'‹':'›');
  function select(i){
    k=(i+r.held)%r.held;field.focus(k);
    const p=r.points[k];
    readout.replaceChildren(h('span.pinIndex','Pin '+(k+1)+' / '+r.held),
      h('span','Actual ',h('b',val(p.actual))),h('span',mode?'Residual ':'Forecast ',h('b',val(mode?p.actual-p.predicted:p.predicted))));
  }
  function draw(i){
    mode=i;
    tabs.forEach((el,index)=>el.setAttribute('aria-pressed',String(index===i)));
    field=chart(o,r,!!mode,select);
    sheet.replaceChildren(field.s);
    key.replaceChildren(h('i',{'aria-hidden':'true'}),mode?'Zero error · Residual = actual − forecast':'Line of accord · Forecast = actual');
    select(k);
  }
  panel.append(h('div.chartTabs',{role:'group','aria-label':'Chart view'},tabs),sheet,key,
    h('div.pinStepper',step('Previous test row',-1),readout,step('Next test row',1)));
  draw(0);return panel;
}
