import {impressions,paper} from './gesture.js';
import {enamel} from './enamel.js';
import {glazes,oils} from './glazes.js';
import {finish} from './bristles.js';
import {swatches,impasto} from './pigments.js';
// The Vesper Guard. Orthographic pixel figures built from the articulated
// skeleton. Plating uses the same shoulder, waist and knee axes as the body.
import {skeleton,basis,axes,projectNormal,add,sub,vec,mix,cross,mul,norm} from './pose.js';
const {sin,cos,PI,hypot,min,max,floor,abs}=Math;
const TAU=2*PI;
const ramp=s=>s.split(' ').map(v=>[0,2,4].map(i=>parseInt(v.slice(i,i+2),16)));
const black=ramp('090709 100e13 1e171a 2a2224 4d3831 765448 9c725a');
const mail=ramp('0c0a0d 181317 292125 3c373b 5b5050 827361 b6a389');
const iron=swatches.warm;
const brass=swatches.leaf;
const cold=ramp('090c16 131829 222c3b 3a495e 5f7185 8b9ca7 bec4bb fce9bc');
const silver=swatches.cold;
const red=swatches.silk;
const blue=swatches.indigo;
const chalk=ramp('6e371b 9a5022 b97332 e7a74c f8cd76 ffe2a5');
const blaze=ramp('ff5a18 ff9c36 fff5b6');
const ash=glazes[4];

