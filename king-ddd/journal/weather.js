'use strict';
(()=>{const asset=file=>'../crown/'+file;
const tracked=[],picture=()=>{const im=new Image();tracked.push(im);return im};
const {air,drift,random}=(()=>{
// One wind field for silk, clouds and birds. Smooth random values are keyed
// by time and position. A resize or a skipped frame never reseeds a trajectory.
const {floor,sin,cos,PI}=Math;
function random(i,seed){
 let n=Math.imul(i,1597334677)^Math.imul(seed,3812015801);
 n=Math.imul(n^(n>>>16),2246822507);n=Math.imul(n^(n>>>13),3266489909);
 return ((n^(n>>>16))>>>0)/4294967296
}
function drift(t,seed=1){
 const i=floor(t),f=t-i,a=random(i,seed);
 return a+(random(i+1,seed)-a)*f*f*f*(10+f*(6*f-15))
}
// Integrate the gust curve analytically so clouds never drift backwards.
// The random acceleration has zero slope where adjacent intervals meet.
function air(t){
 const dt=4.3,p=t/dt,i=floor(p),u=p-i;
 // Differences telescope. The integral has constant cost even after hours.
 const r=j=>random(j,4103),g=j=>.5+.5*(r(j)-r(j-1));
 const a=g(i),b=g(i+1);
 const gust=a+(b-a)*u**3*(10+u*(6*u-15));
 const all=.5*i+.25*(r(i)+r(i-1)-r(0)-r(-1));
 const amount=dt*(all+a*u+(b-a)*u**4*(2.5+u*(-3+u)));
 return {time:t,gust,travel:.74*t+.58*amount}
}

return {air,drift,random}})();
const {firmament}=(()=>{

const {sin,cos,PI,abs,floor,max,min,sqrt}=Math;
const clamp=x=>min(1,max(0,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));
const ramp=(t,k)=>drift(t,k)*2-1;
const TAU=2*PI;
// Four studies from Cole, Denis and Ruisdael. Read the masses of paint once,
// keeping the darker half-tones at the edges of the cloud. The atmosphere
// changes temperature with the sky and loses contrast toward the valley.
function clouds(){
 const image=picture(),banks=[];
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
 image.src=asset('./oils/vapour.webp');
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
function flight(t,view){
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
function skyWeights(pressure){
 const p=clamp(pressure);
 let i=0;while(i<3&&p>stops[i+1])i++;
 const f=ease((p-stops[i])/(stops[i+1]-stops[i]));
 const w=[0,0,0,0,0];w[i]=1-f;w[i+1]=f;return w
}
function firmament(panorama){
 const cloud=clouds();
 const lights=['dusk','gathering',null,'tempest','corona'].map(name=>{
   if(!name)return null;
   const img=picture();img.src=asset('./oils/light/'+name+'.webp');return img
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

return {firmament}})();
const {standards}=(()=>{

const {sin,cos,PI,max,min,round,floor,exp,abs}=Math;
const cols=416,rows=132,top=96,height=rows+2*top;
const limit=x=>min(1,max(0,x));
// Each link has constant arc length. The taut seam has no lift. Bending
// angles travel downwind, sharing a pressure pulse with the other standard.
// Integration shortens the projected length as deep folds gather.
function silk(air,side,strip=new Float32Array((cols+1)*6)){
 const lag=side*1.42,t=air.time-lag;
 const phase=air.travel*3.98-lag+.41*sin(t*1.22);
 const strength=.52*air.gust+.48*drift(t*.49,439+side);
 let x=0,y=0,z=0;
 for(let i=0;i<=cols;i++){
   const u=i/cols,flex=u*(2-u),loose=u*u;
   const wave=u*10.5-phase+.41*sin(6*u-.83*t);
   const fold=wave*1.72+1.9+.34*cos(.62*t);
   const yaw=(.49+.36*flex-.095*strength)*sin(wave)+.21*sin(fold)+.11*loose*sin(34*u-t*11);
   const pitch=.158-.121*strength+.085*cos(PI*u)+flex*(.229*sin(wave+.66)+.101*cos(fold+1.31))+.108*loose*sin(28*u-8.13*t);
   const sy=sin(yaw),cy=cos(yaw),cp=cos(pitch);
   if(i){x+=cy*cp;y+=sin(pitch);z+=sy*cp}
   const p=6*i;
   strip[p]=x;strip[p+1]=y;strip[p+2]=z;
   strip[p+3]=yaw;strip[p+4]=pitch;
   strip[p+5]=flex*(.24*sin(wave-1.06)+.12*sin(fold+.82)+loose*.19*cos(t*6.1-16*u))
 }
 return strip
}
const linen=()=>typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
function textile(blue,texture){
 const image=texture||picture(),canvas=linen();
 const strip=new Float32Array((cols+1)*6);
 canvas.width=cols;canvas.height=height;
 const ctx=canvas.getContext('2d');
 const buffer=ctx.createImageData(cols,height),dst=buffer.data;
 let cloth,stamp;
 const prepare=()=>{
   const c=linen();c.width=cols;c.height=rows;
   const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';
   g.drawImage(image,0,0,cols,rows);
   cloth=g.getImageData(0,0,cols,rows).data;
   // Cut both points in the material, before it folds. Each taper leaves
   // a few long, separated threads beyond the worn fork in the fly.
   const rips=blue?[[.18,.12,.009],[.34,.137,.015],[.55,.116,.027],[.72,.108,.013],[.806,.174,.01]]
                  :[[.13,.086,.009],[.28,.155,.017],[.42,.087,.008],[.61,.12,.016],[.72,.15,.012]];
   const notch=blue?.52:.46, upper=blue?.21:.15,lower=blue?.84:.785;
   for(let j=0;j<rows;j++){
     const v=(j+.5)/rows;
     const point=v<notch?upper:lower, length=v<notch?(blue?.92:1):(blue?1:.9);
     const taper=v<upper?v/upper:v>lower?(1-v)/(1-lower):1;
     const fork=limit(1-abs(v-point)/abs(notch-point));
     let end=taper<1?.11+(length-.11)*taper**.72:.61+(length-.61)*fork;
     end-=.023*random(j,39)+.04*drift(v*31,blue?3:2);
     for(const [at,amount,size] of rips)end-=amount*exp(-abs(v-at)/size);
     for(let i=0;i<cols;i++){
       const u=i/cols,p=(i+j*cols)*4;
       const fleck=random(i+(j<<10),25);
       if(u>end||u>.47&&fleck<.12*(u-.47)||u>.52&&drift(i*.031+j*.11,5)>.72&&drift(j*1.31+.014*i,23)>.71){cloth[p+3]=0;continue}
       if(u>end-.009){cloth[p]*=.67;cloth[p+1]*=.6;cloth[p+2]*=.63}
       // The thinnest yarns let the light of the sky through.
       cloth[p+3]=249-49*u*u-42*limit(1-(end-u)*22)
     }
   }
 };
 if(texture)prepare();
 else{
   image.onload=prepare;
   image.src=asset('./oils/'+(blue?'winter':'solstice')+'.webp')
 }
 function raster(air){
   if(!cloth)return null;
   if(stamp===air.time)return canvas;
   stamp=air.time;
   silk(air,+blue,strip);
   dst.fill(0);
   const light=blue?-.68:.73;
   // Invert the projected warp once per output column. The entire textile,
   // including its torn border, follows the same UV coordinates and normals.
   for(let x=0,k=0;x<strip[cols*6];x++){
     while(k<cols-1&&strip[6*k+6]<x)k++;
     const j=k*6,part=(x-strip[j])/(strip[j+6]-strip[j]);
     const sample=n=>strip[j+n]+(strip[j+6+n]-strip[j+n])*part;
     const dy=sample(1),z=sample(2),yaw=sample(3),pitch=sample(4),curl=sample(5);
     const h=rows*cos(curl),y0=top+dy+(rows-h)*.5;
     const slope=sin(yaw),front=cos(yaw);
     const lit=max(0,.51*front-light*slope+.36*sin(pitch)-.33*curl);
     const body=.48+.48*lit+.128*front+.053*sin(z*.074);
     const sheen=18*max(0,.95*front-.31*light*slope)**18;
     for(let y=max(0,Math.ceil(y0));y<min(height,y0+h);y++){
       const v=(y-y0)/h;
       const s=min(cols-1,max(0,round(k+part+curl*43*(v-.5))));
       const index=(floor(v*rows)*cols+s)*4;
       if(!cloth[index+3])continue;
       const edge=v<.015?8:0;
       const d=(x+cols*y)*4;
       const lum=body*(1.02+(.5-v)*(.35+curl*.57));
       const ridge=(sheen+edge)*(.58+max(0,.45-v));
       dst[d]=cloth[index]*lum+ridge;
       dst[d+1]=cloth[index+1]*lum+ridge*.72;
       dst[d+2]=cloth[index+2]*lum+ridge*.41;
       dst[d+3]=cloth[index+3]
     }
   }
   ctx.putImageData(buffer,0,0);
   return canvas
 }
 return (g,air,x,y,width)=>{
   const panel=raster(air);
   if(!panel)return;
   const scale=width/cols,shaft=max(.79,width*.014);
   // The staff and the hoist share a single inclination. Keep the fine
   // wood and linen bindings legible in the narrower portrait camera.
   g.save();g.translate(x,y);g.transform(1,0,blue?-.096:.119,1,0,0);
   g.drawImage(panel,0,-top*scale,width,height*scale);
   const staff=g.createLinearGradient(-shaft/2,0,shaft/2,0);
   for(const [stop,c] of [[0,'#150f16'],[.39,'#553829'],[.64,'#80543a'],[1,'#180e11']])staff.addColorStop(stop,c);
   g.fillStyle=staff;g.fillRect(-shaft/2,-3.7*shaft,shaft,360-y);
   for(const p of [-2*shaft,1.4*shaft,rows*scale-1.7*shaft]){
     g.fillStyle='#291b19';g.fillRect(-.81*shaft,p,1.71*shaft,1.62*shaft);
     g.fillStyle=blue?'#84766a':'#916745';g.fillRect(-.59*shaft,p,1.36*shaft,.49*shaft)
   }
   g.restore()
 }
}
function standards(textures=[]){
 const red=textile(false,textures[0]),blue=textile(true,textures[1]);
 return (g,wind,view)=>{
   // Bring the two poles into a portrait camera without crossing the eclipse.
   const half=Math.min(694,view.width/2);
   const t=limit((half-137)/170),wide=t*t*(3-2*t);
   const w=min(109,max(29,(half-66)*.322));
   const span=min(half*(.91-.073*wide),half-9);
   const y=211-25*wide;
   red(g,wind,432-span,y+4,w);
   blue(g,wind,432+span-w*.9,y-5,w*.96)
 }
}

return {standards}})();
// Identical fabric and sky modules to the running edition. No game state or save is opened here.
const scene=document.getElementById('weather'),g=scene.getContext('2d');
const range=document.getElementById('pressure'),toggle=document.getElementById('time'),readout=document.getElementById('reading');
const skies={};
for(const name of ['storm','light/calm','light/strained','light/breaking']){
  const plate=picture();plate.src=asset('./oils/'+name+'.webp');skies[name]=plate
}
const view={left:0,width:864,top:0},weather=firmament((from,to,alpha)=>{
 for(const [name,amount] of [[from,1],[to,alpha]]){
   const sky=skies[name].naturalWidth?skies[name]:skies.storm;
   g.globalAlpha=amount;
   g.drawImage(sky,-518.4,0,1900.8,1900.8*sky.height/sky.width)
 }
}),silkBanners=standards();
let t=27.46,last=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,visible=false,handle=0;
function render(now=performance.now(),snap=false){
 if(!skies.storm.naturalWidth)return;
 const dt=last?Math.max(0,Math.min(.066,(now-last)/1000)):0;
 last=now;if(!paused)t+=dt;
 g.setTransform(2,0,0,2,0,-98);
 const breeze=air(t);
 weather(g,breeze,view,+range.value/100,dt,snap||paused,paused);
 silkBanners(g,breeze,view);
}
function tick(now){
 if(!visible||paused||document.hidden){handle=0;last=0;return}
 if(!last||now-last>=1000/33)render(now);
 handle=requestAnimationFrame(tick);
}
function schedule(){if(!handle&&visible&&!paused&&!document.hidden)handle=requestAnimationFrame(tick)}
function setPressure(){
 readout.value=range.value+'%';
 for(const button of document.querySelectorAll('[data-pressure]'))button.setAttribute('aria-pressed',String(button.dataset.pressure===range.value));
 if(paused)render()
}
function setTime(){toggle.textContent=paused?'Play':'Pause';last=0;render();schedule()}
range.oninput=setPressure;
for(const button of document.querySelectorAll('[data-pressure]'))button.onclick=()=>{range.value=button.dataset.pressure;setPressure()};
toggle.onclick=()=>{paused=!paused;setTime()};
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible){render();schedule()}}).observe(scene);
document.addEventListener('visibilitychange',schedule);
setTime();setPressure();
Promise.all(tracked.map(im=>im.decode())).then(()=>{render();scene.dataset.loaded='true'});


})();