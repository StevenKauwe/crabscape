import {random} from './wind.js';
import {skeleton} from './pose.js';
const {floor,ceil,min,max}=Math;
const ease=x=>x*x*(3-2*x);
const clamp=x=>max(0,min(1,x));
// The brush marks ride the joints of the near rig. Do this work once,
// then sample the trajectories continuously without building 230 skeletons.
const tracks={};
for(const state of ['duel','guard','march']){
 tracks[state]=Array.from({length:33},(_,i)=>{
   const rig=skeleton({state,phase:i/32});
   const [x,y]=rig.head.at(0,8,0),[u,v]=rig.arms[1].end;
   return [x,y,u,v,rig.prop]
 })
}
// Exact exposures for the painted sheets, including the projected
// pitch of the visor. Each gesture is painted on the even frames.
const angles={};
for(const state of Object.keys(tracks)){
 angles[state]=Array.from({length:12},(_,i)=>{
   const {head}=skeleton({state,phase:i/12});
   const [x,y]=head.at(0,8,0);
   return [x,y,Math.atan2(head.j[0],head.j[1])]
 })
}
export function gestureHead(state,step){
 return angles[state]?.[step/2]
}
const offsets=Array.from({length:256},(_,j)=>Float32Array.from({length:12},(_,n)=>random(j,371+n*211)));
export function skirmish(id,row,blue,t,age){
 const n=offsets[id],face=(blue?-1:1)*(n[3]<.21?-1:1);
 // No common wave clock. The head holds completely still during a rest.
 // A gesture can be a full exchange, a check, or a turn cut short.
 const clock=n[0]*9+t*(.45+.37*n[1]);
 const beat=floor(clock),progress=clock-beat;
 const duration=.42+.50*random(beat,427+id);
 const event=random(beat,96+id);
 let action=event<.52?'duel':'guard',phase=clamp(progress/duration),dx=0;
 if(event<.13||event>.89)phase=.29*ease(1-Math.abs(2*phase-1));
 // The crest is already engaged. A few of the nearer silhouettes enter
 // the picture on foot and settle at different times.
 if(row>1&&n[2]<.12*row){
   const u=clamp((age-n[8]*.9)/(.59+.82*n[6]));
   if(u<1){
     action='march';phase=u;
     dx=-face*(1-ease(u))*row*(1.37+n[11]*1.89)
   }
 }
 const i=phase*32,pos=floor(i),a=tracks[action][pos],b=tracks[action][ceil(i)];
 const read=k=>a[k]+(b[k]-a[k])*(i-pos);
 return {action,phase,face,dx,headX:read(0),headY:read(1),handX:read(2),handY:read(3),angle:read(4)}
}
// The painter and the soldiers use the same contour even when the
// aspect ratio changes or all the plans on one side have been excluded.
export function slope(x){
 return 287+7*Math.sin(x*.022)-5.7*Math.cos(x*.009)+4*Math.sin(x*.041+2)
}
