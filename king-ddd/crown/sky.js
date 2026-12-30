import {random,drift,air} from './wind.js';
const {sin,cos,PI,abs,floor,max,min,sqrt}=Math;
const clamp=x=>min(1,max(0,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));
const ramp=(t,k)=>drift(t,k)*2-1;
const TAU=2*PI;
// Four studies from Cole, Denis and Ruisdael. Read the masses of paint once,
// keeping the darker half-tones at the edges of the cloud. The atmosphere
// changes temperature with the sky and loses contrast toward the valley.
function clouds(){
 const image=new Image(),banks=[];
 const sheet=document.createElement('canvas'),mist=sheet.getContext('2d');
 const height=306;
 sheet.height=height;
 image.onload=()=>{
   const w=384,h=256;
   for(let n=0;n<4;n++){
     const c=document.createElement('canvas');c.width=w;c.height=h;
     const g=c.getContext('2d',{willReadFrequently:true});
     g.drawImage(image,(n%2)*768,floor(n/2)*512,768,512,0,0,w,h);
     const pixels=g.getImageData(0,0,w,h);
     const study=(low,high)=>{
       const layer=document.createElement('canvas');layer.width=w;layer.height=h;
       const ctx=layer.getContext('2d'),paint=ctx.createImageData(w,h),p=paint.data;
       for(let y=0,j=0;y<h;y++)for(let x=0;x<w;x++,j+=4){
         const src=pixels.data;
         const z=clamp((src[j]*.44+src[j+1]*.45+src[j+2]*.11-26)/184);
         const feather=ease(min(x,w-x)/61)*ease(min(y,h-y)/38);
         const tint=ease((z-.07)*1.12);
         for(let k=0;k<3;k++)p[j+k]=low[k]+(high[k]-low[k])*tint;
         p[j+3]=255*feather*z*(1.38-.39*z);
       }
       ctx.putImageData(paint,0,0);
       return layer
     };
     banks.push([study([58,36,44],[255,192,107]),study([41,39,54],[165,189,193]),study([38,24,36],[68,47,54])]);
   }
 };
 image.src=new URL('./oils/vapour.webp',import.meta.url).href;
 // The distant towers see a thinner, slower current than the near clouds.
 // Height, spacing, drift, opacity, phase, aspect and vertical scatter.
 const layers=[
   [216,212,2.18,.245,173,.34,37],
   [139,301,4.46,.325,5,.44,44],
   [80,363,6.79,.323,221,.53,51],
   [169,457,8.32,.24,106,.36,57]
 ];
 // Thin the vapour in the glare. This is done on the cloud layer alone.
 const light=mist.createRadialGradient(437.4,180.36,36,437.4,180.36,128);
 light.addColorStop(0,'rgba(0,0,0,.96)');light.addColorStop(.24,'rgba(0,0,0,.79)');
 light.addColorStop(.66,'rgba(0,0,0,.18)');light.addColorStop(1,'rgba(0,0,0,0)');
 const horizon=mist.createLinearGradient(0,222,0,height);
 horizon.addColorStop(0,'rgba(0,0,0,0)');horizon.addColorStop(1,'rgba(0,0,0,1)');
 let next=0,previous,temperature=0;
 return (g,air,view,weights)=>{
   if(banks.length<4)return;
   const t=air.time,cold=weights[3],width=Math.ceil(view.width)+2;
   const origin=floor(view.left);
   // Vapour travels less than a pixel between exposures. Reuse that
   // painting between updates, while rain and birds stay on the frame clock.
   if(previous===origin&&width===sheet.width&&t+.0005<next&&abs(cold-temperature)<.01){
     g.drawImage(sheet,origin,0);return
   }
   previous=origin;temperature=cold;
   next=(t-next>1/60||t<next?t:next)+1/60;
   if(sheet.width!==width)sheet.width=width;
   mist.clearRect(0,0,width,height);mist.save();mist.translate(-origin,0);
   for(let layer=0;layer<layers.length;layer++){
     const [base,step,rate,alpha,initial,aspect,scatter]=layers[layer];
     const dx=air.travel*rate+initial;
     const l=floor((view.left-dx)/step)-2,r=Math.ceil((view.left+view.width-dx)/step)+2;
     for(let i=l;i<=r;i++){
       const id=i*97+layer*803+371;
       const x=i*step+dx+step*ramp(id*.18,55)*.31;
       const width=step*(.69+.59*random(id,814));
       if(x+width*.64<view.left||x-width*.64>view.left+view.width)continue;
       const y=base+scatter*ramp(id*.81,722)+11*ramp(t*.034,id);
       const h=width*aspect*(.8+.32*random(id,861));
       const lit=ease(1-abs(x-437.4)/536);
       const energy=alpha*(.52+.44*drift(t*.052,id+47));
       const index=layer===3?3:2*floor(2*random(id,31))+((i+layer)&1),paints=banks[index];
       const shadow=random(id,41)<.37;
       mist.save();mist.translate(x,y);
       mist.rotate(.22*ramp(id*.25,14)+.053*ramp(t*.022,id+7));
       mist.scale(random(id,52)<.5?-1:1,1);
       const lay=(n,a)=>{
         if(a<.001)return;
         mist.globalAlpha=a;
         mist.drawImage(paints[n],-width/2,-h/2,width,h)
       };
       if(shadow)lay(2,energy*(.57+.31*lit));
       else{
         const glaze=energy*(.29+.68*lit);
         lay(0,glaze*(1-cold));lay(1,glaze*cold)
       }
       mist.restore()
     }
   }
   mist.globalCompositeOperation='destination-out';
   mist.fillStyle=light;mist.fillRect(306,48,263,264);
   mist.fillStyle=horizon;mist.fillRect(origin,222,width,height-222);
   mist.restore();
   g.save();g.globalAlpha=1;g.imageSmoothingEnabled=true;
   g.drawImage(sheet,origin,0);g.restore()
 }
}
// Each flock has an unbounded world path in its own air current. Its ID
// comes from the world interval it originated in, never the frame number.
// Continuous position, velocity and bank, including at every spline knot.
export function flight(t,view){
 const birds=[];
 const left=view.left,right=left+view.width;
 const wind=air(t).travel;
 for(let row=0;row<3;row++){
   const dir=row===1?-1:1;
   const spacing=[714,920,1267][row],velocity=[17,25,43][row],shift=[378,591,112][row];
   const translation=shift+dir*t*velocity+(row+2)*wind;
   const first=floor((left-translation-240)/spacing);
   const last=Math.ceil((right-translation+240)/spacing);
   for(let cell=first;cell<=last;cell++){
     const id=2803*row+173*cell+3167;
     const root=cell*spacing+translation+64*ramp(.15*t,id);
     const n=row===2?1+floor(random(id,1)*2):4+floor(5*random(id,13));
     const altitude=row===2?137:166+37*ramp(.72,id+30);
     for(let k=0;k<n;k++){
       const key=id+41*k;
       const lag=k*(8+random(key,11)*9);
       const tau=t-lag/velocity;
       const gain=.71+.53*random(key,77);
       const x=root-dir*lag+dir*14*ramp(t*.16,key+5);
       if(x<left-40||x>right+40)continue;
       const depth=drift(tau*.113,id+67);
       const s=[.61,1.04,1.53][row]*gain*(.75+depth*.48);
       const lift=u=>altitude+45*ramp(u*.159,id+4)+14*ramp(u*.23,key+91);
       const y=lift(tau)+(k%2?1:-1)*(3+Math.sqrt(k)*6.6)*gain;
       const slope=(lift(tau+.06)-lift(tau-.06))/(.12*velocity);
       const bank=ramp(tau*.452,key-1)*.74;
       const stroke=TAU*(t*(2.18+.71*random(key,71))+random(key,162));
       const flap=ease((drift(t*.76,key+51)-.23)*2.28);
       birds.push({id:key,x,y,s,dir,tilt:Math.atan(slope)*.55,bank,stroke,flap,depth})
     }
   }
 }
 return birds
}
// At this distance the rook resolves into a stroke, a dab and a brief
// interruption of light. Banking moves the far wing behind the near one.
function rook(g,p,cold){
 const {x,y,s,dir,tilt,bank,stroke,flap,depth,id}=p;
 const near=ease((s-.31)/1.51);
 const scale=.616+.58*s;
 const haze=1-.46*ease((y-181)/87);
 const alpha=(.33+.26*near)*(.81+.19*depth)*haze;
 const lean=.23+.45*random(id,73);
 const beat=flap*sin(stroke),wrist=flap*sin(stroke-.54);
 const bend=.41*beat+.68*wrist+.12*sin(.17*stroke);
 const sweep=.36+.6*random(id,57);
 const roll=bank+lean-.33;
 const length=1.9+.74*random(id,15);
 g.save();g.translate(x,y);g.scale(dir*scale,scale);g.rotate(tilt*.69);
 g.lineCap='round';
 const pigment='rgb('+Math.round(55-4*cold)+','+Math.round(37+12*cold)+','+Math.round(42+17*cold)+')';
 g.strokeStyle=pigment;
 // The far stroke shortens on the turn and trails the downbeat.
 g.lineWidth=.65+.11*near;
 g.globalAlpha=alpha*(.47+.23*lean);
 g.beginPath();g.moveTo(.18,.01);
 g.quadraticCurveTo(.47+sweep,-.33-.5*beat+roll,length*(.56+.16*cos(stroke)*flap),-.28-bend+1.11*roll);
 g.stroke();
 // Short, tilted brush touch for the body. No contour strokes or feather detail.
 g.globalAlpha=alpha;g.lineWidth=.81+.19*near;
 g.beginPath();g.moveTo(-1.26,.19+.12*roll);g.quadraticCurveTo(-.14,-.2,.93,-.14);g.stroke();
 g.globalAlpha=alpha*.93;g.lineWidth=.72+.16*near;
 g.beginPath();g.moveTo(.11,-.09);
 g.bezierCurveTo(-.47,-.33-.76*beat,-.78-sweep,-.37-1.03*beat-roll,
   -length*(1-.2*abs(bend)),-1.48*bend-1.39*roll+.26);
 g.stroke();
 g.restore()
}
// The music and lighting share the live goal pressure. The middle state
// leaves the original disk exposed. Surrounding tints belong to the sky.
const stops=[0,.36,.72,.89,1];
export function skyWeights(pressure){
 const p=clamp(pressure);
 let i=0;while(i<3&&p>stops[i+1])i++;
 const f=ease((p-stops[i])/(stops[i+1]-stops[i]));
 const w=[0,0,0,0,0];w[i]=1-f;w[i+1]=f;return w
}
export function firmament(panorama){
 const cloud=clouds();
 const lights=['dusk','gathering',null,'tempest','corona'].map(name=>{
   if(!name)return null;
   const img=new Image();img.src=new URL('./oils/light/'+name+'.webp',import.meta.url).href;return img
 });
 let pressure;
 return (g,air,view,energy=.72,dt=0,reduced=false,paused=false)=>{
   if(pressure===undefined||reduced||paused)pressure=energy;
   if(!paused)pressure+=(energy-pressure)*(1-Math.exp(-2.3*dt));
   const w=skyWeights(pressure);
   g.save();
   // The first two solar studies share one valley. Blend adjacent
   // exposures only, using the same clock as the disk and rain.
   if(w[0]||w[1])panorama('light/calm','storm',w[2]);
   else if(w[2])panorama('storm','light/strained',w[3]);
   else panorama('light/strained','light/breaking',w[4]);
   // Use the absolute center of the painted disk, stable on all cameras.
   for(let i=0;i<5;i++){
     const img=lights[i];if(!img||w[i]<.001||!img.complete||!img.naturalWidth)continue;
     const a=(i===0||i===3)&&lights[i+1]?.naturalWidth?w[i]/max(.001,1-w[i+1]):w[i];
     g.globalAlpha=min(1,a);g.drawImage(img,302.4,45.36,270,270)
   }
   g.restore();
   cloud(g,air,view,w);
   if(w[3]>.02){
     // Wind-swept rain over the distant towers, almost invisible in daylight.
     g.save();g.strokeStyle='#c1d9df';g.globalAlpha=w[3]*.23;g.lineWidth=.7;
     g.beginPath();
     for(let i=0;i<462;i++){
       const v=random(i,827);
       const y=(air.time*(171+v*77)+random(i,303)*290)%290;
       const x=view.left+(random(i,413)*view.width+air.travel*11+y*.29)%view.width;
       g.moveTo(x,y);g.lineTo(x+1.1+v*2.7,y+4+v*9)
     }
     g.stroke();g.restore()
   }
   for(const p of flight(air.time,view))rook(g,p,w[3])
 }
}