const redPlate=ramp('0e0c11 18131b 28252b 493939 75504b 9d7763 d0a684 e6d9ba');
const soot=ramp('06060a 0b0a0f 100e14 17141a 211a21 2c2428');
const smokedGold=ramp('140e12 2a1e1c 49332a 6c4c31 9d6c3c b49460 dbb276 efdeaa');
// Retain the paint coordinates on the *model*. Points are still three
// dimensional for rotation and contact. Coordinates travel with the material.
function painted(v,id,x,y){
 v[3]=id;v[4]=x*64;v[5]=y*64;return v
}
const narrow=(at,xz,y=1)=>(x,v,z)=>at(x*xz,v*y,z*xz);
const Y=[0,1,0], X=[1,0,0];
export function makeKnight(opts={}){
 const {enemy=false,gear={},style=0}=opts;
 const rig=skeleton(opts);
 const {chest,hips,head,arms,legs,p,drive,block,prone,t,walking,wave}=rig;
 const tris=[], metal=enemy?cold:[iron,ash,redPlate][gear.plate||0], cord=enemy?silver:brass, flag=enemy?blue:red;
 const headTrim=enemy?1:gear.helm||0, emblem=enemy?silver:chalk;
 const suit=enemy?0:gear.plate||0, ironTrim=enemy?cold:smokedGold;
 const tri=(a,b,c,col)=>tris.push([a,b,c,col]);
 const quad=(a,b,c,d,col)=>{tri(a,b,c,col);tri(c,d,a,col)};
 function strip(prev,next,c){
   for(let i=0,j=prev.length-1;i<prev.length;j=i++)quad(prev[j],prev[i],next[i],next[j],c)
 }
 // Each ring can move independently to put the calf behind the shin
 // and carry the chest volume forward over the abdominal plates.
 function loft(F,rows,color,n=10,off=.11){
   let prev;
   for(const [y,w,d=w,c=color,z=0,dx=0] of rows){
     const ring=[];
     for(let k=0;k<n;k++){
       const a=k/n*TAU+off;
       ring.push(F(dx+cos(a)*w,y,z+sin(a)*d))
     }
     if(prev)strip(prev,ring,c);prev=ring
   }
 }
 function along(a,b,hint){
   const j=norm(sub(b,a)),k=projectNormal(j,hint),i=cross(j,k);
   const length=hypot(...sub(b,a));
   return axes(a,i,mul(j,length),k)
 }
 function rod(a,b,r,c,n=4){
   const axis=norm(sub(b,a)),f=along(a,b,abs(axis[1])>.86?X:Y);
   loft(f,[[0,r],[1,r]],c,n,.2)
 }
 function gem(a,r,c,h=1){
   const F=axes(a,X,Y,[0,0,1]);
   loft(F,[[-h*r,.1],[-.2*h*r,r],[h*r*.36,r],[h*r,.1]],c,6)
 }
 // A single silhouette study is shared by every pose. Proportion notes
 // and the original study prints are archived with the figure sheet.
 const C=chest.at,H=hips.at;
 for(const {start:a,mid:b,end:d,foot,side,pole} of legs){
    const shin=narrow(along(d,b,pole),.869),thigh=narrow(along(b,a,pole),.93);
    // Ankle, arch, heel and overlapping instep lames. The toe direction
    // follows the planted foot even while the pelvis is turning.
    const B=(x,y,z)=>foot.at(x*.717,y,z<0?z:z<8?z:8+(z-8)*.89);
    const sections=[[-5,4.1,6.3],[-3.5,4.68,8.5],[.4,5.1,9.6],[2.6,5.2,7.6],[3.3,5.27,7.45],[5.9,5.47,6.03],[6.55,5.62,6.16],[8.9,5.5,5],[9.65,5.3,5],[12.8,4.9,3.8],[13.5,3.7,2.65]];
    let prev;
    for(const [z,w,h] of sections){
      const loop=[[-.87,0],[-1,.3],[-.8,.75],[-.48,.94],[.09,1],[.78,.84],[1,.38],[.88,0]].map(([u,v])=>B(w*u,-5.5+h*v,z));
      if(prev)strip(prev,loop,[3.3,6.55,9.65].includes(z)?black:metal);
      else for(let i=1;i<loop.length-1;i++)tri(loop[0],loop[i],loop[i+1],black);
      prev=loop
    }
    for(let i=1;i<prev.length-1;i++)tri(prev[0],prev[i],prev[i+1],metal);
    for(let side of [-1,1]){
      quad(B(side*4.67,-6.22,-4.7),B(side*4.3,-6.22,12),B(side*5,-4.6,13),B(side*4.67,-4.6,-5),black)
    }
    // Long uninterrupted planes from the lower calf to the ankle.
    loft(shin,[[-.1,3.15,3.7],[.075,3.39,3.97],[.116,3.29,3.69,ironTrim],[.23,3.18,3.79],[.38,3.57,4.19,metal,-.41],[.62,4.42,5.22,metal,-.82],[.69,4.62,5.17,metal,-.74],[.82,4.14,4.45],[.88,4.13,4.35,ironTrim],[1,3.91,4.05,mail]],metal,16,0);
    tri(shin(.23,.08,4.02),shin(-.41,.76,4.85),shin(.36,.63,4.73),ironTrim);
    loft(thigh,[[0,3.85,4.46],[.13,4.4,4.85],[.34,4.92,5.62],[.57,5.55,6.02,metal,.29],[.65,5.89,6.51],[.73,6.22,6.87,black],[1.06,5.68,6.86,mail]],metal,15);
    const kneeAxis=norm(sub(a,d)),kneeFace=projectNormal(kneeAxis,pole);
    const K=narrow(axes(b,cross(kneeAxis,kneeFace),kneeAxis,kneeFace),.8,.88);
    loft(K,[[-4.89,4.14,4.73],[-3.35,4.73,5.27,ironTrim],[-1.36,5.48,5.71],[.74,5.24,6.7],[3.23,5.06,5.72],[4.56,4.91,5.62,ironTrim]],metal,14);
    const cheek=K(side*6.27,.19,-.19);
    tri(cheek,K(side*4.81,-3.75,2.24),K(side*4.77,3.8,1.6),metal);
    gem(K(side*5.44,.1,1.6),.8,ironTrim);
 }
 // Mantle anchored across the shoulder blades. Negative depth keeps
 // the lining behind the torso from any camera angle.
 function hem(j,v){
    const q=j/20,u=q*2-1;
    const tail=84+2.2*cos(j*8.14)+sin(12*q)*3.1-(j%6===1?5:0);
    const gust=sin(p-v*4.5+q*1.8)*3.3+drive*6+3*block;
    const top=C(u*15.5,5.91-abs(u)*2.71,-5.14);
    const x=top[0]-v*(13+16*v+6*u+gust+sin(v*6.2+u*4)*3.8)+u*18*v+39*prone*v;
    const z=top[2]-24*v+sin(u*15+v*3.7+.39*sin(p-.5))*5.8*v-u*v*7;
    const y=max(1.14,top[1]-v*tail*(1-.54*rig.bend)+v*v*(gust+4));
    return [x,y,z]
 }
 for(let j=0;j<20;j++)for(let k=0;k<7;k++){
    const a=k/7,b=a+1/7;
    quad(hem(j,a),hem(j+1,a),hem(j+1,b),hem(j,b),j===0||j===19?black:enemy?flag:glazes[10]);
    if(j===1||j===18)rod(hem(j,a),hem(j,b),.32,ironTrim)
 }
 const spine=(x,y,z)=>{
    const u=y/34.6;
    return painted(mix(H(.91*x,0,z*.898),C(.93*x,0,.923*z),u),3+suit,.5+x/33.9,1.03-y/37.6)
 };
 // A mail gusset under the waist, substantial rib cage over a shorter
 // cinch and a pointed breastplate with a hammered center ridge.
 loft(H,[[-6.64,11.82,8.83],[-4,12.15,8.86],[-1,11.36,9.22],[4,10.04,8.92]],mail,14);
 const breast=enemy?metal:suit===0?iron:glazes[3+suit];
 // The pointed lower front in DP-36207-002 rises above the hips at the
 // sides. Accentuate the shoulder-to-waist transition in three quarters.
 const chestLine=[[3.45,10.68,8.84,2.75],[7.92,10.29,9.05,2.28],[13,11.3,9.8,1.26],[19,12.98,11.27,.91],[23,14.21,12.45,.22],[27.17,14.83,12.04,.02],[30.24,14.58,10.73,0],[33.71,12.69,9.31,0],[36.14,9.21,7.73,0],[37.4,7.2,6.31,0]];
 const cuirass=(a,i,r=0)=>{
    const [v,w,d,bend]=chestLine[i],f=cos(a),k=sin(a);
    const high=powPeak(a);
    return spine(k*(w+r),v-bend*high,f*(d+r)+high*(1.8+1.15*bend))
 };
 const powPeak=a=>max(0,1-abs(a)/1.15);
 let band;
 for(let i=0;i<chestLine.length;i++){
   const row=Array.from({length:32},(_,j)=>cuirass((j-16)*PI/16,i));
   if(band)strip(band,row,breast);
   band=row
 }
 if(suit===1){
    for(let n=-2;n<2;n++){
      const p=(k,y)=>spine(k*5.4,y,10.5+5.02*(y-8)/20-.57*k*k);
      quad(p(n,7),p(n+1,7),p(n+1,18.7),p(n,18.7),ash);
      rod(p(n,7),p(n,18.7),.34,black)
    }
 }else{
    for(let i=1;i<8;i++){
      for(const d of [-1,1]){
        const n=suit===2?6:3;
        for(let j=d===1?0:1;j<n;j++){
          const line=k=>cuirass(d*j*(suit===2?.161:.383)*(.59+.065*k),k,.13);
          rod(line(i-1),line(i),suit===2?.215:j===1?.39:.25,suit===2?black:ironTrim,3);
        }
      }
    }
 }
 // Belt and articulated hip plates wrap around the base of each thigh.
 loft(H,[[-2.62,11.85,9.84],[-2.05,11.73,9.71,ironTrim],[1.42,11.29,9.43,black],[2.02,11.15,9.34,ironTrim]],black,14);
 // The angled waist and clasp separate the long cuirass from the hips.
 const sash=(a,k)=>H(11.64*sin(a),4.26-2.11*cos(a)+1.7*sin(a)+k,cos(a)*(10.35+4.24*powPeak(a)));
 for(let j=-14;j<14;j++){
   const a=j*.135,b=a+.135;
   quad(sash(a,-1.45),sash(b,-1.45),sash(b,1.52),sash(a,1.52),black);
   rod(sash(a,-1.45),sash(b,-1.45),.32,ironTrim);
   if(j%3===0)gem(sash(a,.21),.43,smokedGold)
 }
 gem(sash(-.28,0),1.96,ironTrim,.56);
 gem(sash(-.28,0),1.23,soot,.92);
 for(const l of legs){
   const cap=along(l.start,l.mid,hips.k);
   const curve=(a,f)=>cap(sin(a)*(6.62+.64*f),f,cos(a)*(8.76-.68*f));
   for(let n=0;n<14;n++){
     const a=(n-7)*.203,b=a+.203;
     const length=u=>.403+.063*cos(1.8*u)+.062*l.side*sin(u);
     const end=u=>curve(u,length(u));
     quad(curve(a,-.033),curve(b,-.033),end(b),end(a),metal);
     rod(end(a),end(b),.49,ironTrim,3);
     if(n%4===0)rod(curve(a,0),end(a),.21,ironTrim,3)
   }
 }
 // Two short panels of the coat travel with the outside of each thigh.
 // The split stays open throughout the gait, even when the knees cross.
 for(const leg of legs){
   const {side,start,mid}=leg;
   const cloth=(j,q)=>{
     const u=j/8;
     const fixed=H(side*(3.8+u*7.13),-.44,9.11-4.68*u);
     const edge=mix(start,mid,.66+u*.09);
     const hem=vec(vec(edge,hips.i,side*(u*7.33-.15)),hips.k,4.62-6.8*u);
     const v=mix(fixed,hem,q);
     const wind=q*q*(1.45*sin(6*u+p-2.2*q)+drive*2.26);
     return [v[0]-q*(4.5+5.68*u+wind),max(1,v[1]+2.7*sin(PI*q)-q*3*cos(u*4.61)),v[2]+.82*sin(u*14+q)+.64*q]
   };
   for(let j=0;j<8;j++)for(let i=0;i<4;i++){
     const v=i/4;
     quad(cloth(j,v),cloth(j+1,v),cloth(j+1,v+.25),cloth(j,v+.25),j===7?black:flag)
   }
 }
 for(const {start:a,mid:b,end:d,side} of arms){
   const A=narrow(along(a,b,chest.k),.709),D=narrow(along(b,d,chest.k),.716);
   loft(A,[[0,5.71,5.97],[.35,6.27,6.98],[.57,5.76,6.27],[.66,5.87,6.2,cord],[.75,5.46,5.24],[.93,4.29,4.6,mail],[1,4.82,4.5,mail]],metal);
   gem(b,4.16,metal,1.02);
   gem(add(b,mul(chest.i,side*4.2)),1.58,ironTrim);
   loft(D,[[0,4.44,4.7],[.13,5.96,5.98,cord],[.24,5.78,5.99],[.55,4.74,5.24],[.71,3.61,3.99],[.75,4.37,4.2,cord],[.93,4.5,4.35]],metal);
   gem(d,3.8,metal,1.07);
   for(let k=-2;k<=1;k++)rod(add(d,[-3.02,k*1.8,3.52]),add(d,[2.65,k*1.79,4.02]),1.02,k===1?cord:metal,5);
   // The shoulder cap tilts with the upper arm rather than the breastplate.
   const j=norm(mix(chest.j,norm(sub(a,b)),.645)),z=projectNormal(j,chest.k);
   const shoulder=axes(a,cross(j,z),j,z);
   const P=(x,y,h)=>painted(shoulder(x*.823-side*.64,y*.905-1.37-.234*side*x,h*.92),8+suit,.5+(x*.8+h*.37)/18,.52-y/19);
   if(suit===1){
     // The edge of the mail shirt follows the arm with no raised cap.
     loft(P,[[-11,6,6.1],[-10.4,6.6,6.7,black],[-6,6.37,6.61],[-1,6.94,6.76],[3.2,6.37,6.67],[5.4,4.7,4.1],[6.18,.2,.2]],ash,17);
   }else{
     loft(P,[[-10.7,6.8,6.75],[-10.09,7,7.06,ironTrim],[-7.02,6.65,7.01],[-6.21,7.71,7.87,black],[-5.43,7.8,7.91],[-3.89,7.67,7.93],[-3.2,8.54,8.63,ironTrim],[-.4,8.29,8.68],[3.4,7.2,7.8],[5.4,4.9,5.1],[6.41,.45,.45]],metal,18);
     if(suit===2){
       // Swept rims in the firelit study, high at the outside and dropping
       // away at the front as the shoulder turns.
       const arc=(a,t)=>P(side*cos(a)*(8.06+t*1.39),1.1+t*(5.4+4.34*cos(a)),sin(a)*(8.22-1.1*t));
       for(let i=-7;i<7;i++){
         const a=i*.191,b=a+.191;
         quad(arc(a,0),arc(b,0),arc(b,1),arc(a,1),metal);
         rod(arc(a,1),arc(b,1),.38,ironTrim);
       }
     }else for(let i=0;i<4;i++)gem(P(8.58*cos(i*.78),-2.22,8.61*sin(i*.78)),.46,ironTrim);
   }
 }
 // A high fitted collar meets the helmet. Only a slash of the cloak lining shows.
 loft(C,[[-2.36,10.94,9.7],[-1.5,11.02,9.68,ironTrim],[.65,8.49,7.93],[2.45,7.62,7],[3.19,7.84,7.17,ironTrim],[5.93,6.5,6.63],[6.61,6.73,6.79,ironTrim],[9,5.7,5.8,mail]],metal,20);
 for(let j=-18;j<6;j++){
    const drape=(a,y)=>C((10.76-y*.49)*sin(a),y-3.24*cos(a)-1.6*sin(a),(10.98-y*.66)*cos(a));
    const a=j*.145,b=a+.145;
    quad(drape(a,0),drape(b,0),drape(b,2.94),drape(a,2.94),flag)
 }
 gem(C(-8.11,-.74,7.73),1.81,ironTrim);
 gem(C(-8.11,-.72,8.72),1.12,glazes[11]);
 const hand=arms[1].end,theta=rig.prop;
 const K=axes(hand,[cos(theta),-sin(theta),0],[sin(theta),cos(theta),0],[0,0,1]);
 const weapon=enemy?style%3:gear.weapon||0;
 for(let n=-2;n<2;n++)rod(K(-2.93,n*1.86,3.42),K(3.36,n*1.86,4.25),1.04,metal,5);
 rod(K(0,-10,0),K(0,14,0),1.45,brass);gem(K(0,-11,0),2.98,cord);
 if(weapon===1){
   rod(K(0,9,0),K(0,36,0),1.86,iron);
   loft((x,y,z)=>K(y,34+x,z),[[-10,.2],[-9.77,6.83],[-9.05,6.88,6.88,cord],[-7.6,5.9],[-4.5,4.24],[-2.94,4.35,4.35,cord],[3,4.46,4.46,black],[4.8,4.44,4.44,cord],[8,5.89],[9.14,6.73],[9.88,6.84,6.84,cord],[10,.23]],glazes[7],13);
   gem(K(0,34,4),3,cord)
 }else{
   const w=weapon===2?3.72:2.58;
   for(const d of [-1,1]){
     rod(K(0,9,0),K(8*d,9.5,0),1.38,cord);
     rod(K(8*d,9.5,0),K(10*d,8.15,0),1.13,cord);
     for(const sign of [-1,1]){
        quad(K(0,10,sign*1.7),K(w*d,11,0),K((w-.6)*d,43,0),K(0,43,sign*1.22),weapon===2?glazes[8]:silver);
        tri(K(0,43,sign*1.22),K((w-.6)*d,43,0),K(0,52,.12),silver)
     }
   }
   gem(K(0,10,1.8),2.46,glazes[6])
 }
 // The bowed heraldic plane has thickness and a back for the turntable.
 const F=(x,y,z)=>painted(rig.guard.at(x,y,z),enemy?7:6,.5+x/21.6,.5-(y-1.8)/21.6);
 const edge=[[-13,13],[-4,15],[0,17],[4,15],[13,13],[12,-2],[9,-10],[0,-21],[-9,-10],[-12,-2]];
 for(let k=0;k<edge.length;k++){
   const v=(i,r,z)=>F(edge[i][0]*r,edge[i][1]*r,z);
   const l=(k+1)%edge.length;
   quad(v(k,1,-1),v(l,1,-1),v(l,1,.44),v(k,1,.44),metal);
   quad(v(k,1,.44),v(l,1,.44),v(l,.88,1.52),v(k,.88,1.52),cord);
   tri(v(k,.88,1.52),v(l,.88,1.52),F(0,0,3.42),flag);
   tri(v(k,1,-1),v(l,1,-1),F(0,0,1.61),black);
   gem(v(k,.925,1.48),.86,cord)
 }
 buildHelm();
 function buildHelm(){
   const F=(x,y,z)=>painted(head.at(x*.758,y*.843+.4,z*.813),headTrim===2&&y<1?11:headTrim,.505+(x*.628+z*.59)/23,.536-y/23);
   const metal=glazes[headTrim];
   if(headTrim===0){
     // The Regent's face is a single dark plane beneath a low brow. Trace
     // the crest from front to nape in head coordinates so it turns with him.
     loft(F,[[-10.3,5.9,6.3,mail],[-8.6,7.3,8.1],[-7.7,7.9,8.35,cord],
       [-4.1,8.8,8.9],[1,9.4,9.36],[2.4,9.75,9.7],[5.5,8.76,8.91],
       [8.5,6.35,6.47],[9.9,3.81,4.5],[10.67,.1,.14]],metal,20);
     const comb=[[9.95,1.85,2.76],[8.67,4.4,7.41],[6.9,6.1,10.82],[4.32,8.96,13.33],[.85,9.91,14.41],[-2.76,9.1,14.1],[-6.02,7,12.08],[-8.57,4.45,8.84],[-9.97,1.1,4.15],[-9.01,-4.26,-2.11]];
     for(let j=1;j<comb.length;j++){
       const [z,y,h]=comb[j-1],[Z,Y,H]=comb[j];
       for(const side of [-1,1]){
         quad(F(side*1.52,y,z),F(side*.66,h,z),F(side*.66,H,Z),F(side*1.52,Y,Z),metal);
         rod(F(side*1.52,y,z),F(side*1.52,Y,Z),.27,cord)
       }
       quad(F(-.66,h,z),F(.66,h,z),F(.66,H,Z),F(-.66,H,Z),metal)
     }
     const cheek=(a,y,r)=>F(sin(a)*r,y-(y<0?2.33:.63)*cos(a),cos(a)*r*(1+.23*cos(a)));
     for(let j=-8;j<8;j++){
       const a=j*.184,b=a+.184;
       const row=(y,r,h,R,tone)=>quad(cheek(a,y,r),cheek(b,y,r),cheek(b,h,R),cheek(a,h,R),tone);
       row(-8.12,8.63,-1.96,10.06,metal);
       row(-1.96,10.06,.21,10.64,metal);
       row(.21,10.64,1.93,10.55,soot);
       row(1.93,10.55,2.87,10.81,cord);
       row(2.87,10.81,4.61,8.98,metal);
       rod(cheek(a,-8.12,8.66),cheek(b,-8.12,8.66),.36,cord);
       rod(cheek(a,.21,10.68),cheek(b,.21,10.68),.26,cord);
       if(abs(j+.5)===3.5){
         row(-8.12,8.74,.21,10.75,cord);
         for(let i=0;i<3;i++)gem(cheek((a+b)/2,-1.12-i*2.41,10.59-i*.6),.32,black)
       }
     }
     for(const side of [-1,1]){
       gem(F(9.8*side,1.87,1.46),1.16,cord);
       rod(cheek(side*.56,2.75,10.85),F(side*3.87,8.41,5.61),.33,cord)
     }
     rod(cheek(0,-8.06,8.68),cheek(0,.21,10.68),.33,cord);
     return
   }
   const frost=headTrim===1, lip=frost?silver:glazes[9];
   // Nuremberg silhouette. The bands tip back along the skull. The French
   // alternative has a projecting gilded peak and the face recedes in shadow.
   const shell=(a,y,r,d)=>F(sin(a)*r,y,cos(a)*d);
   const dome=[[-9,6.6,7.4],[-6,7.95,8.21],[-2.3,8.61,8.91],[1.9,9.44,9.51],[4.3,9.16,9.27],[7.11,7.82,8.41],[9.81,5.86,6.28],[11.24,3.21,3.84],[11.83,.11,.22]];
   let prev;
   for(const [y,r,d] of dome){
     const points=[];
     for(let t=0;t<48;t++){
       const a=t*TAU/48;
       const fold=y>2?(t%2?.21:-.17):0;
       points.push(shell(a,y+fold,r+fold,d+fold));
     }
     if(prev)strip(prev,points,y<3&&!frost?soot:metal);prev=points;
   }
   // A thin rim reflects the warm ground. Break up the front plane with a
   // scalloped blue reflection on Winter and a deep dark arch on Ash.
   for(let j=-12;j<12;j++){
     const a=j*.139,b=a+.139;
     const curve=(u,y,r,d)=>shell(u,y+(y<0?1.3:-.9)*cos(u),r,d);
     const arc=(v,w,c)=>quad(curve(a,...v),curve(b,...v),curve(b,...w),curve(a,...w),c);
     if(frost){
       const layers=[[-10.1,7.6,8.62],[-9.38,8,9.23],[-6.7,8.77,11.26],[-4.88,9.25,10.41],[-3.9,9.45,12.08],[-2.3,9.61,11.17],[-1,9.65,12.32],[.08,9.62,11.16],[1.61,9.7,11.56],[2.84,9.54,10.14],[4.57,8.81,9.41]];
       for(let i=1;i<layers.length;i++)arc(layers[i-1],layers[i],i===8?black:i===1||i===9?lip:metal);
     }else{
       const peak=(u,k)=>F(9.5*sin(u)*(1+.05*k),3.33-(2+k)*cos(u)+k*.84,cos(u)*(9+4.61*k));
       quad(peak(a,0),peak(b,0),peak(b,1),peak(a,1),metal);
       rod(peak(a,1),peak(b,1),.48,lip);
       const edge=(u,k)=>shell(u,-10.8+k*(2.85+8.95*(1-cos(u))),8.61+k*.83,9.05+k);
       quad(edge(a,0),edge(b,0),edge(b,1),edge(a,1),metal);
       rod(edge(a,1),edge(b,1),.46,lip);
       if(j%3===0)gem(edge(a,.61),.53,lip)
     }
   }
   for(const side of [-1,1]){
     gem(F(side*9.53,.63,1.43),1.42,lip);
     if(!frost){
       const keel=[[9.9,2.13,3.01],[8.46,6.33,8.44],[2.5,10.88,14.29],[-3.21,10.42,15.07],[-8.27,6.47,11.17],[-10.11,1.03,4.77],[-9.35,-6.37,-4.56]];
       for(let k=1;k<keel.length;k++){
         const [z,h,t]=keel[k-1],[Z,H,T]=keel[k];
         quad(F(side*2.6,h,z),F(side*.47,t,z),F(side*.47,T,Z),F(side*2.6,H,Z),metal);
         rod(F(side*.51,t,z),F(side*.51,T,Z),.43,lip);
       }
     }
   }
 
}
 // Keep the mantle and the outer plates on the floor as they settle.
 if(t>0){
    for(const face of tris)for(let i=0;i<3;i++){
       const v=face[i];
       if(v[1]<0){v[2]-=v[1]*.57;v[1]=0}
    }
 }
 return tris
}

