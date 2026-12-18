import {depthPass} from './depth.js?v=measure';
import {stage} from './view.js';
import {studio} from './oils.js?v=elector';
import {judgmentCourt} from './court.js';
import {air} from './wind.js';
import {firmament} from './sky.js';
import {citadel} from './bastion.js';
import {age,burnished,smokeBank} from './ruin.js';
import {sculpt,fieldLayout} from './host.js?v=measure';
import {stride} from './pose.js?v=measure';
import {exposure,shadows} from './footing.js';
import {ensemble} from './measure.js';
const {sin,cos,floor,abs,PI,max,min}=Math, tau=PI*2;
let seed=731;
function r(a=1,b){seed=(seed*16807)%2147483647;return b===undefined?(seed-1)/2147483646*a:a+(seed-1)/2147483646*(b-a)}
const pick=a=>a[floor(r(a.length))];
const k='#0e0c17',voids='#090811',iron='#312837',rust='#7b4834',darkGold='#68402b',gold='#bc7d3f',sun='#f4c779',white='#fff0bc',maroon='#461323',blood='#841928',red='#cb3028';
function rect(c,x,y,w,h=1){g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))}
function line(c,x,y,X,Y,w=1){g.lineWidth=w;g.beginPath();g.moveTo(Math.round(x)+.5,Math.round(y)+.5);g.lineTo(Math.round(X)+.5,Math.round(Y)+.5);g.strokeStyle=c;g.stroke()}
function path(d,c,s,w=1){let p=typeof d==='object'?d:new Path2D(d);if(c){g.fillStyle=c;g.fill(p)}if(s){g.strokeStyle=s;g.lineWidth=w;g.stroke(p)}}
function poly(c,...pts){const p=new Path2D();for(let i=0;i<pts.length;i+=2)p.lineTo(pts[i],pts[i+1]);p.closePath();path(p,c)}
function ell(c,x,y,rx,ry=rx,s,w=1){const p=new Path2D();p.ellipse(x,y,Math.abs(rx),Math.abs(ry),0,0,tau);path(p,c,s,w)}
function local(x,y,fn,sx=1,sy=sx,a=0){g.save();g.translate(x,y);g.rotate(a);g.scale(sx,sy);fn();g.restore()}
function opacity(v,f){g.save();g.globalAlpha*=v;f();g.restore()}
function grad(x,y,X,Y,...cs){const l=g.createLinearGradient(x,y,X,Y);cs.forEach((c,i)=>l.addColorStop(i/(cs.length-1),c));return l}
function glow(x,y,r,c,alpha=1,dy=1){g.save();g.translate(x,y);g.scale(1,dy);g.globalCompositeOperation='screen';g.globalAlpha*=alpha;const l=g.createRadialGradient(0,0,0,0,0,r);l.addColorStop(0,c);l.addColorStop(.34,c+'85');l.addColorStop(1,c+'00');g.fillStyle=l;g.fillRect(-r,-r,r*2,r*2);g.restore()}
function diamond(x,y,w,h,c,s){path('M'+x+' '+(y-h)+'l'+w+' '+h+' -'+w+' '+h+' -'+w+' -'+h+'Z',c,s)}
function deco(x,y,d,h,c=gold){diamond(x,y,d,h,c);diamond(x,y,d*.55,h*.68,k);diamond(x,y,d*.21,h*.36,sun)}

