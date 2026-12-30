import {random} from './wind.js';
import {skeleton} from './pose.js?v=measure';
import {frames,phaseAt} from './host.js?v=measure';
import rank from './oils/measure/rank.js';
const {floor,ceil,min,max,sin,cos,atan2}=Math;
const ease=x=>x*x*(3-2*x);
const clamp=x=>max(0,min(1,x));
// The ridge is a few moving accents. Keep the strokes attached to the
// projected shoulders and hands, without evaluating 230 rigs in real time.
const march=Array.from({length:33},(_,i)=>{
   const rig=skeleton({state:'march',phase:i/32});
   const [x,y]=rig.head.at(0,8,0),[u,v]=rig.arms[1].palm;
   return [x,y,u,v,rig.prop]
});
const heads=rank.tracks.map(side=>side.map(([x,y,,,,a])=>[x,y,a]));
const arrivals=Array.from({length:frames.march/2},(_,i)=>{
   const {head}=skeleton({state:'march',phase:phaseAt('march',2*i)});
   const [x,y]=head.at(0,8,0);
   return [x,y,atan2(head.j[0],head.j[1])]
});
export function gestureHead(state,step,blue=false){
 if(state==='rank')return heads[+blue][step/2];
 if(state==='march')return arrivals[step/2]
}
const offsets=Array.from({length:256},(_,j)=>Float32Array.from({length:12},(_,n)=>random(j,371+n*211)));
export function skirmish(id,row,blue,t,age){
 const n=offsets[id],face=(blue?-1:1)*(n[3]<.21?-1:1);
 // An individual tempo, offset and a held downbeat keep the distant ranks
 // quiet. No global resampling when a wave arrives or a knight falls.
 const time=n[0]*9+t*(.192+.131*n[1]),turn=floor(time);
 const duration=.72+.21*random(turn,427+id);
 const {samples}=rank,track=rank.tracks[+blue];
 const pass=floor((track.length/samples)*random(turn,96+id));
 const progress=clamp((time-turn)/duration);
 const i=samples*progress,pos=floor(i)%samples,base=pass*samples;
 let a=track[base+pos],b=track[base+(pos+1)%samples],weight=i-floor(i);
 let action='rank',phase=(base+floor(i+.5)%samples+.5)/track.length,dx=0;
 if(row>1&&n[2]<.12*row){
   const u=clamp((age-n[8]*.9)/(.59+.82*n[6]));
   if(u<1){
     action='march';phase=u;
     dx=-face*(1-ease(u))*row*(1.37+n[11]*1.89);
     const k=u*32;
     a=march[floor(k)];b=march[ceil(k)];weight=k-floor(k)
   }
 }
 const read=k=>a[k]+(b[k]-a[k])*weight;
 const angle=a[4]+atan2(sin(b[4]-a[4]),cos(b[4]-a[4]))*weight;
 return {action,phase,face,dx,headX:read(0),headY:read(1),handX:read(2),handY:read(3),angle}
}
export function slope(x){
 return 287+7*Math.sin(x*.022)-5.7*Math.cos(x*.009)+4*Math.sin(x*.041+2)
}