// Rasterize each 3D pose once. A fragment keeps the local coordinates of the
// brush relief on its triangle, even when the arm or the viewing angle turns.
export function renderKnight(settings={}){
 const tris=makeKnight(settings), close=settings.hero;
 if(settings.angle){
    const c=cos(settings.angle),s=sin(settings.angle),used=new Set();
    for(const face of tris)for(let k=0;k<3;k++){
      const v=face[k];if(used.has(v))continue;
      used.add(v);
      const [x,y,z]=v;
      v[0]=x*c+z*s;v[2]=z*c-x*s
    }
 }
 const field=settings.field&&!close;
 const fit=settings.preview;
 const res=fit?3:field?fieldLayout.density:1;
 const z=close?8.69:fit?res:fieldLayout.zoom*res;
 const size=(close?440:field?224:fit?208:176)*res;
 const ox=(close?195:field?fieldLayout.x:fit?104-(settings.state==='duel'?22:0)*cos(settings.angle||0):settings.center?88:71)*res;
 const oy=(close?1008:fit?153:fieldLayout.y)*res;
 const height=field?176*res:fit?164*res:size;
 const canvas=typeof document==='undefined'?new OffscreenCanvas(size,height):document.createElement('canvas');
 if(canvas.width!==size)canvas.width=size;
 if(canvas.height!==height)canvas.height=height;
 const ctx=canvas.getContext('2d');
 const frame=ctx.createImageData(size,height),px=frame.data,depth=new Float32Array(size*height).fill(-9999);
 let faceNo=0;
 for(const [A,B,C,ramp] of tris){
   const face=++faceNo;
   const x=ox+A[0]*z,y=oy-A[1]*z;
   const u=(B[0]-A[0])*z,v=(A[1]-B[1])*z,m=(C[0]-A[0])*z,n=(A[1]-C[1])*z;
   const area=u*n-v*m;if(abs(area)<.002)continue;
   const x0=max(0,Math.ceil(x+min(0,u,m))),x1=min(size-1,floor(x+max(0,u,m)));
   const y0=max(0,Math.ceil(y+min(0,n,v))),y1=min(height-1,floor(y+max(0,n,v)));
   if(x0>x1||y0>y1)continue;
   const N=norm(cross(sub(B,A),sub(C,A)));
   if(N[2]<0){N[0]*=-1;N[1]*=-1;N[2]*=-1}
   const material=A[3];
   const hasMap=material!==undefined&&material===B[3]&&material===C[3];
   const crest=hasMap&&(material===6||material===7)&&(ramp===red||ramp===blue);
   const map=hasMap&&(crest||material!==6&&material!==7&&ramp!==soot&&ramp!==black)?enamel[material]:null;
   const diffuse=N[0]*.6+N[1]*.66+N[2]*.125;
   const spec=max(0,N[0]*.555+N[1]*.235+N[2]*.798)**14;
   const edge=max(0,-N[0]*.882+N[1]*.46+N[2]*.094)**6;
   const fabric=ramp===red||ramp===blue||ramp===glazes[10];
   const l=crest?.415+diffuse*.198+spec*.081:fabric?.16+diffuse*.365+spec*.095+edge*.26:.185+diffuse*.46+spec*.62+edge*.71;
   const surface=oils.get(ramp)||impasto[fabric?1:(settings.enemy?2:0)];
   const pitch=fit?1.62:1.18,du=min(76,hypot(u,v)*pitch),dv=min(76,hypot(m,n)*pitch);
   const xSeed=(face*1717+23)&63,ySeed=(face*157+17)&63;
   const tonality=(l+(fabric?.045:.008))*(ramp.length-1);
   for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
     const s=((i-x)*n-(j-y)*m)/area;
     if(s<-.0001||s>1.0001)continue;
     const t=(u*(j-y)-v*(i-x))/area;
     if(t<-.0001||s+t>1.0001)continue;
     const dep=A[2]+(B[2]-A[2])*s+(C[2]-A[2])*t;
     const k=j*size+i;
     if(dep<depth[k])continue;
     depth[k]=dep;
     const f=k*4;
     const ridges=surface[((xSeed+floor(du*s+dv*t*.315))&63)+(((ySeed+floor(dv*t-du*s*.11))&63)<<6)];
     const value=max(0,min(ramp.length-1,tonality+ridges*(fabric?.009:.012)));
     const q=floor(value),blend=value-q,a=ramp[q],b=ramp[min(q+1,ramp.length-1)];
     const raised=ridges*(fabric?.11:.19)*(.2+.8*max(0,l));
     for(let ch=0;ch<3;ch++)px[f+ch]=a[ch]+blend*(b[ch]-a[ch])+raised;
     if(map){
        const X=floor(A[4]+(B[4]-A[4])*s+(C[4]-A[4])*t),Y=floor(A[5]+(B[5]-A[5])*s+(C[5]-A[5])*t);
        if(X>=0&&X<64&&Y>=0&&Y<64){
           const id=(X+Y*64)*4;
           const opacity=crest?map[id+3]/255:(material===11?.51:material===5?.49:.39);
           const relief=crest?.752+.43*l:.54+max(0,l)*.87;
           for(let ch=0;ch<3;ch++)px[f+ch]+=(map[id+ch]*relief-px[f+ch])*opacity
        }
     }
     px[f+3]=255;
   }
 }
 finish(px,depth,size,height,z,settings.enemy,ox,oy);
 ctx.putImageData(frame,0,0);return canvas
}