const W=864,H=540;
let g;
const A='#ffd793',B='#ae6339',C='#241629',D='#71443b',night='#0c0b14',steel='#545366',frost='#a2afb1',rim='#fff6d2',rose='#b32429';
function stroke(c,d,w=1){path(d,null,c,w)}
function layer(draw,w=W,h=H){
 const prev=g,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 g=canvas.getContext('2d',{willReadFrequently:true});g.imageSmoothingEnabled=false;
 try{draw();return canvas}finally{g=prev}
}
function texture(amount=1){
 const w=g.canvas.width,h=g.canvas.height,f=g.getImageData(0,0,w,h),p=f.data;
 for(let i=0;i<p.length;i+=4){
   if(!p[i+3])continue;
   const x=i/4%w,y=floor(i/(w*4)),z=(((x+y)&1)*6-3+r(-5,5))*amount;
   for(let j=0;j<3;j++)p[i+j]=Math.round((p[i+j]+z)/7)*7;
 }
 g.putImageData(f,0,0)
}
function clipped(d,fn){g.save();g.clip(new Path2D(d));fn();g.restore()}
function spike(x,y,rad,c){diamond(x,y,1,rad,c);diamond(x,y,rad*.7,.87,c)}
function sunwheel(x,y,radius,eclipse=false){
  glow(x,y,radius*2.7,eclipse?'#ef6120':'#ff9628',.92);
  const R=radius;
  for(let i=0;i<417;i++){
    let a=r(tau),d=R*r(1.09,1.9);
    opacity(r(.09,.62),()=>line(i%2?sun:A,x+cos(a)*R,y+sin(a)*R,x+cos(a)*d,y+sin(a)*d))
  }
  ell(eclipse?'#f57435':'#ffc265',x,y,R,R,white);
  for(let i=0;i<64;i++){
    local(x,y,()=>{
      const d=i%4===0?26:i%2?6:15;
      line(sun,0,R,0,R+d);
      if(i%2===0)diamond(0,R+8,1,d*.44,A);
      if(i%4===0){diamond(0,R+18,3,6,rust,sun);rect(white,0,R+16,1,4)}
    },1,1,tau*i/64)
  }
  for(const m of [-9,-6,-1,3,8])ell(null,x,y,R+m,R+m,white,m===3?1.4:.68);
  for(let j=0;j<128;j++)rect(rust,x+(R-4)*cos(tau*j/128),y+(R-4)*sin(tau*j/128),1);
  ell(eclipse?'#4b1923':'#ffe4a3',x,y,R-11,R-11,white,1.34);
  if(eclipse)ell(grad(0,y-R,0,y+R,'#200e20','#401324','#b83524'),x+1,y-4,R-14)
  glow(x,y+R*.69,R*.83,eclipse?'#ff2800':'#ffb954',.79);
}
function spire(x,y,w,h,c,m,lit) {
 const a=y-h,b=h*r(.23,.57);
 rect(c,x-w/2,a,w,h);rect(m,x-w/2,a,w*.23,h);
 for(let i=0;i<5;i++)rect(c,x-w/2+i*w/4,a-w/4,w/5,w*.4);
 poly(c,x-w*.64,a,x+w*.64,a,x,a-b);poly(m,x-w*.66,a,x-w*.21,a,x,a-b);
 rect(c,x,a-b-7,1,10);rect(c,x-1,a-b-4,4);
 for(let j=0;j<h/12;j++){
   for(let i=-1;i<=1;i++)rect(r()<.22?lit:m,x+w*i*.29,a+4+12*j,1,3);
   if(j%2===0)rect(m,x-w*.55,a+10+12*j,w*1.1)
 }
}
function fortress(x,y,s,c,m,l){
 local(x,y,()=>{
  for(let i=0;i<21;i++){
    const xx=i*9-90,h=45+r(10,60)-abs(xx)*.69;
    spire(xx,0,r(6,16),h,c,m,l);
  }
  for(let i=-3;i<4;i++){
    const xx=i*18,h=120-abs(i)*22;
    spire(xx,0,i===0?24:13,h,c,m,l);
    for(let d of [-1,1]){
      path('M'+xx+' '+(-h+16)+'q'+(1*d)+' 32 '+(d*31)+' 52L'+xx+' '+(-h+73),c);
    }
  }
  rect(c,-33,-54,66,64);
  for(let j=-2;j<=2;j++){
    rect(m,j*12-4,-43,8,47);rect(c,j*12-2,-41,5,45);
    line(l,j*12,-35,j*12,-26)
  }
 },s)
}
function crest(x,y,size,c,blue=false){
 local(x,y,()=>{
   for(const d of [-1,1])local(0,0,()=>{
     if(blue){path('M1 8L9 -3L13 -10L10 2L16 0L10 6L4 9L10 11L3 11L1 16Z',c);return}
     for(let j=0;j<4;j++)poly(c,2,4+j*3,18-j*2,-7+j*5,14-j*2,1+j*4,3,7+j*3);
   },d,1);
   diamond(0,3,3.2,17,c);diamond(0,2,1.25,6,blue?night:maroon);
   if(!blue)poly(c,-7,-4,-8,-12,-3,-8,0,-14,3,-8,8,-12,6,-4)
 },size)
}
function landscape(battle){
 seed=915;
 const cx=battle?429:411;
 rect(grad(0,19,0,445,'#100d1e','#301d32','#a33230','#ea6735','#ffbd67','#9c4637','#251326','#120e1a'),0,0,W,H);
 // Scalloped banks of smoke lit from the horizon.
 for(let i=0;i<240;i++){
   const x=r(-45,931),y=r(0,225),w=r(14,119);
   for(let j=0;j<13;j++){
     const xx=x+r(-w,w), yy=y+r(-9,9);
     opacity(r(.04,.19),()=>ell(j%6===0?'#ff9454':'#301527',xx,yy,r(6,45),r(1,14)))
   }
 }
 sunwheel(cx,161,battle?68:104,battle);
 funeralSun(cx,161,battle?68:104);
 for(let i=0;i<850;i++){
   let x=r(W),y=r(45,266);
   opacity(r(.056,.39),()=>rect(pick(['#ffc557','#4c1723','#ff8255']),x,y,r(3,78),r(.3,1.82)))
 }
 for(let i=0;i<3;i++){
   let v=0;
   for(let x=0;x<W;x++){
     v=v*.96+r(-3,3);
     let y=229+i*30+v-abs(x-cx)*.187+sin(x/39)*16+sin(x/13)*4;
     rect(['#8d4141','#68323b','#341d2c'][i],x,y,1,348-y);
   }
 }
 for(let i=0;i<99;i++)spire(r(10,854),282,r(6,16),r(8,73),'#66313b','#a54e39','#ffba61');
 fortress(battle?642:551,battle?246:280,battle?1.08:.98,'#502637','#743336',sun);
 citadel(g,battle?606:568,battle?251:276,battle?.846:.655,1);
 fortress(battle?149:257,254,.807,'#5e2730','#903833',A);
 citadel(g,battle?229:295,256,battle?.635:.568,-1);
 // Crumbling viaduct.
 for(let i=-12;i<=12;i++){
   let x=cx+i*42,y=233+abs(i)*2;
   if(i===0||i===1||i===-4)continue;
   path('M'+x+' 325 V'+y+' h42v75h-4v-33 q0 -27 -18 -36 q-17 11 -16 36V325Z','#392033');
   rect('#b65639',x,y-1,42);rect('#341526',x-2,y+2,44,4)
 }
 for(let j=0;j<2;j++)for(let i=0;i<79;i++){
   const x=r(0,W);let y=263-abs(x-407)*.114+r(-7,8)+j*24;
   if(abs(x-cx)<135&&j===0)continue;
   spire(x,331,r(4,12),331-y,j?'#341726':'#4d2130',j?'#6d242c':'#964130','#ff973d')
 }
 glow(cx,228,295,'#ff8b31',.67,.34);
 for(let i=0;i<41;i++){
   const x=r(187,677),y=r(88,208);
   local(x,y,()=>path('M-6 -3Q-2 -3 0 -1Q3 -4 7 -4Q2 -2 0 2Q-3 -1 -6 -3',night),r(.36,1.34),r(.42,1.12),r(-.7,.7));
 }
 // Foreground
 rect(grad(0,269,0,511,'#76282c','#271324','#4b2728','#1c101c','#090913'),0,265,W,280);
 for(let i=0;i<3600;i++){
   let x=r(864),y=r(266,517);
   rect(pick(['#26111b','#6f302c','#21151e','#190d1a','#8c4331']),x,y,r(1,21),r(.45,2.04));
 }
 for(let i=0;i<266;i++){
   const x=r(0,864),y=r(431,535);
   line(night,x,y+4,x+r(-6,6),y-r(6,32),r(.7,3));
   if(i%6===0)glow(x,y,13,'#df280b',.58);
 }
 rect(grad(0,412,0,515,'#0b091300','#0b0913ef'),0,410,W,138);
 if(!battle){
   rect(grad(0,0,864,0,'#080810','#0b0911d1','#160f1500','#0a0811cf','#090811'),0,0,864,540)
 }else{
   for(const d of [-1,1])local(432,0,()=>{
     for(let j=0;j<33;j++){
       const x=r(200,444);
       line(night,x,385,x-r(2,53),r(125,269),r(1.5,3.6))
     }
   },d,1)
 }
 age(g,'field')
}


