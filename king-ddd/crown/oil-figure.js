// Surface pigments use bind-space coordinates. Their placement follows the
// moving plates. Reflections and lost edges are evaluated in the current view.
import {enamel} from './enamel.js';
import {impasto} from './pigments.js';
import {finish} from './bristles.js?v=measure';
const {sin,cos,abs,max,min,ceil,floor,sqrt,hypot,atan2,PI}=Math;
const mix=x=>max(0,min(1,x));
function ramp(str){
 const stops=str.split(' ').map(x=>[0,2,4].map(i=>parseInt(x.slice(i,i+2),16)));
 const c=new Uint8ClampedArray(256*3);
 for(let j=0;j<256;j++){
   const d=j/256*(stops.length-1),a=floor(d);
   for(let k=0;k<3;k++)c[3*j+k]=stops[a][k]*(1-d+a)+stops[a+1][k]*(d-a)
 }
 return c
}
const ash=ramp('08070c 141115 252128 3e3941 655f60 8e8781 bcb2a3 f5e4c9 fff8e6');
const flint=ramp('08090f 101319 20232b 393d44 565f6b 74818c a4b6ba d5dbd4 fcf1de');
const gold=ramp('160d13 351a14 562d1c 77452a a86b35 ca924b eeb76c ffdf94 fff2ca');
const crimson=ramp('160810 290a12 480d15 681011 901817 b92416 d1371b e55b2a f8a968');
const blue=ramp('090a14 111624 192032 243041 304157 435b72 607782 899391 c5c5b6');
const cord=ramp('0d090d 1a1314 281a19 361d18 48261a 5f3820 805634 ad7a41 c58953');
const silver=ramp('28232a 464749 666a67 7a888a 94a6a6 a8bab5 ccd1c2 e5d9bb fff4cf');
const deep=ramp('05050a 0a080d 130f14 1c171b 2f2524');
const tones=[0,.119,-.098,-.15,0,.085,.18,0,-.16,0,0,.215,-.067,.105,-.061,-.2,.2];
function swatch(blueSide){
 const metal=blueSide?flint:ash,leaf=blueSide?silver:gold,cloth=blueSide?blue:crimson;
 return [metal,metal,metal,metal,deep,leaf,metal,cloth,cloth,cord,cloth,metal,metal,leaf,cloth,metal,leaf]
}
const hues=[swatch(false),swatch(true)];
const faded=ramp('08080e 1b1417 30252a 473330 745338 99724c bb9862 e3c28d fbedc7');
// Local value and warm/cool variations. Removing the window mean prevents
// the exposure of a still life overriding the actor's moving reflections.
const metalWindows=enamel.map(rgb=>{
 const rel=new Float32Array(4096);
 let mean=0;
 for(let i=0;i<4096;i++)mean+=(rel[i]=(rgb[4*i]+rgb[4*i+1]*2+rgb[4*i+2])*.25);
 for(let i=0;i<4096;i++)rel[i]=max(-.16,min(.19,(rel[i]-mean/4096)*.00287));
 return rel
});
// One field painted directly on the shield. Slightly uneven rays are worn to
// the same grain as the red. A small ring and long pinions distinguish Design.
export function eclipse(x,y,dab){
 const u=x+.014*dab,v=y-2.7,r=hypot(u,v),a=atan2(v,u);
 if(r<4.19){
   if(hypot(u+.67,v-.13)<4.01)return -1;
   return .95
 }
 const w=a*14+.44*sin(5*a)+.19*sin(3*a);
 const long=5.4+5.63*abs(sin(a))**6+1.14*sin(5*a);
 const tongue=5.09+3.91*abs(sin(a))**4+.8*cos(3*a);
 const spoke=max(0,1-abs(atan2(sin(w),cos(w)))/1.52);
 const curl=max(0,1-abs(atan2(sin(w+PI+.55*sin(r)),cos(w+PI+.55*sin(r))))/1.41);
 return mix((max(4.11+spoke*long,4.18+curl*tongue*.91)-r)*1.82+.22+.012*dab)
}
export function rook(x,y,dab){
 const u=abs(x),v=y-1.95;
 if(v>6.52){
   const d=hypot(x,v-8.23);
   return d<.47?1:mix((.33-abs(d-1.45))*3.52)
 }
 if(hypot(x-.29,v-4.07)<1.08)return hypot(x-.74,v-4.3)<.185?-1:1;
 if(x>.54&&x<2.16&&abs(v-4.16+.08*x)<.51-.17*x)return 1;
 if(v<3.89&&v>-6.71){
   if(u<.53+.73*max(0,1-abs(v+.57)*.224)&&v>-6.63+u*2.06)return 1;
   if(u<2.58&&v< -2&&v>-5.72+.45*u&&abs(u+(v+2)*.56)<.62)return .97
 }
 for(let j=0;j<6;j++){
   const t=(u-1.07)/(8.59-j*.84);
   if(t<0||t>1)continue;
   const h=1.54-1.13*j+t*(3.32-.15*j)+1.62*t*t;
   if(abs(v-h)<(.46-.28*t)*(j===0?1.28:1)+.007*dab)return 1
 }
 return 0
}
export function illuminate(tris,px,depth,w,h,z,ox,oy,settings){
 const cold=!!settings.enemy,colors=hues[+cold],metal=cold?impasto[2]:impasto[0];
 for(const [A,B,C,m] of tris){
   const ax=ox+A[0]*z,ay=oy-A[1]*z;
   const bx=B[0]-A[0],by=B[1]-A[1],bz=B[2]-A[2],cx=C[0]-A[0],cy=C[1]-A[1],cz=C[2]-A[2];
   const U=bx*z,V=-by*z,M=cx*z,N=-cy*z,det=U*N-V*M;
   if(abs(det)<.001)continue;
   const lo=max(0,ceil(ax+min(0,U,M))),hi=min(w-1,floor(ax+max(0,U,M)));
   const top=max(0,ceil(ay+min(0,V,N))),bt=min(h-1,floor(ay+max(0,V,N)));
   if(hi<lo||bt<top)continue;
   let nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx;
   const inv=(nz<0?-1:1)/(sqrt(nx*nx+ny*ny+nz*nz)||1);
   nx*=inv;ny*=inv;nz*=inv;
   const cloth=m===7||m===8||m===14,wood=m===10,paint=cloth?impasto[1]:metal;
   const soft=m===0||m===2?.92:m===1||m===3?.49:0;
   const panel=A[9]??15;
   const index=(panel===15||panel===6||panel===7)?(cold?10:8):panel>=12?[0,5,2][panel-12]:panel;
   const glaze=metalWindows[index];
   const base=colors[m];
   for(let j=top;j<=bt;j++)for(let i=lo;i<=hi;i++){
     const a=((i-ax)*N-(j-ay)*M)/det,b=((j-ay)*U-(i-ax)*V)/det,c=1-a-b;
     if(a<-.00001||b<-.00001||c<-.00001)continue;
     const id=i+j*w,d=A[2]+a*bz+b*cz;
     if(d<depth[id])continue;
     depth[id]=d;
     let X=nx,Y=ny,Z=nz;
     if(soft){
       const l=A[6]*c+B[6]*a+C[6]*b,v=A[7]*c+B[7]*a+C[7]*b,o=A[8]*c+B[8]*a+C[8]*b;
       const dot=nx*l+ny*v+nz*o;
       if(abs(dot)>.29){
         const k=soft*(dot>0?1:-1);
         X=nx*(1-soft)+k*l;Y=ny*(1-soft)+k*v;Z=nz*(1-soft)+k*o;
         const s=1/(sqrt(X*X+Y*Y+Z*Z)||1);
         X*=s;Y*=s;Z*=s
       }
     }
     const x=A[3]*c+B[3]*a+C[3]*b,y=A[4]*c+B[4]*a+C[4]*b,q=A[5]*c+B[5]*a+C[5]*b;
     const s=x+.36*q,f=y-.49*x;
     const broad=paint[(floor(.94*s)&63)+((floor(1.55*f)&63)<<6)];
     const imp=paint[(floor(2.74*s+f)&63)+((floor(3.18*f-.52*q)&63)<<6)];
     const hair=metal[(floor(5.27*s)&63)+((floor(7.69*f)&63)<<6)];
     // Steel carries the broad stroke. Reserve dry, broken texture for
     // engraved edges and places where the view catches the light.
     const dab=(cold&&!cloth?.29:.18)*(.71*imp+.8*broad+.34*hair);
     let pigment=base;
     const up=X*.211+Y*.91+Z*.154;
     const sky=mix(.284*X+.506*Y+.812*Z+.00039*broad),sky2=sky*sky,sky4=sky2*sky2,sky8=sky4*sky4;
     const rim=mix(-.842*X+.398*Y+.333*Z),rim2=rim*rim,rim4=rim2*rim2;
     const light=.207+.304*up+.621*sky8*sky8+.323*rim4*rim4+.028*Z+.076*sky4;
     let value=light+tones[m]+.0047*dab;
     if(wood){
       const mark=cold?rook(x,y,dab):eclipse(x,y,dab);
       const v=.352+.0055*y-.0084*x+.092*up-.108*abs(x/13);
       value=v+.0057*dab;
       if(mark<0){pigment=deep;value=.43+.004*dab}
       else if(mark>.19){pigment=cold?silver:gold;value=v+.263*mark+.0071*dab}
     }else if(cloth){
       value=.249+.246*up+.083*rim4+.0047*dab+tones[m];
       if(panel===8)value+=.022+.041*Y-.072*mix((-y-1.7)*.16);
       if(A[6]===0&&A[7]===0)value+=.063*sin(x*.45)+.087*(.034*q-.5);
     }else if(m===3){
       value=.115+.37*light+.005*dab+.061*sin(4*y+sin(3*x))*cos(3*x);
     }else if(m===4)value=.036+.24*light;
     else if(m===9)value=.085+.66*light+.006*dab;
     else if(m===5||m===13)value=.234+.727*light+.004*dab;
     else if(m===11)value=.459+.477*light+.005*dab;
     if(!cloth&&!wood&&m!==4&&m!==9){
       const soft=1-abs(Y)*.52;
       value+=.26*soft*Math.max(0,.844*Z+.38*X+.27*Y)**22;
       if(y< -8&&q>8&&m===3)value-=.086;
     }
     if(!wood&&!cloth&&m!==4&&m!==9){
       const helmet=panel<3, breast=panel>=3&&panel<6;
       const u=helmet?32+3.54*x+.45*q:breast?32+2.04*x+.35*q:32+3.81*x+1.53*q;
       const v=helmet?32-3.19*y:breast?-1.82*y:22-2.98*y;
       const val=glaze[(floor(u)&63)+((floor(v)&63)<<6)];
       if(m===16){
          pigment=cold?flint:faded;
          value=.201+light*.576+.092*up+val*1.17+.0046*dab;
          if(breast)value-=.047;
       }else if(m===0||m===1||m===2||m===3||m===11){
          value+=val*(helmet?.78:breast?.59:.47);
          if(breast&&y< -21)value-=.031;
          if(helmet&&panel===0){
             value-=.053;
             if(y>1&&m===0)value+=max(0,.21-.098*abs(y-4.9))
          }
          if(panel===4&&m===3)value+=.064;
       }
     }
     // Group the lower planes in half-light. The folds, points of the
     // sleeve and upper chest get priority over the belt highlights.
     if(!cloth&&!wood&&m!==4&&m!==9){
       if(panel===6||panel===7){
         const fold=panel===6?.69:1-.33*mix((y+19)*.14);
         value*=fold;
       }else if(panel>=3&&panel<6){
         value*=.795+.16*mix((-y-5)*.23)-.128*mix((-y-15)*.11);
         if(m===16)value+=.034;
       }else if(panel===8||panel===9||panel===10){
         if(y>0&&m!==13&&m!==5)value*=.78;
         if(y<=0&&m===6)value+=.085;
       }else if(panel<3&&y<-.8&&m===0)value+=.032*mix(Z);
       // Preserve the warm glint without clipping the entire sliver
       // to paper white. Leave a cooler half-tone across the long facet.
       if((panel===12||panel===14)&&y>6.16){
         const glint=m===11||m===6;
         const sat=glint?.78:.48;
         if(value>sat)value=sat+(value-sat)/(1+(glint?5.6:3.5)*(value-sat));
         if(!glint&&m!==5){
           value+=.045*mix(.5+up)-.078*(x*q<0?1:0)+.0017*dab;
           if(m===2)value*=.74
         }
         // A sliver of metal can be less than one phone pixel wide. Keep
         // reflected sky in its half-tone as the plane turns away. Leave
         // the highlights broken so it doesn't read as a luminous line.
         if(settings.costume||settings.sample){
           value=max(value,.51+.058*up+.003*dab+.053*sin(.18*y+3*q)+.074*(m===11))
         }
       }
       if(panel===15&&m===0&&value>.67)value=.67+(value-.67)*.63;
     }
     const k=3*floor(255*mix(value)),pos=id*4;
     px[pos]=pigment[k];px[pos+1]=pigment[k+1];px[pos+2]=pigment[k+2];px[pos+3]=255
   }
 }
 finish(px,depth,w,h,z,cold,ox,oy);
}