export const frames={watch:24,march:24,land:5,duel:24,guard:24,fall:22};
export const phaseAt=(state,n)=>n/(frames[state]-(state==='fall'||state==='land'?1:0));
export const fieldLayout={x:88,y:163,zoom:1.12,width:224,height:176,density:1.5};
export function cropStudy(sheet,x,y,rough){
 const {w,h}=paper;
 return {sheet,x:rough?x+w:x,y,w:rough?w/2:w,h:rough?h/2:h,baseX:x+w,baseY:y+h/2}
}
export function sculpt(gear,live=true){
 const memo=[new Map(),new Map()];
 const key=(state,n,variant)=>state+'-'+n+'-'+variant;
 let painter,delay,revision=0;
 // Download the default rendered poses from this local installation. A
 // changed kit still uses the very same meshes and brush pass in the worker.
 const pages={},dabs={},studies=[new Map(),new Map()],pending=new Set();
 let preparing=false,sendStudy;
 const original=()=>!(gear.helm||gear.plate||gear.weapon);
 // A live atlas must be decoded before it is handed to drawImage.
 // HTMLImageElement.decode() alone can be evicted between the gate and
 // first contact. Retain the decoded bitmap for each foreground action.
 function loadSheet(state){
   pending.add(state);
   const url=new URL('./oils/poses/'+state+'.webp',import.meta.url);
   const ready=image=>{
     // Upload each large sheet once on decode. Drawing an atlas for
     // the first time during a clash would otherwise stall that frame.
     if(live&&image.close&&typeof OffscreenCanvas!=='undefined'){
       try{
         const texture=new OffscreenCanvas(image.width,image.height);
         texture.getContext('2d').drawImage(image,0,0);
         const resident=texture.transferToImageBitmap();
         image.close();image=resident
       }catch{}
     }
     pages[state]=image;pending.delete(state)
   };
   function fallback(){
     const sheet=new Image();sheet.decoding='async';
     sheet.onload=()=>ready(sheet);
     sheet.onerror=()=>pending.delete(state);
     sheet.src=url.href;
     sheet.decode?.().catch(()=>{})
   }
   if(!live||typeof createImageBitmap==='undefined')return fallback();
   fetch(url).then(res=>res.blob()).then(blob=>createImageBitmap(blob)).then(ready,fallback)
 }
 function localStudies(){
   for(const state of Object.keys(frames)){
     const sketch=new Image();sketch.decoding='async';
     sketch.onload=()=>dabs[state]=sketch;
     sketch.src=new URL('./oils/impressions/'+state+'.webp?ground=1',import.meta.url).href;
     sketch.decode?.().catch(()=>{})
   }
 }
 for(const state of Object.keys(frames))loadSheet(state);
 function onPage(enemy,state){
   return (enemy||original())&&(state!=='watch'||!enemy)
 }
 // Train and optimize independently. This worker only receives cosmetic IDs.
 // Transfer frames progressively, keeping an on-demand path for slow devices.
 function prime(){
    preparing=false;
    if(!live||typeof OffscreenCanvas==='undefined'||!OffscreenCanvas.prototype.transferToImageBitmap||
       typeof Worker==='undefined')return;
    const list=[];
    for(const state of ['watch','march','land','guard','duel','fall']){
      for(const style of [0,1,2])for(const enemy of [false,true]){
         if(style>0&&!enemy&&state!=='watch')continue;
         if(onPage(enemy,state)&&(pending.has(state)||pages[state]))continue;
         for(let n=0;n<frames[state];n++){
           const id=key(state,n,style);
           if(!memo[+enemy].has(id))list.push({state,style,enemy,id,n,phase:phaseAt(state,n)})
         }
      }
    }
    if(!list.length){sendStudy?.({complete:true});return}
    // A sparse pass gets every motion into the correct kit before filling
    // intermediate frames. The enemy's idle poses have no shipped atlas.
    const priority=job=>job.n%6?2:job.n?1:0;
    list.sort((a,b)=>priority(a)-priority(b));
    // Reuse the graphics context. Tearing it down after every kit can
    // synchronously block the renderer on all outstanding GPU commands.
    try{
      if(!painter){
        painter=new Worker(new URL('./figures.js',import.meta.url),{type:'module'});
        painter.onmessage=({data})=>{
          const {enemy,id,frame,study}=data;
          if(data.revision!==revision){frame?.close();study?.close();return}
          if(data.complete){preparing=false;sendStudy?.({complete:true});return}
          if(study){
            const book=studies[+enemy];
            if(book.has(id))study.close();
            else if(sendStudy)sendStudy({side:+enemy,id,study});
            else book.set(id,study)
          }
          const cache=memo[+enemy];
          if(cache.has(id))frame.close();
          else cache.set(id,frame)
        };
        painter.onerror=paintFailed
      }
      preparing=true;
      painter.postMessage({gear,list,revision})
    }catch{paintFailed()}
 }
 function paintFailed(){
   painter?.terminate();painter=null;preparing=false;sendStudy?.({complete:true})
 }
 function page(enemy,state,n,style){
   if(pages[state]){
     const cell=(style+(enemy?1:0))*frames[state]+n;
     const w=fieldLayout.width*fieldLayout.density,h=fieldLayout.height*fieldLayout.density;
     return {sheet:pages[state],x:cell%10*w,y:floor(cell/10)*h,w,h}
   }
 }
 function pose(enemy,state,n,style=0){
   const cache=memo[+enemy],id=key(state,n,style);
   if(onPage(enemy,state)&&pages[state])return page(enemy,state,n,style);
   if(cache.has(id))return cache.get(id);
   // Never build a mesh in the live paint callback while it is being
   // sculpted elsewhere. Prefer the nearest exposure of the same action.
   if(live&&(preparing||pending.has(state))){
     for(let gap=1;gap<frames[state];gap++){
       const im=cache.get(key(state,n-gap,style))||cache.get(key(state,n+gap,style));
       if(im)return im
     }
     if(enemy&&state==='watch')return page(true,'land',frames.land-1,style);
     return page(enemy,state,n,style)
   }
   if(!cache.has(id))cache.set(id,renderKnight({enemy,gear,state,style,field:true,phase:phaseAt(state,n)}));
   return cache.get(id)
 }
 function impression(enemy,state,n,style,rough){
   const p=n-n%2,id=key(state,p,style),book=studies[+enemy];
   const {w,h}=paper;
   let x=0,y=0,sheet=book.get(id);
   if(!sheet){
     const body=memo[+enemy].get(id);
     if(body?.getContext&&!onPage(enemy,state)){
        sheet=impressions(body,style,{state,enemy,gear,style,phase:phaseAt(state,p)});book.set(id,sheet)
     }else if(dabs[state]){
        sheet=dabs[state];
        const cell=(style+(enemy?1:0))*Math.ceil(frames[state]/2)+p/2;
        x=cell%10*w*1.5;y=floor(cell/10)*h
     }else return null
   }
   return cropStudy(sheet,x,y,rough)
 }
 preparing=true;
 delay=setTimeout(prime,80);
 return {pose,impression,routeStudies(send){sendStudy=send;if(!send)localStudies()},change(){
   sendStudy?.({clear:true});
   clearTimeout(delay);revision++;painter?.postMessage(null);
   for(const im of memo[0].values())im.close?.();
   memo[0].clear();
   for(const im of studies[0].values())im.close?.();studies[0].clear();
   preparing=true;delay=setTimeout(prime,65)
 }}
}