export function illuminate(canvas,war,getMode,gear,emit=()=>{}){
 burnished();const host=sculpt(gear,canvas.isConnected), smoke=smokeBank(),soil=rubble();
 let arm,field;
 const controls={gear,flash:0,speed:1,bounds:0,goals:0,spells:0,groups:0,hot:null,best:null,shock:-9,volley:-9,bolt:-9,nextBolt:14};
 function charge(t,energy){
   // The painted portrait carries no floating order glyphs.
   return;
   const {bounds,goals,spells,groups}=controls;
   const life=.74+sin(t*3.3)*.18;
   // Each active oath earns a jewel. Each equation lights a sigil.
   const gems=[[373,124],[445,262],[389,305],[503,174],[411,294],[477,258]];
   for(let i=0;i<Math.min(gems.length,goals+groups);i++){
     const [x,y]=gems[i];
     glow(x,y,23+energy*11,i<goals?'#fd2605':'#fa9c36',life*.6);
     spike(x,y,4.5+energy*3,white);
   }
   for(let n=0;n<Math.min(spells,9);n++){
     const x=311+n*29,y=108-n*(10.7-n*1.31)+sin(t+n)*2;
     glow(x,y,31,'#ff9120',.77);
     local(x,y,()=>{
       ell('#1f1217',0,0,10,10,gold,1.7);
       diamond(0,0,5,8,k,A);line(rim,-6,0,6,0);line(sun,0,-5,0,5);
       for(let i=0;i<8;i++)spike(13*cos(i*PI/4),13*sin(i*PI/4),2,A);
     },.93,.93,.13*sin(t+n))
   }
   const links=Math.min(10,bounds);
   for(let i=0;i<links;i++){
     const x=390+i*10,y=232+i*3.6+sin(i*.29)*7;
     glow(x,y,10,'#ff5b18',life);diamond(x,y,2.4,4.9,sun);diamond(x,y,1,2,white)
   }
 }

 const hits=[],ashes=[],marks=[];
 let still=null;
 const cast=ensemble(gear,()=>{still=null});
 const distant=depthPass(canvas,host,()=>{still=null});
 const court=judgmentCourt(canvas,()=>{still=null});
 let weatherTime=0;
 let old=0,time=0,last=new WeakMap(),pairs=[],paintId=0;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const diadem=new Image();
 diadem.src=new URL('./oils/rites/diadem.webp',import.meta.url).href;
 const oils=studio(canvas),sky=firmament(oils.horizon),camera=stage(canvas);g=oils.g;
 const atmos=Array.from({length:188},()=>[r(180,650),r(10,470),r(6,38),r(6),r(.4,1.25)]);
 const soot=Array.from({length:70},()=>[r(W),r(470),r(9,26),r(6),r(.12,.42)]);
 // Slow shafts of light turn behind the relic sun.
 function rays(cx,cy,t,strength){
   g.save();g.beginPath();g.rect(0,0,W,292);g.clip();g.globalCompositeOperation='screen';g.fillStyle='#ffb45a';
   for(let i=0;i<12;i++){
     const a=i*tau/12+t*.03,w=.04+.02*sin(i*5),len=360;
     g.globalAlpha=strength*(.05+.035*sin(t*.7+i*2.4));
     g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+cos(a-w)*len,cy+sin(a-w)*len);g.lineTo(cx+cos(a+w)*len,cy+sin(a+w)*len);g.closePath();g.fill()
   }
   g.restore()
 }
 // A distant wave reads as a brief flicker over the ridge. It sits
 // behind the painted ranks, leaving the upper sky and eclipse clear.
 function volley(){
   const age=time-controls.volley;
   if(age<0||age>2.95)return;
   const seed=war.generation||0,side=seed%2?1:-1;
   g.save();
   for(let i=0;i<8;i++){
     const t=(age-.117*i-.13*sin(i*31+seed))/(1.57+.21*cos(11*i));
     if(t<=0||t>=1)continue;
     const bend=sin(t*PI),reach=218+(i*47)%110,lift=41+15*sin(i*11+seed);
     const x=432+side*(44-reach*(1-t)-29*cos(i*7.11));
     const y=290+4*sin(i*4.4)-lift*bend;
     g.save();g.translate(x,y);g.scale(side,1);g.rotate(Math.atan2(-PI*lift*cos(t*PI),reach));
     const length=6.2+2.1*sin(i*5);
     const flick=grad(-length,0,0,0,'#52393200','#27191d','#22191c','#e8bb76');
     g.globalAlpha=.69*bend*bend;
     poly(flick,-length,0,-.6,-.61,1,0,-1,.44);
     g.restore()
   }
   g.restore()
 }
 function lightning(energy){
   if(energy>.78&&time>controls.nextBolt){controls.bolt=time;controls.nextBolt=time+10+Math.random()*16;emit('thunder')}
   const age=time-controls.bolt;
   if(age>.42)return;
   const flick=[.26,.05,.2,.1,.04][floor(age/.085)]||0;
   g.save();g.globalCompositeOperation='screen';g.globalAlpha=flick;rect('#ffd9b0',0,0,W,300);g.restore();
   if(age<.17){
     let x=170+(controls.bolt*977%1)*520,y=0;
     while(y<250){const nx=x+sin(y*.37+controls.bolt)*9+cos(y*1.3)*5,ny=y+13;line(rim,x,y,nx,ny);x=nx;y=ny}
   }
 }
 function mark([a,x,y,s,hx=x,top=y-70*s]){
   const best=a===controls.best;
   if(a===controls.selected){
     const color=a.side==='steel'?'#b1eeff':'#ffcd6d';
     const strength=reduce.matches?1:min(1,max(0,(controls.until-time)*2));
     opacity(strength,()=>{
       const d=max(s,.57),height=max(64*d,26);
       glow(x,y-height*.49,24*d,color,.46,2.35);
       ell(null,x,y,23*d,5*d,color,1);
       ell(null,x,y,27*d,6.2*d,color+'8f',.65);
       const start=y-height-13*d;
       const pool=grad(x,start-26*d,x,start,color+'00',color+'80');
       poly(pool,x-12*d,start-26*d,x+12*d,start-26*d,x+4*d,start,x-4*d,start);
       diamond(x,start,4*d,6*d,color,k);
       for(let j=0;j<9;j++){
          const v=reduce.matches?.4:(time*.52+j*.38)%1;
          const px=x+(j%2?-1:1)*d*(14+6*sin(j*5+v*3));
          rect(color,px,y-height*v,1,1.6)
       }
     })
   }
   if(best){
     glow(hx,top-2,9+3*s,'#ffb43c',.75);
     if(diadem.naturalWidth)local(hx,top+sin(time*3)*1.2,()=>{
       g.imageSmoothingEnabled=true;g.drawImage(diadem,-9,-10,18,11)
     },max(.88,s*.9))
   }
   if(a===controls.hot){
     ell(null,x,y,21*s,4.4*s,rim,1);
     local(hx,top-(best?10*max(.8,s*.9):0)+sin(time*6)*1.5,()=>{poly(k,-5,-7,5,-7,0,1);poly(rim,-3,-6,3,-6,0,-1)},max(.8,s*.8))
   }
 }
 function fly(x,y,c,num){
   for(let j=0;j<num;j++)ashes.push([x,y,r(-25,25),r(15,85),time,c,r(0,.2)])
 }
 // A second rule change can reverse a fall halfway down. Key by candidate
 // identity so replacing a generation can release its old animation records.
 function figure(a){
   let pos=last.get(a);
   if(!pos){
     pos=a.recruit&&!a.reason?{dead:false,changed:time,start:1,rising:true}:{dead:false,changed:-5,start:0};
     last.set(a,pos)
   }
   const dead=!!a.reason;
   if(pos.now===time&&pos.dead===dead)return pos;
   pos.now=time;
   pos.depth=reduce.matches?+dead:min(1,max(0,pos.start+(pos.dead?1:-1)*(time-pos.changed)/.98));
   if(pos.dead!==dead){
     // Use the full recovery once down. For another edit mid-gesture
     // retrace only the interrupted part so the silhouette cannot pop.
     if(pos.depth===1)pos.rising=true;
     if(pos.depth===0)pos.rising=false;
     pos.dead=dead;pos.changed=time;pos.start=pos.depth
   }
   return pos
 }
 // A fallen knight holds its ground, then finishes the interrupted approach
 // when the rule is lifted. Both sides wait until their feet have settled.
 function exchange(i,t){
   const pair=pairs[i]??={};
   // A rule edit can change either participant while the clock is paused.
   // Share travel only within the current paint, including its fallback.
   if(pair.paintId===paintId)return pair;
   pair.paintId=paintId;
   const pace=1.49+.13*sin(i*5.79);
   function travel(a){
     if(!a)return null;
     const pos=figure(a),down=pos.dead||pos.depth>0;
     if(pos.pair!==pair||reduce.matches){
       pos.pair=pair;
       pos.elapsed=reduce.matches||down?2/pace+.22:max(0,t-controls.arrived)
     }else if(!down)pos.elapsed+=max(0,t-pos.tick);
     pos.tick=t;
     const progress=pos.elapsed-2/pace;
     const walk=min(2,pos.elapsed*pace);
     return {progress,walk,ready:!down&&progress>=.21}
   }
   const left=war.guard[i],right=war.horde[i];
   pair.gold=travel(left);pair.steel=travel(right);
   if(!pair.gold?.ready||!pair.steel?.ready){
     pair.start=undefined;pair.engaged=false;pair.rang=null;
     return pair
   }
   pair.start??=t+(i*13%17)*.048;
   pair.engaged=reduce.matches||t>=pair.start;
   return pair
 }
 // One depth-sorted image for each duet, two live plan identities. A new
 // wave can replace a plan without resetting either actor or the soundtrack.
 function perform(j,pair,a,b,center,y,s,motion){
   const scene=cast.sample(j,motion-pair.start,reduce.matches);
   if(!scene)return false;
   const unit=s*.514*fieldLayout.zoom,ff=scene.info;
   for(let side=0;side<2;side++){
     const actor=side?b:a,k=side*8+1;
     const x=center+ff[k]*unit,head=center+ff[k+2]*unit;
     const foot=center+(ff[k+4]+ff[k+6])*.5*unit;
     const shift=min(40,max(-40,(foot-432)*.16));
     local(foot,y,()=>{
       poly(grad(0,-1,0,21,'#0b07127a','#130a1434','#150a1000'),-10,-1,10,-1,shift+17,21,shift-17,21)
     },s);
     ell('#07050866',foot,y,18*s,2.1*s);
     for(let t=k+4;t<k+8;t+=2){
       if(ff[t+1]>0)opacity(ff[t+1],()=>ell('#09060be3',center+ff[t]*unit,y,8.7*unit,1.27*s))
     }
     hits.push({a:actor,x,y:y-ff[k+1]*unit*.81,s});
     if(actor===controls.hot||actor===controls.best||actor===controls.selected){
       marks.push([actor,x,y,s,head,y-(ff[k+3]+6)*unit])
     }
   }
   scene.paint(g,center,y,unit);
   if(scene.cue){
     const [,px,py,intensity]=scene.cue;
     const hit=center+px*unit,h=y-py*unit,q=scene.life;
     if(pair.rang!==scene.token&&!war.paused){
       pair.rang=scene.token;fly(hit,h,sun,3+floor(intensity*7));
       emit('clash',{pan:(center-432)/480,gain:(j===2?1:.63)*(.31+.83*intensity)})
     }
     glow(hit,h,16+intensity*18,'#ff9528',(1-q)*(.47+.53*intensity));
     opacity((1-q)*(.5+.5*intensity),()=>{
       spike(hit,h,7+intensity*8,rim);
       for(let k=0;k<4+intensity*8;k++){
         const u=cos(k*5+px)*(14+13*intensity),v=sin(k*5+py)*20;
         line(k%3?sun:white,hit+u*q,h+v*q,hit+u*(q+.19),h+v*(q+.19))
       }
     })
   }
   return true
 }
 function troop(a,i,x,y,s,b,battle,t){
   if(!a)return;
   const {dead,depth,changed,rising}=figure(a);
   const dt=reduce.matches?5:time-changed;
   const front=i>=(battle?115:110);
   const scale=s*(front?.514:.505);
   const beat=battle&&front&&exchange(i,t);
   const falling=dead||depth>0;
   let form='watch',phase=(t*(.216+.028*sin(5.76*i))+i*.163+(b?.35:0))%1;
   if(beat){
     const {walk,progress}=b?beat.steel:beat.gold;
     // Freeze that same planted root when a rule interrupts a stride.
     const offset=exposure('march',walk%1).offset;
     x+=(b?1:-1)*((2-walk)*stride-offset)*scale*fieldLayout.zoom;
     if(walk<2){form='march';phase=walk%1}
     else if(progress<.21){form='land';phase=progress/.21}
   }
   if(falling){form=rising?'rise':'fall';phase=rising?1-depth:depth}
   if(dt===0)fly(x,y-10,dead?'#f96534':'#82ffcc',front?16:7);
   if(!front){
     const anchor=distant.add(i,x,y,s,b,battle,form,phase,depth,t,reduce.matches?5:t-controls.arrived);
     if(!dead&&anchor){
       const px=anchor?.X??x,py=anchor?.y??y;
       const size=anchor?.Y!=null?max(.30,(py-anchor.Y)/62):s;
       hits.push({a,x:px,y:py-(30-21*depth)*size,s:size,distant:true});
       if(a===controls.hot||a===controls.best||a===controls.selected)marks.push([a,px,py,size])
     }
     return
   }
   const {step}=exposure(form,phase);
   const unit=scale*fieldLayout.zoom;
   const variant=form==='watch'?[2,0,1,0,2,1,2,0,1,2][i%10]:b?i%3:0;
   if(dt<.83){
     const hue=dead?'#ff4518':'#67ffbd';
     glow(x,y-17,28*s,hue,.8*(1-dt/.83),2.14);
     if(!dead)line('#b1ffdb',x,y-4,x,y-94*s,1)
   }
   {
     // Eclipse backlight. A long cast shadow and two tight contact shadows
     // sit in the ruts, with the warmer, lit side facing the centre.
     local(x,y,()=>{
       const tail=18+23*depth;
       const taper=grad(0,-1,0,tail,'#0b0712d0','#130a14a0','#150a1000');
       const shift=min(40,max(-40,(x-432)*.16));
       poly(taper,-11,-1,11,-1,shift+19,tail,shift-20,tail);
       const feet=shadows(form,step,variant);
       for(const f of feet)if(f)ell('#0b0711d5',(b?-1:1)*f[0]*unit/s,0,f[1]*unit/s,1.13)
     },s)
   }
   ell('#07050899',x,y,(16+15*depth)*s,2.2*s);
   g.save();
   if(falling)g.globalAlpha=1-depth*.28;
   if(!battle||!cast.single(g,b,form,step,x,y,unit)){
     const pose=host.pose(b,form,step,variant);
     g.translate(x,y);g.scale(b?-1:1,1);
     const ox=-fieldLayout.x*scale,oy=-fieldLayout.y*scale,w=fieldLayout.width*scale,h=fieldLayout.height*scale;
     if(pose?.sheet)g.drawImage(pose.sheet,pose.x,pose.y,pose.w,pose.h,ox,oy,w,h);
     else if(pose)g.drawImage(pose,ox,oy,w,h);
   }
   g.restore();
   if(!dead){hits.push({a,x,y:y-(30-21*depth)*s,s});if(a===controls.hot||a===controls.best||a===controls.selected)marks.push([a,x,y,s])}
 }
 function haze(t,y,strength){
    g.save();g.globalCompositeOperation='screen';g.globalAlpha=strength;
    const dx=76*sin(t*.27);
    for(let i=0;i<3;i++)g.drawImage(smoke,-130+i*369+dx,y+14*sin(i*4+t*.7),587,107);
    g.restore()
 }
 function frame(now){
   requestAnimationFrame(frame);
   if(document.hidden||document.body.classList.contains('gated')||getMode()==='sheet'||(reduce.matches&&now-old<160))return;
   let dt=Math.min(.1,(now-old)/1000);
   old=now;
   if(war.paused)dt=0;
   time+=dt;
   let battle=getMode()==='battle';
   ++paintId;
   if(battle)cast.prepare();
   const t=reduce.matches?1.18:time;
   if(!war.paused)controls.tick=(controls.tick||0)+dt*controls.speed;
   const motion=reduce.matches?.8:controls.tick||0;
   if(controls.selected&&time>=controls.until)controls.selected=null;
   const energy=war.pressure*.01;
   const view=camera.compose(battle);
   court.step(war,battle,dt,reduce.matches);
   // Keep the last complete painting while paused. A new pointer target,
   // camera, wave or edit must still be able to wake the canvas.
   if(war.paused){
     if(still&&still.view===view&&still.battle===battle&&still.hot===controls.hot&&
        still.guard===war.guard&&still.horde===war.horde&&still.energy===energy)return;
     still={view,battle,hot:controls.hot,guard:war.guard,horde:war.horde,energy}
   }else still=null;
   const flank=Math.max(0,Math.ceil((view.width-W)/2)+2);
   const battleSpan=min(1720,max(575,view.width));
   const armSpan=min(1110,max(396,view.width*.546));
   // The sky extends into the wings. Carry the ground through the same window.
   g.fillStyle='#09070c';g.fillRect(view.left-2,view.top-2,view.width+4,view.height+4);

   hits.length=0;marks.length=0;
   const painted=oils.backdrop(battle,war,gear,time,dt,reduce.matches);
   if(!painted)g.drawImage(battle?(field??=layer(()=>landscape(true))):(arm??=layer(()=>landscape(false))),0,0);
   if(battle&&!reduce.matches&&!war.paused)weatherTime+=dt;
   const wind=battle?air(weatherTime):null;
   distant.begin(g,battle,view,wind,motion,reduce.matches?5:motion-controls.arrived,time,war.paused);
   let indoors=0;
   if(battle){
     if(!court.covered){
       sky(g,wind,view,energy,dt,reduce.matches,war.paused);
       oils.earth()
     }
     distant.backdrop(g,wind,view,court.covered);
     indoors=court.paint(g);
     if(indoors&&!reduce.matches){
       // Light from the two surviving braziers falls into the drifting ash.
       for(const x of [251,611]){
         const flicker=.11+.035*sin(t*3+x)+.019*sin(t*8.2-x*.8);
         glow(x,216,39,'#ff7329',indoors*flicker,.86)
       }
     }
   }
   controls.best=war.activeGoals?war.ranked[0]:null;
   if(!reduce.matches&&!indoors){if(!painted)rays(battle?429:411,161,t,.55+energy*.6);if(!war.paused)lightning(energy)}
   if(!painted&&!indoors)glow(418,188,227,energy>.79?'#ff2100':'#fc4c09',.055+energy*.23+sin(t*2)*.044)
   if(!battle){

     if(oils.returning<.16)charge(t,energy);
     rect(grad(0,277,0,393,'#10091200','#210f15bc','#100d17'),-flank,277,W+2*flank,157);
     glow(434,373,211,'#f54214',.53,.255);
     // Let the steel catch the fire in the sky. The eyes stay dark.
     if(oils.returning<.16)glow(499,156,38+43*energy,'#ff631e',energy*(.14+.033*sin(t*3.6)),.78);
     for(let i=0;i<min(110,war.guard.length);i++){
       let row=floor(i/22),col=i%22;
       const x=432+(col-10.7)*armSpan/22+row%2*9+3*sin(i*37);
       const y=343+row*11.3+abs(col-10.5)*1.1+3*sin(i*6.73)+5*sin(x*.033+row);
       troop(war.guard[i],i,x,y,.41+row*.085+.032*sin(i*3.4),false,false,motion)
     }
     distant.paint(g);
     rect(grad(0,290,0,401,'#0c071000','#18060d75','#08060bd6'),-flank,290,W+2*flank,111);
     haze(t,306,.62);
     glow(391,365,268,'#f05e24',.16,.249);
     rect(grad(0,337,0,407,'#0a091000','#100815d6'),-flank,337,W+2*flank,70);
     g.drawImage(soil,0,-8);
     for(let i=110;i<war.guard.length;i++){
       const j=i-110;
       troop(war.guard[i],i,432+(j-4.5+.119*sin(j*13.74))*armSpan/9.35,414+7*cos(i*2.2),1.06+sin(i*5.7)*.074,false,false,motion)
     }
     haze(t+11,354,.26);rect(grad(0,395,0,483,'#0b081000','#0b080fcf','#090811'),-flank,395,W+2*flank,101)
   }else{
     
     if(!reduce.matches&&!indoors)volley();
     for(let row=0;row<5;row++){
       const sc=.53+row*.125;
       for(let col=22;col>=0;col--){
         const i=row*23+col;
         const offset=14*sc+col*(battleSpan/46)+sin(i*.51)*4;
         for(const d of [-1,1]){
           const blue=d>0;
           const a=(blue?war.horde:war.guard)[i];
           const x=432+sin(row*18)*23+d*offset+sin((i+7*d)*3.51)*3;
           const y=289+row*20.9+5.3*sin(i*24+d)+8*sin(x*.022+row*.47)-6*cos(x*.009+.67*row);
           troop(a,i,x,y,sc+.055*sin(i*4.12),blue,true,motion)
         }
       }
       if(row===1||row===4){
          distant.paint(g);
          if(row===1){
            distant.bank(g,1);
            rect(grad(0,215,0,326,'#c2744c00','#ca8b5323','#4e2d200c'),-flank,215,W+2*flank,111)
          }
          else glow(432,356,376,'#b36635',.11,.135)
       }
     }
     rect(grad(0,276,0,401,'#120a1800','#170f19a6','#160b1478','#160b1400'),-flank,276,W+2*flank,125);
     glow(447,338,415,'#98321c',.32,.12);
     haze(t,309,.41);
     // Beyond the panorama, carry the horizon glazes out into darkness.
     // This only touches the wings outside the ordinary camera.
     if(view.width>1370){
       for(const d of [-1,1])local(432,0,()=>{
         rect(grad(685,0,954,0,'#09070c00','#09070c49','#09070c'),685,view.top-2,view.width*.5-681,view.height+4)
       },d,1)
     }
     // Five duels cross the front line. Each pair is one guard and its challenger.
     for(const j of [0,4,1,3,2]){
       const i=j+115, beat=exchange(i,motion);
       const center=432+(j-2)*(max(813,battleSpan)/5)+sin(j*4)*9;
       const scale=[1.26,1.44,1.67,1.25,1.48][j];
       const y=[397,411,425,387,413][j];
       const dx=55*.514*fieldLayout.zoom*scale;
       const a=war.guard[i],c=war.horde[i];
       if(beat.engaged&&perform(j,beat,a,c,center,y,scale,motion))continue;
       troop(a,i,center-dx,y,scale,false,true,motion);
       troop(c,i,center+dx,y,scale,true,true,motion);
     }
     haze(t+3,368,.22);
     rect(grad(0,414,0,477,'#0c081000','#0b0813a3','#0b0813'),-flank,414,W+2*flank,170);
   }
   distant.end();
   marks.forEach(mark);
   if(!reduce.matches){
     for(const [x0,y0,v,p,alpha] of soot){
       const x=(x0+t*7+sin(t*.8+p)*12)%W,y=(y0+t*v)%470;
       opacity(alpha,()=>rect('#c3b0a1',x,y,1,1))
     }
     const echo=(time-controls.shock)/1.25;
     if(echo>=0&&echo<1)glow(432,battle?347:373,168+236*echo,'#c28044',.21*sin(PI*echo),.15)
   }
   for(const [x0,y0,vy,p,amp] of atmos){
     let x=x0+(battle?(x0-425)*.68:0)+sin(t+p)*14,y=478-(y0+t*vy)%451;
     if(y<71)continue;
     const alive=amp*(.5+.42*sin(p+t*4));
     opacity(alive,()=>{if(amp>1.05)glow(x,y,6,'#ff4412',.81);rect(p>4?sun:'#ed5425',x,y,1,amp+energy)})
   }
   for(let i=ashes.length-1;i>=0;i--){
     const [x,y,dx,dy,start,c,delay]=ashes[i],life=time-start-delay;
     if(life<0)continue;
     if(life>1){ashes.splice(i,1);continue}
     opacity(1-life,()=>rect(c,x+dx*life,y-dy*life,2,2))
   }
   if(controls.flash>time)glow(416,217,310,'#ffb853',(controls.flash-time)*.68);
 }
 controls.arrived=-3;
 requestAnimationFrame(frame);
 return {
   icon(type,i=0){
     const name=['helm','plate','weapon'].includes(type)?type+'-'+i:type;
     return new URL('./oils/gear/'+name+'.webp'+(type==='weapon'?'?v=elector':''),import.meta.url).href;
   },
   equip(update){
     still=null;Object.assign(gear,update);
     host.change();cast.change();controls.flash=time+.5;
     if(!reduce.matches)fly(430,302,sun,38);
   },
   orders(bounds,goals,spells,groups){
     still=null;
     if(war.paused)distant.invalidate();
     if(controls.spells<spells||controls.goals<goals)controls.flash=time+.36;
     Object.assign(controls,{bounds,goals,spells,groups})
   },
   pose(i=0){return host.pose(false,'watch',i,0)},
   reset(){still=null;controls.selected=null;distant.invalidate();last=new WeakMap();pairs=[]},
   march(){still=null;pairs=[];cast.prepare();controls.arrived=reduce.matches?-10:(controls.tick||0)},
   speed(v){controls.speed=v},
   pick(clientX,clientY){return this.spot(clientX,clientY)?.a},
   // What lies under the pointer: a knight, the commander's portrait, or nothing.
   spot(clientX,clientY,hover=false){
     const box=canvas.getBoundingClientRect();
     const {x,y}=camera.unproject(box,clientX,clientY);
     // Broad rear strokes overlap. Favour the nearest centre within the
     // crowd, keeping a foreground figure in front of every distant plan.
     let pt,nearest=Infinity;
     for(let i=hits.length-1;i>=0;i--){
       const h=hits[i],dx=(x-h.x)/h.s,dy=(y-h.y)/h.s;
       if(abs(dx)>=17||abs(dy)>=34)continue;
       if(!h.distant){pt=h;break}
       const d=dx*dx+dy*dy*.52;
       if(d<nearest){nearest=d;pt=h}
     }
     if(hover)controls.hot=pt?.a||null;
     if(pt)return {a:pt.a,...camera.project(box,pt.x,pt.y-44*pt.s)};
     return getMode()==='arm'&&x>305&&x<560&&y>72&&y<300?{portrait:true}:null
   },
   calm(){controls.hot=null},
   spotlight(a){
     still=null;controls.hot=null;controls.selected=a;controls.until=Infinity
   },
   release(){
     if(!controls.selected)return;
     still=null;controls.until=time+2.4;
     if(war.paused||reduce.matches)controls.selected=null
   },
   // A pulse of light over the field. Arrows answer each new wave.
   pulse(kind){
     still=null;
     if(kind==='rise'){oils.reprieve(time);return}
     controls.flash=time+(kind==='finish'?.68:.14);controls.shock=time;
     if(kind==='wave')controls.volley=time;
     if(kind==='finish'&&!reduce.matches)for(let i=0;i<5;i++)fly(150+i*140,300,sun,14)
   }
 }
}


