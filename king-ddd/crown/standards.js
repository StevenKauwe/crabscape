import {drift,random} from './wind.js';
const {sin,cos,PI,max,min,round,floor,exp,abs}=Math;
const cols=416,rows=132,top=96,height=rows+2*top;
const limit=x=>min(1,max(0,x));
// Each link has constant arc length. The taut seam has no lift. Bending
// angles travel downwind, sharing a pressure pulse with the other standard.
// Integration shortens the projected length as deep folds gather.
export function silk(air,side,strip=new Float32Array((cols+1)*6)){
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
 const image=texture||new Image(),canvas=linen();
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
   image.src=new URL('./oils/'+(blue?'winter':'solstice')+'.webp',import.meta.url).href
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
export function standards(textures=[]){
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
