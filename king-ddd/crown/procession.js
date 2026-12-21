// The distance is its own painting. See the crowds in Goya's Meadow
// and Pilgrimage and the dark saddle of figures in Delacroix's Nancy.
// One set of shadows joins a file of people. Only a few heads and edges
// resolve in the light. Each gesture is anchored to the original plan.
import {core,paper} from './gesture.js?v=measure';
import {skirmish,slope,gestureHead} from './skirmish.js?v=measure';
import {fieldLayout,poseIndex} from './host.js?v=measure';
import {random,drift} from './wind.js';
import {impasto} from './pigments.js';
const {floor,cos,sin,min,max,abs}=Math;
const clamp=x=>max(0,min(1,x));
const colors=[
 '130f17','21171c','291b1d','322025','462220','542423','6e2e20','8f4026','a64c2d',
 '14131a','201d25','28212a','2e2c36','393744','4b4952','66616a','8c8990',
 '53362a','7d5033','9d6336','bf884c','d6a966','fcd595','ffe3ae',
 '372d2a','514242','695348','97806b','c2ac8c','e4d1ae','ffe8bd',
 '372025','3a2424','42302a','23181d','301d21',
 '262330','3f3b47','646572','96969b','c7ceca',
 '392829','573a2f','895c39','c29158','f3ce8c'
].map(s=>[0,2,4].map(j=>parseInt(s.slice(j,j+2),16)));
// Make a small book of dry brush impressions. Bunches, holes and pigment
// travel with the stroke. No fresh random noise between frames.
const surface=()=>typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
function bristles(){
 const sheet=surface(),W=80,H=36,K=6;
 sheet.width=K*W;sheet.height=colors.length*H;
 const c=sheet.getContext('2d'),im=c.createImageData(sheet.width,sheet.height),p=im.data;
 for(let n=0;n<K;n++)for(let y=0;y<H;y++){
    const v=(y-H*.5)/(H*.5),fiber=random(y,n+36),tooth=impasto[n%3];
    for(let x=0;x<W;x++){
       const u=(x-W*.5)/(W*.5),i=((x+n*9)&63)+(((y+n*17)&63)<<6);
       const h=v+.109*sin((u+n)*3.4)+u*(n%3-1)*.16;
       const print=tooth[i]/32,drag=drift(y*.38,n+2);
       const edge=1.13-h*h-abs(u)**(n%2?3:4)*(.87+.63*drag)-.12*fiber;
       const a=clamp(edge*(n>3?4:2.7)+.33*print)*(.76+.22*fiber+.09*print);
       if(a<=0)continue;
       const lift=print*14+6*(fiber-.5);
       for(let t=0;t<colors.length;t++){
          const j=4*((t*H+y)*sheet.width+n*W+x);
          p[j]=colors[t][0]+lift;p[j+1]=colors[t][1]+lift*.83;p[j+2]=colors[t][2]+lift*.81;p[j+3]=a*255
       }
    }
 }
 c.putImageData(im,0,0);return sheet
}
export function procession(host){
 const marks=bristles(),rows=[];
 const noise=Array.from({length:270},(_,n)=>Array.from({length:24},(_,j)=>random(n,829+j*373)));
 let g,m;
 function stroke(x,y,dx,dy,w,color,opacity,seed){
   const length=Math.hypot(dx,dy);
   if(length<.1||w<.01||opacity<.02)return;
   const vx=dx/length,vy=dy/length;
   g.globalAlpha=min(1,opacity);
   g.setTransform(m.a*vx,m.d*vy,-m.a*vy,m.d*vx,m.e+m.a*x,m.f+m.d*y);
   g.drawImage(marks,80*(seed%6)+1,color*36+1,78,34,-.067*length,-.56*w,1.125*length,w*1.12)
 }
 // At the skyline a head is a nick in the edge of the paint. Bunch
 // the figures in small groups. Let each group share the same shoulder
 // of earth, and catch the eclipse on only one side.
 function crest(p){
   const {s,id,row,depth}=p,n=noise[id],life=1-depth;
   const group=drift(id*.28,849),slip=drift(id*.33,49);
   const side=p.face,unit=s*(.67+.09*row);
   const x=p.x+(n[5]-.5)*11+(slip-.5)*12;
   const y=slope(x)+row*18+6*n[11]+2;
   const h=(row?34:27)*s+(group-.5)*11+7*(n[8]-.5);
   const foot=x+side*unit*6*(n[13]-.45);
   const X=foot+side*((p.motion?.headX??4)*h/118+unit*12*depth);
   const Y=y-life*h*(p.motion?.headY??118)/118;
   const lit=drift(id*.213+2,5)*.59+.48*n[2];
   return {x,y,X,Y,unit,lit,life,foot,h,side}
 }
 function ridgeWash(p){
   const {x,y,X,Y,unit:u,life,side:d}=p.crest;
   if(life<.06)return;
   const {id,b,row}=p,n=noise[id];
   const tone=row?(b?11:3):24+floor(2*n[19]);
   const mid=Y+(y-Y)*.64;
   // Drag the colour across the slope. No stroke from head to ground.
   stroke(x-16*u,y-3*u,31*u,-3*u,(12+5*n[3])*u,tone,.91*life,id);
   stroke(X-d*14*u,mid+6*u,d*26*u,-10*u,17*u,tone,.83*life,id+3);
   stroke(X-d*4*u,mid-8*u,-d*13*u,12*u,11*u,tone+1,.71*life,id+1)
 }
 // Bridge the shadows with slanting planes of cloth. The comb of tiny
 // heads is interrupted by elbows, stray light and broad lost edges.
 function joinRidge(a,b){
   if(!a||!b||abs(a.id-b.id)!==1)return;
   const p=a.crest,q=b.crest,n=noise[a.id],u=(p.unit+q.unit)*.5;
   const dx=q.X-p.X,dy=q.Y-p.Y,near=a.row;
   const shade=near?(a.b?10:2):24;
   const umber=near?(a.b?12:4):25,light=a.b?28:20;
   const blend=(f,r)=>p.Y+dy*f+(p.y+(q.y-p.y)*f-p.Y-dy*f)*r;
   const sag=.17+.32*n[1];
   // Descend into the valley between two shoulders. The longest marks
   // run with the slope rather than vertically through the heads.
   for(let j=0;j<5;j++){
     const z=noise[a.id+j*5],r=.38+.132*j;
     const mid=blend(.5,r)+sag*(1-r)*17*u;
     const split=.25+.49*z[5],x=p.X+dx*split;
     const w=u*(10.5+3*z[12]);
     stroke(p.X,blend(0,r),x-p.X+u*3,mid-blend(0,r)+4*u*(z[11]-.5),w,shade,.89,a.id+j);
     stroke(q.X,blend(1,r),x-q.X-u*3,mid-blend(1,r),w,umber,.92,a.id+j+2)
   }
   const count=3+floor(n[17]*4);
   for(let j=0;j<count;j++){
     const k=a.id+j*7,z=noise[k],f=(j+.3+z[3]*.4)/count;
     const x=p.X+dx*f;
     const y=blend(f,.12+.28*z[5]+sag*(f-f*f)*2);
     const d=z[12]>.46?1:-1;
     stroke(x-7*u,y+6*u,12*u,(-6+z[6]*9)*u,(5+z[4]*5)*u,shade,.87,k+3);
     stroke(x,y,d*(6+z[0]*10)*u,(4+z[2]*7)*u,(6+z[7]*6)*u,umber,.81,k+2);
     if(z[9]>.38){
       stroke(x-u,y-u,d*3*u,-3.2*u,(4+z[6])*u,shade,.95,k);
       stroke(x+d*u,y-4*u,d*2.4*u,1.7*u,1.25*u,light,.66*p.lit,k+3)
     }
     if(z[18]>.44)stroke(x,y+2*u,-d*4*u,2.1*u,1.5*u,light,.72*p.lit,k+1);
     if(z[14]>.48)stroke(x,y+9*u,d*7*u,-3*u,2.7*u,a.b?14:6,.77,k+5)
   }
 }
 function ridge(p,book,slot){
   const {id,b,row}=p,n=noise[id];
   const {X,Y,unit:u,life,lit,side:d}=p.crest;
   if(life<.08)return;
   const shadow=row?(b?9:1):(b?11:3);
   const body=row?(b?11:3):24,edge=b?28:21;
   const a=life*(row?.97:.93),f=clamp((lit-.16)*1.41);
   const kit=(ax,ay,bx,by,r,c,o,seed)=>stroke(X+d*u*ax,Y+u*ay,d*u*bx,u*by,r*u,c,o*a,id+seed);
   if(book)stamp(book,slot,0,0);
   else{
     // One thrust of a shoulder, a fragment of bent elbow, a wedge of
     // cloak cut across by the next body. Leave the rest in the ground.
     const tilt=2+n[14]*5,turn=n[10]>.51?-1:1;
     const breadth=6+4*n[2],back=6+n[8]*5;
     kit(-2,6,-breadth,back,7+n[3]*3,body,.97,5);
     kit(-4,10,-breadth-2,back*.93,8,b?12:4,.58,3);
     kit(0,6,breadth*.82,tilt,5+3*n[7],shadow,.94,1);
     kit(-7,9,12,-.3-tilt*.63,6.8,shadow,.97,2);
     kit(breadth*.72,6+tilt,-turn*7,5,4.3,body,.97,1);
     kit(-6,14,12,3.1,6.6,body,.94,5);
     if(n[18]>.27)kit(-1,11,-9,4+5*n[10],5.5,b?13:5,.68,4);
     if(n[11]>.34)kit(-6,11,3,7,3.9,b?12:4,.79,5);
     if(f>.1){
       kit(-3.5*turn,6,-4.4*turn,tilt*.58,1.95,edge-1,f,3);
       if(lit>.62)kit(-6,7,-3,2.7,1.56,edge+1,f,5);
       if(n[6]>.45)kit(4,6,3,tilt*.69,1.5,edge,f*.91,5)
     }
     if(slot)return
   }
   // Catch the light on a few moving arms, leaving the feet in the wash.
   // Each sliver of paint follows the same pose as the three nearer rows.
   kit(-2,4,1.4+2.2*n[8],-3.1,4.7+n[4],shadow,.96,3);
   if(life>.9)impression(p,.29+.23*n[9]+.099*f);
   if(f>.28)kit(-2.6,1.5,2.7,-2.1,1.56,edge,f*.93,4);
   if(p.motion&&n[16]+.45*drift(id*.24,765)>1.01){
     const {angle,handX,handY}=p.motion;
     const len=11+14*n[7],k=p.crest.h/118;
     const ax=p.crest.foot+d*k*handX,ay=p.crest.y-handY*k;
     const dx=d*len*sin(angle),dy=-len*cos(angle);
     stroke(ax,ay,dx,dy,1.12*u,shadow,.72,id);
     stroke(ax+dx,ay+dy,-dx*.32,-dy*.32,.9*u,edge,.73*f,id+1)
   }
 }
 function wash(p){
   if(p.crest)return ridgeWash(p);
   const {x,y,depth,s,id,b}=p;
   const n=noise[id],h=s*(1-depth*.92)*(.74+.105*p.row);
   if(depth>.96)return;
   const c=b?9:0;
   // One nearly contiguous ribbon. Its thickness collapses with the host.
   stroke(x-16*s,y-17*h,32*s,2-s*4*n[3],max(5*s,21*h),c+1,.91,id);
   stroke(x-18*s,y-5*h,36*s,1-3*n[2],(11+11*n[8])*h+3*s,c,.84,id+1);
   if(depth<.9)stroke(x-13*s,y-23*h,26*s,-3*s,13*h,c+1+floor(n[11]*2),.68,id+3);
 }
 // Lay in individual studies of reflected light. Some helmets lose
 // a complete edge to the haze. Others pick up a cold strip on one
 // cheek or a flare of copper on the neck. No repeating visor stripe.
 const gleam=surface();
 const span=36,density=2,cell=span*density,cols=16;
 gleam.width=cols*cell;gleam.height=16*cell;
 const lamps=gleam.getContext('2d');
 const lighting=new Array(256);
 function burnish(p){
   const {id,row,b,face,homeX:x}=p,n=noise[id];
   const ox=id%cols*cell,oy=floor(id/cols)*cell;
   const out=g,target=m;
   g=lamps;g.resetTransform();g.clearRect(ox,oy,cell,cell);
   m={a:density,d:density,e:ox+18*density,f:oy+7*density};
   // Broken pools of light and occasional bounce from the opposing line.
   const fromSun=face*(x<437?1:-1),d=n[2]<.27?-fromSun:fromSun;
   const pool=drift(x*.019+row*.42,572);
   const bounce=clamp(.39*pool+.73*n[21]-.07);
   const blue=b?n[15]>.36:n[15]>.79;
   const tone=blue?36:41;
   const sideLight=n[12],width=2.8+5*n[14];
   const dust=sideLight<.26||n[19]<.17;
   const strength=.73+.26*bounce;
   function dab(a,y,dx,dy,r,c,opacity,k){
     stroke(d*a,y,d*dx,dy,r,c,opacity*strength,id+k)
   }
   if(dust){
     // Low reflected fire cuts across the visor in the haze.
     dab(-4,4,8,6,8.6,tone+1,.90,2);
     dab(-3,9,7,3,5.6,tone+2,.94,1);
     dab(-5,9,4,3,2.7,tone+3,.75*bounce,2)
   }else if(sideLight<.51){
     dab(3,2,1,10,width,tone+(bounce>.55?2:1),.97,5);
     dab(-1,3,5,2,4,tone+2,.93,2);
     dab(6,6,-2,6,2.5,tone+3,.76,4);
     dab(1,6,5,.6,1.83,b?10:1,.94,1)
   }else if(sideLight<.78){
     // The dome catches a high overcast sky. A lower reflected band
     // breaks before the opposite cheek.
     dab(-4,4,7,-2,width,tone+(n[4]>.57?3:2),.87,5);
     dab(0,8,6,-1.4,3.9,tone+1,.93,1);
     dab(-3,10,2,3,3,tone+2,.86,3)
   }else{
     dab(-5,3,7,2,6.1,tone,.92,1);
     dab(-5,8,8,-1,5.4,tone+1,.75,5);
     dab(4,2,2.4,6,1.93,tone+3,.82,1)
   }
   if(n[16]<.67)dab(-1.8,1.1,3.3+n[4]*2.6,1.2-n[9]*3,1.67,tone+4,.33+.6*bounce,4);
   if(n[4]>.62)dab(5,4,2.2,2,1.36,blue?30:23,.52+.48*bounce,5);
   if(n[5]>.32){
     dab(-5,14,-5.1,3,3.3,tone+1,.86,2);
     dab(-5,13,-2-5*n[13],2.6,1.56,tone+3,.7*bounce,1)
   }
   g=out;m=target;
   lighting[id]={ox,oy,dust,load:.76+.21*bounce+.12*n[8]}
 }
 function reflected(p,head,ox,scale,angle){
   const k=scale*fieldLayout.zoom,d=p.face,lamp=lighting[p.id];
   const hx=head[0]*d*k,hy=-head[1]*k;
   const px=ox+hx*cos(angle)-hy*sin(angle),py=p.y+hx*sin(angle)+hy*cos(angle);
   const az=angle+head[2]*d,c=cos(az)*k,q=sin(az)*k;
   g.setTransform(m.a*c*d,m.d*q*d,-m.a*q,m.d*c,m.e+m.a*px,m.f+m.d*py);
   g.globalAlpha=1;g.drawImage(gleam,lamp.ox,lamp.oy,cell,cell,-18,-7,span,span)
 }
 function impression(p,light){
   const {x,y,s,row,depth,b,id,action,phase}=p;
   const n=noise[id],t=row*.25,side=p.face;
   const life=1-depth,step=poseIndex(action,phase);
   const pool=drift((p.homeX+row*16)*.025,56+row);
   const lit=clamp(.56*n[0]+.63*pool-.10);
   const style=b||action==='watch'?id%3:0;
   const rough=row<2||row===2&&n[3]<.23||row===3&&lit<.18;
   const pose=host.impression(b,action,step,style,rough);
   if(!pose)return;
   const scale=(p.crest?p.crest.h:s*(30+27*t+7*n[2]))/134,angle=p.crest?0:(n[1]-.5)*.173*life;
   const z=(n[10]-.5)*1.92;
   const c=cos(angle),q=sin(angle);
   const ox=p.crest?p.crest.foot:x+z;
   g.setTransform(m.a*c*side,m.d*q*side,-m.a*q,m.d*c,m.e+m.a*ox,m.f+m.d*(p.crest?.y??y));
   if(p.battle&&pose.baseX!=null){
     // An opaque underpainting covers the previous knight before the
     // broken strokes go on. Both passes follow the identical pose.
     g.globalAlpha=life;
     const sample=pose.sampling||1;
     g.drawImage(pose.sheet,pose.baseX+(p.crest||lighting[id]?.dust?core.width/2*sample:0),pose.baseY,core.width/2*sample,paper.h/2*sample,
       (core.left-fieldLayout.x)*scale,-fieldLayout.y*scale,core.width*scale,fieldLayout.height*scale)
   }
   g.globalAlpha=light*(.39+.61*life)*(p.battle&&!p.crest?lighting[id].load:1);
   // The dry strokes are a glaze over that solid colour.
   const part=p.crest ? .60+.135*n[7] : life<.99?1:min(1,.44+.27*t+.31*n[15]);
   const Y=-fieldLayout.y*scale,H=fieldLayout.height*scale;
   const strip=(u,v)=>g.drawImage(pose.sheet,pose.x,pose.y+u*pose.h,pose.w,pose.h*(v-u),-fieldLayout.x*scale,Y+H*u,fieldLayout.width*scale,H*(v-u));
   if(p.crest)strip(0,part);
   else if(p.battle&&life>.99){
     // A few short strokes pick out the head and bent arms. The lower
     // register stays almost entirely inside the common shadow.
     const breakAt=.26+.081*n[4],tail=.45+.15*n[17];
     strip(0,breakAt);g.globalAlpha*=.66+.12*n[13];strip(breakAt,tail);
     g.globalAlpha*=.27+.36*n[22];strip(tail,.83);
     const head=gestureHead(action,step-step%2,b);
     if(head)reflected(p,head,ox,scale,angle)
   }
   else if(part>.935)strip(0,1);
   else{
      strip(0,part-.10);g.globalAlpha*=.68;strip(part-.10,part);g.globalAlpha*=.47;strip(part,min(1,part+.11));
   }
 }
 function draw(p,book,slot){
   if(p.crest)return ridge(p,book,slot);
   const {x,y,s,row,depth,b,id,action,phase}=p;
   const n=noise[id],t=row*.25,side=p.face;
   const c=b?9:0;
   const pale=b?25:17,light=b?28:21;
   const down=depth,life=1-depth;
   if(down>.95){
     stroke(x-8*s,y-3*s,17*s,1,5*s,pale,.58,id);
     if(n[1]>.4)stroke(x-6*s,y-4*s,6*s,1,1.1*s,light,.54,id+2);
     return
   }
   const sway=action==='watch'?.18*sin(phase*6.2831853+n[2]*2.6):0;
   const tilt=p.motion?(p.motion.headX-4)/17:0;
   const height=s*(30+27*t+7*n[2])*(1-down*.91);
   const a=x+s*side*(n[9]*4+2.1*sway+tilt*2.64+down*14);
   const h=y-height+s*(sway*1.35+2.23*n[11]);
   // A broken wash of light across the mass, with several heads disappearing
   // inside each shadow. The placement stays the same on every visit.
   const pool=drift((p.homeX+row*16)*.025,56+row);
   const lit=clamp(.61*n[0]+.73*pool-.205);
   const k=s*(.488+.443*t),j=id+2;
   // Control the focal plane with islands of light, not a uniform
   // change in detail across a horizontal row.
   const focus=.49*n[22]+.27*n[17]+.35*pool+.28*t;
   const reveal=clamp((focus-.49)*1.42)*(.32+.50*t);

   const catchLight=lit*(.94+.18*t)*life;
   if(book)stamp(book,slot,p.x-p.homeX,p.y-p.homeY);
   else if(p.battle){
     // Lay in shadow only below the collar. The entire contour above it
     // belongs to the moving study, so a turning head never leaves a
     // second broad helmet behind.
     const mid=y-height*.53,shoulder=h+height*(.225+.094*n[13]);
     const drag=(n[6]-.53)*11*k;
     stroke(x+drag,mid,a-x-drag,shoulder-mid,(13+6*n[2])*k,c+1+floor(2*n[4]),.95*life,j);
     stroke(a-side*5*k,shoulder+.2*k,side*10*k,(n[19]-.5)*k*9,7.5*k,c+1,.84*life,j+2);
     stroke(a,shoulder,-side*k*(7+9*n[8]),k*(12+8*n[15]),(6+4*n[0])*k,b?11:4,.79*life,j+3);
     stroke(a-side*3*k,shoulder+4*k,side*(6+7*n[9])*k,8*k,5*k,c+2,.86*life,j+1);
     if(n[8]>.29)stroke(a-side*3*k,shoulder+4*k,-side*8*k,12*k,5.1*k,b?13:5+floor(n[21]*2),.66*life,id);
     if(n[3]>.42)stroke(a+side*3*k,mid,-side*11*k,k*(6+10*n[17]),4.3*k,b?14:7,.28*life,id+4);
     if(n[6]>.73)stroke(a-side*6*k,shoulder+3*k,side*3*k,9*k,1.6*k,pale+2,.54*catchLight,j+4);
     if(slot)return
   }else{
   stroke(x,y-3*s,a-x,h-y+7*k,(15+8*n[7])*k,c+floor(1+n[10]*3),.96,j);
   stroke(a-10*k,h+11*k,20*k,(n[1]-.51)*9*k,10*k,c+floor(n[1]*3),.94,j+1);
   stroke(a-s,h+9*k,2*s,-8*k,(6.6+2.2*n[10])*k,c+floor(n[4]*2),.99,id);
   if(n[3]<.68){
     const length=(6+17*n[1])*k;
     stroke(a-side*6*k,h+8*k,-side*k*(3.7+11*n[16]),length,(6+8*n[2])*k,b?12:4+floor(n[10]*3),.88*life,id+3)
   }
   if(t>.4&&n[4]>.22&&reveal<.59){
     const sx=a-side*6*k,sy=h+k*(13+3*n[13]);
     // Flecks of dye, interrupted shield tips, a few folded shoulders.
     stroke(sx,sy,side*3*k,(10+7*n[2])*k,(7+5*n[1])*k,b?12:5+floor(n[21]*3),.87*life,j);
     stroke(sx+side*k,sy,-side*4.5*k,(1+n[9])*k,1.84*k,light-2,.86*catchLight,j+4);
     if(n[19]>.42)stroke(sx,sy+5*k,side*1.6*k,3*k,2.32*k,light,.77*catchLight,j+2)
   }
   if(reveal<.57&&(n[7]<.77||lit>.5)){
     const tone=b?12+floor(4*lit):24+floor(4*lit);
     // Each glimpse has a different exposed side. Lose the lower
     // edge and let two broken arcs suggest the turned shoulder.
     const d=side*(n[12]>.46?1:-1),W=k*(3+3*n[20]);
     stroke(a-d*1.4*k,h+9*k,-d*W,k*(1.8+4*n[16]),2.55*k,tone,.58*life,id+3);
     stroke(a-d*W,h+11*k,d*1.1*k,k*(3+5*n[8]),2.8*k,tone,.44*life,id);
     stroke(a-2.3*k,h+3.6*k,2.7*k,-3.74*k,3.7*k,tone,.94*life,id+1);
     stroke(a,h+k,side*3*k,3.6*k,1.84*k,tone,.55*life,id+5)
   }
   if(t>=.5&&n[5]>.19&&reveal<.33){
     // The middle group still catches some individual strokes of cloth,
     // gilt trim and reflected light. Nothing reaches to the boot line.
     const f=(n[15]-.5)*6,dx=(side*3+f)*k,ruby=b?14:7;
     stroke(a-dx,h+15*k,-side*(8+n[10]*8)*k,(16+11*n[17])*k,5*k,ruby,.31*life,id+2);
     stroke(a+dx,h+12*k,side*(2+n[7]*3)*k,(9+5*n[21])*k,3*k,pale+1,.53*life,id);
     if(n[5]>.64)stroke(a+dx+2*k,h+15*k,side*(4+n[16]*6)*k,(sway*7+1)*k,1.48*k,light,.54*catchLight,j+6);
     stroke(a-side*2*k,h+4*k,4*side*k,-1.18*k,1.32*k,c,.96*life,id+7);
     if(n[11]>.56)stroke(a+side*k,h+3*k,side*1.47*k,2.2*k,.85*k,light,.86*catchLight,j+8)
   }

   if(lit>.33&&reveal<.51){
     const top=a+side*.46*k;
     stroke(top-k,h+.69*k,k*(1.9+n[7]*2.6),k*(n[4]-.51)*4,1.26*k,light,catchLight,j+1);
     if(n[3]>.3)stroke(top+side*1.1*k,h+7.31*k,side*(3.5+5*n[6])*k,2.3*k,1.37*k,pale+2,life*.84,j+5)
   }
   if(lit>.63&&reveal<.39){
     const spark=light+floor(2.75*n[15]);
     stroke(a-.76*k,h+.68*k,(.6+2.42*n[19])*k,-.38*k,1.47*k,spark,life,id);
     if(n[8]>.29)stroke(a-7*k,h+8*k,2.65*k,-1.22*k,1.92*k,light,.88*life,j)
   }
   if(slot)return
   }
   if(p.battle)impression(p,.275+.15*lit+.39*reveal+.075*n[7]);
   else if(reveal>.04)impression(p,reveal);
   if(n[8]<(t<.4?.29:.44)&&life>.6&&reveal<.48){
     const X=p.motion?x+side*p.motion.handX*height/118:a+side*5*k;
     const Y=p.motion?y-p.motion.handY*height/118:h+15*k;
     const turn=p.motion?.angle??(.28*sway+.79*n[12]-.12);
     const l=(15+19*n[5])*k,dx=side*sin(turn)*l,dy=-cos(turn)*l;
     const x0=X+dx,y0=Y+dy;
     stroke(X,Y,dx,dy,k*(.96+1.16*t),c+1,.87*life,id);
     stroke(x0,y0,-dx*.71,-dy*.71,k*.98,pale+2,catchLight,id+1);
     if(n[16]>.57)stroke(x0,y0,-dx*.36,-dy*.36,k*.77,light+1,catchLight*.91,id+2)
   }
 }
 // A continuous bank of ash behind the crest. The ground reaches slightly
 // above the soles even when a whole neighbourhood is missing. Scumble
 // the same smoke across the resting point to soften the backlight.
 function terrain(){
   const W=1896,H=150,x0=432-W/2,y0=198;
   const out=g,target=m;
   function plate(veil){
     const c=surface();c.width=W*2;c.height=H*2;
     g=c.getContext('2d');m={a:2,d:2,e:-2*x0,f:-2*y0};
     g.setTransform(2,0,0,2,m.e,m.f);
     // Each translucent pass has its own broken edge. High points pick
     // up just the haze, while the bases disappear into warm shadow.
     for(let pass=0;pass<12;pass++){
       const u=pass/11;
       g.beginPath();g.moveTo(x0,y0+H);
       for(let x=x0;x<=x0+W;x+=2){
         const edge=slope(x)-41+u*41+(veil?8:0)
            +10*(drift(x*.026,33+pass)-.5)+5*(drift(x*.19,18+pass)-.5);
         g.lineTo(x,edge)
       }
       g.lineTo(x0+W,y0+H);g.closePath();
       g.globalAlpha=veil?.026+.052*u:.046+.36*u;
       g.fillStyle=veil?(pass<6?'#b07753':'#432e31'):(pass<4?'#724336':pass<7?'#5b3a32':pass<10?'#3b2829':'#221924');
       g.fill()
     }
     for(let i=0;i<(veil?850:2400);i++){
       const x=x0+random(i,24)*W,far=random(i,26)>.68;
       const y=slope(x)+(far?-24:0)+random(i,37)*30-11;
       const shade=far?24+floor(4*random(i,907)):31+floor(4*random(i,38));
       stroke(x-19,y,13+random(i,39)*51,(random(i,42)-.51)*17,
         3+random(i,48)*11,shade,(veil?.11:far?.24:.49)*random(i,49),i)
     }
     g.setTransform(2,0,0,2,m.e,m.f);g.globalAlpha=1;g.globalCompositeOperation='destination-in';
     const fade=g.createLinearGradient(x0,0,x0+W,0);
     fade.addColorStop(0,'#0000');fade.addColorStop(.12,'#000');fade.addColorStop(.88,'#000');fade.addColorStop(1,'#0000');
     g.fillStyle=fade;g.fillRect(x0,y0,W,H);
     const soft=g.createLinearGradient(0,y0,0,y0+H);
     soft.addColorStop(0,'#0000');soft.addColorStop(.26,'#000');soft.addColorStop(.64,'#000');soft.addColorStop(1,'#0000');
     g.fillStyle=soft;g.fillRect(x0,y0,W,H);
     return c
   }
   const layers=[plate(false),plate(true)];
   g=out;m=target;
   return (ctx,i)=>ctx.drawImage(layers[i],x0,y0,W,H)
 }
 const bank=terrain();
 // Paint one unique study per standing person and a separate fixed
 // bank of shadow underneath. There is no candidate data, score or
 // uniform in these reusable brush marks.
 const books=[[],[]];
 function prepare(layer){
   const sheets=books[+layer[0].battle];
   const r=layer[0].row,far=!!layer[0].crest;
   const old=sheets[r];
   if(old&&old.slots.length===layer.length&&layer.every((p,i)=>{
     const q=old.slots[i].pose;
     return p.id===q.id&&p.s===q.s&&p.homeX===q.x&&p.homeY===q.y
   }))return old;
   const out=g,target=m,d=2,cols=8,rows=Math.ceil(layer.length/cols);
   const w=far?112:84,h=far?80:106;
   const canvas=old?.canvas||surface();
   const width=w*d*cols,height=h*d*rows*(far?2:1);
   if(canvas.width!==width)canvas.width=width;
   if(canvas.height!==height)canvas.height=height;
   g=canvas.getContext('2d');g.resetTransform();g.clearRect(0,0,width,height);
   const slots=[],last=[null,null];
   function place(sx,sy,x,y){
     g.save();g.resetTransform();
     g.beginPath();g.rect(sx,sy,w*d,h*d);g.clip();
     m={a:d,d,e:sx-d*x,f:sy-d*y}
   }
   for(let i=0;i<layer.length;i++){
     const p=layer[i],side=+p.b;
     const pose={...p,x:p.homeX,y:p.homeY,phase:0,motion:null,depth:0,action:'watch'};
     const sx=i%cols*w*d,sy=floor(i/cols)*h*d;
     const left=p.homeX-w*.5,top=p.homeY-h+14;
     const slot={pose,sx,sy,left,top,prev:last[side]};
     if(far){
       pose.crest=crest(pose);
       const q=slot.prev!=null?slots[slot.prev].pose:null;
       slot.ground=sy+rows*h*d;
       slot.start=(q?(q.crest.x+pose.crest.x)*.5:pose.crest.x)-w*.5;
       // Fix the downstroke to the ground. Neither end is driven by
       // a moving head, even while two adjacent figures are advancing.
       place(sx,slot.ground,slot.start,top+5);
       joinRidge(q,pose);
       g.restore();

       last[side]=i
     }
     if(p.battle&&!far)burnish(p);
     place(sx,sy,left,top);
     draw(pose,null,slot);
     g.restore();slots.push(slot)
   }
   g=out;m=target;
   // Keep visual depth fixed to the terrain, independent of the arm
   // currently raised or which side happens to be drawn first.
   const order=slots.map((_,i)=>i);
   if(layer[0].battle){
     const foot=i=>slots[i].pose.crest?.y??slots[i].pose.y;
     order.sort((i,j)=>foot(i)-foot(j))
   }
   return sheets[r]={slots,canvas,w,h,d,order,base:old?.base}
 }
 function stamp(book,slot,dx,dy,shadow=0){
   const {canvas,w,h,d}=book;
   g.setTransform(m.a,0,0,m.d,m.e,m.f);
   g.globalAlpha=shadow||1;
   g.drawImage(canvas,slot.sx,shadow?slot.ground:slot.sy,w*d,h*d,shadow?slot.start:slot.left+dx,slot.top+(shadow?5:dy),w,h)
 }
 function shadows(book,layer){
   for(let i=0;i<layer.length;i++){
     const p=layer[i],slot=book.slots[i];
     if(p.crest&&slot.prev!=null){
       const alpha=1-max(p.depth,layer[slot.prev].depth);
       if(alpha>.01)stamp(book,slot,0,0,alpha)
     }
     if(p.depth<1)wash(p.depth?p:slot.pose)
   }
 }
 // Each row has at most 46 places. Cache its stationary shadow until
 // the occupied places change. During a fall each edge fades separately.
 function undercoat(book,layer){
   let key=0;
   for(const p of layer){
     if(p.depth>0&&p.depth<1)return shadows(book,layer);
     key=key*2+(p.depth===0?1:0)
   }
   if(book.key!==key){
     const out=g,target=m,scale=1.5;
     const xs=layer.map(p=>p.homeX),ys=layer.map(p=>p.homeY);
     const x=floor(min(...xs))-62,y=floor(min(...ys))-70;
     const plane=book.base??surface();
     plane.width=Math.ceil((max(...xs)-x+62)*scale);
     plane.height=Math.ceil((max(...ys)-y+29)*scale);
     g=plane.getContext('2d');m={a:scale,d:scale,e:-x*scale,f:-y*scale};
     shadows(book,layer);
     g=out;m=target;book.base=plane;book.key=key;book.x=x;book.y=y
   }
   g.setTransform(m.a,0,0,m.d,m.e,m.f);
   g.globalAlpha=1;
   g.drawImage(book.base,book.x,book.y,book.base.width/1.5,book.base.height/1.5)
 }
 return {
   add(i,x,y,s,b,battle,form,phase,depth,t,age){
     const row=floor(i/(battle?23:22));
     const id=i+(b?127:0),n=noise[id];
     const width=battle?.81+.111*row:.69+.079*row;
     const size=width*(.903+.17*n[6])*(1+.25*(s-width));
     const motion=battle?skirmish(id,row,b,t,age):null;
     const p={x,y,s:size,b,id,row,battle,action:form,phase,depth,face:motion?.face??1,motion:null};
     p.homeX=x;p.homeY=y;
     if(motion&&form!=='fall'&&form!=='rise'){
       p.action=motion.action;p.phase=motion.phase;p.motion=motion;
       p.x+=motion.dx
     }
     if(battle&&row<2)p.crest=crest(p);
     (rows[row]??=[]).push(p);
     return p.crest||{X:p.x,y:p.y}
   },
   bank,
   paint(ctx){
     g=ctx;m=g.getTransform();g.save();
     for(const layer of rows){
       if(!layer?.length)continue;
       const book=prepare(layer);
       undercoat(book,layer);
       for(const i of book.order){
         const p=layer[i];
         if(p.depth)draw(p);
         else draw(p,book,book.slots[i])
       }
       layer.length=0
     }
     g.restore()
   }
 }
}