// Ash and crimson ink. Long runs hang from dents and the lower hem.
function spatter(x,y,w,vy,n=67,trail=true,paint='#650910'){
 local(x,y,()=>{
   const drops=[[0,0,3.8]];
   for(let i=0;i<n;i++){
     const a=r(tau),d=r()**1.45;
     const dx=cos(a)*w*d,dy=sin(a)*vy*d-dx*.56;
     drops.push([dx,dy,(1.2-d)*r(.42,1.93)])
   }
   for(const [dx,dy,a] of drops){
     const color=a>1.6?paint:pick([paint,'#38050b','#240b10','#920c14']);
     ell(color,dx,dy,a,a*r(.5,1.42));
     if(a>1.58)rect('#c04226',dx-a*.43,dy-a*.62,1,1)
   }
   if(trail)for(let i=0;i<4;i++){
     const a=r(-6,7),b=r(1,6),l=r(6,27);
     line(paint,a,b,a-2,l,1.6);
     ell(paint,a-2,l,1,2.44);
     rect('#b6301b',a-2,l,1)
   }
 })
}
function scoreIron(ctx){
 // Incisions follow the gear surface. A bright lip sits against each cut.
 ctx.save();ctx.globalCompositeOperation='source-atop';
 seed=62017;
 for(const [x,y,size] of [[421,142,41],[341,275,47],[542,230,22],[471,272,19]]){
   for(let i=0;i<24;i++){
     const dx=x+r(-size,size),dy=y+r(-size,size),d=r(3,20),off=r(-5,3);
     opacity(r(.28,.88),()=>{
        line('#100a10',dx,dy,dx-d*.55+off,dy+d,1.4);
        line(i%3?B:rim,dx+1,dy,dx-d*.52+off+1,dy+d,.66)
     })
   }
 }
 function split(a,b,c,d){
   path('M'+a+' '+b+'l-3 12 2 1 -9 8 -1 6L'+c+' '+d+'l4 -17 -2 6 5 -10Z','#140a10');
   line('#ffe3a4',a-3,b+12,a-1,b+1,.88)
 }
 split(430,123,415,155);
 split(370,243,343,287);
 split(477,181,456,215);
 // Rust-coloured deposits at the hanging cheek chains and breast.
 opacity(.9,()=>{
   spatter(407,185,16,9,53);
   spatter(352,290,51,13,123);
   spatter(450,230,10,6,31);
   spatter(543,220,26,13,72);
   spatter(462,272,36,15,58,false);
   spatter(374,231,44,8,53,false)
 });
 // Thin dried streaks below the visor.
 for(let i=0;i<6;i++){
   const x=427+i*4.8,y=184+1.7*i,d=r(3,19);
   line(i%2?'#811413':'#370910',x,y,x+r(-1,3),y+d,1.04);
 }
 ctx.restore()
}
function funeralSun(x,y,radius){
 ell(grad(x,y-radius,x,y+radius,'#100910','#230b0c','#581c16'),x,y,radius-10);
 // Spiked relic ring around a cinder-dark occlusion.
 for(let i=0;i<370;i++){
   let a=r(tau),R=radius+r(-7,10),d=r(-.4,.4);
   const length=r(5,22)+(i%13===0?31:0);
   opacity(r(.17,.8),()=>{
     line(i%4===0?white:gold,x+cos(a)*(R-5),y+sin(a)*(R-5),x+cos(a)*(R+length)+d,y+sin(a)*(R+length),i%17?.83:1.83)
   })
 }
 for(let i=0;i<21;i++)local(x,y,()=>{
   line(B,0,-radius+18,0,-radius-16,.85);
   diamond(0,-radius+14,2,6,'#af5d28',darkGold);
   rect(sun,-1,-radius+13,2,3)
 },1,1,i*tau/21);
 glow(x+radius*.78,y-36,66,'#fe621a',.6)
}
function rubble(){
 const ground=layer(()=>{
   seed=93;
   for(let i=0;i<2530;i++){
     const x=r(0,864),y=r(400,487);
     opacity(r(.33,.73),()=>{
       const d=r(.41,4);
       poly(pick(['#110a0c','#261319','#24121a','#0a0709']),x-d*2,y,x,y-d,x+d*2,y);
       rect(i%18?'#612014':'#d45626',x,y-d,r(1,d+1),.72)
     })
   }
   for(let i=0;i<220;i++){
     const x=r(W),y=r(420,462);
     line('#130a0b',x,y,x+r(-13,16),y-r(4,24),r(.8,2.4))
   }
   // A broken procession of votive stakes sinks into the mud.
   for(const x of [39,87,170,218,621,711,742,793,838]){
     const y=r(421,446),h=r(16,44);
     local(x,y,()=>{
       rect('#0a080c',-2,-h,5,h+4);
       rect('#0b060a',-10,-h+6,21,3);
       rect('#552319',-2,-h,1,h-5);
       rect('#7a391f',-9,-h+6,17,1);
       line('#10090c',3,-h+7,8,-h+22,2);
     },1,1,r(-.4,.41))
   }
   for(let i=0;i<7;i++)opacity(.62,()=>spatter(r(66,811),r(416,450),33,7,43,false));
 });return ground
}
