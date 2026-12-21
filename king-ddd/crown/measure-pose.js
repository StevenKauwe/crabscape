// The same compressed joint frames drive the atlas, kit changes and turntable.
import {axes,add,mul,cross,loadout,skeleton,sub,norm,mix} from './pose.js?v=measure';
import {costume,unpack,makeKnight,sockets} from './harness.js';
import {illuminate} from './oil-figure.js';
import score from './oils/measure/score.js';
import item from './oils/measure/costume.js';
const studio=costume(unpack(item)),fitted=costume();
const {min,max,PI}=Math;
export const turnZoom=.89,turnAngle=PI*.32;
export function fittingSample(bank,{clip,index}){
  const q=clip.start+2*index*score.stride;
  // Copy just one actor into a small buffer for postMessage.
  return bank.slice(q,q+score.stride)
}
export function turnPose(sample,angle,gear){
  return {...actor(sample,{start:0},0,false,gear),angle:angle+turnAngle}
}
let loading;
export function loadPoses(){
  return loading??=fetch(new URL('./oils/measure/rig.bin',import.meta.url)).then(async response=>{
    if(!response.ok)throw Error('Missing performance');
    const bank=new Int16Array(await response.arrayBuffer());
    const last=score.clips.at(-1);
    if(bank.length!==last.start+2*last.frames.length*score.stride)throw Error('Incomplete performance');
    return bank
  }).catch(e=>{loading=null;throw e})
}
export function actor(bank,clip,n,enemy,gear={}){
  let q=clip.start+(2*n+(+enemy))*score.stride;
  const vector=s=>[bank[q++]/s,bank[q++]/s,bank[q++]/s],bones={};
  for(const tag of score.joints){
    const o=vector(128),i=vector(32760),j=vector(32760);
    bones[tag]={o,i,j,k:cross(i,j)}
  }
  const kit=loadout({enemy,gear}),palm=bones.palmN;
  const i=kit.hand===1?palm.k:add(mul(palm.k,.4539905),mul(palm.i,.8910065));
  bones.grip={o:palm.o,i,j:palm.j,k:cross(i,palm.j)};
  for(const f of [bones.chest,bones.head,bones.footN,bones.footF])f.at=axes(f.o,f.i,f.j,f.k);
  const rig={kit,chest:bones.chest,p:bank[q++]/1024,flutter:[bank[q++]/256,bank[q++]/256],
              style:0,drive:0,t:0,prone:0,settle:0};
  return {enemy,rig,bones,costume:kit.hand?fitted:studio,angle:(enemy?-1:1)*(PI/2-score.bias)}
}
// Keep the original stride and eligibility timing. The upper body travels
// with the gait, and the final planted pose is the common paired downbeat.
function arrival(bank,solo,gear){
  const {enemy,state,phase}=solo;
  const start=actor(bank,score.clips[0],0,enemy,gear);
  if(state==='watch')return start;
  const rig=skeleton({enemy,state,phase,gear}),bones=sockets(rig);
  const angle=enemy?PI:0,offset=start.angle-angle;
  const c=Math.cos(offset),s=Math.sin(offset);
  const turn=([x,y,z])=>[x*c+z*s,y,z*c-x*s];
  const shift=sub(bones.chest.o,turn(start.bones.chest.o));
  const travel=state==='march'||state==='land';
  const u=travel?rig.settle:min(1,rig.t*4);
  if(u===0)return start;
  const lower=/^(hip|foot|knee|shin|thigh)/;
  for(const [tag,src] of Object.entries(start.bones)){
    const from=turn(src.o),to=travel&&!lower.test(tag)?add(from,shift):bones[tag].o;
    const v=travel&&!lower.test(tag)?0:u;
    const j=norm(mix(turn(src.j),bones[tag].j,v));
    const i=norm(cross(j,mix(turn(src.k),bones[tag].k,v)));
    const o=mix(from,to,u),k=cross(i,j);
    bones[tag]={o,i,j,k,at:axes(o,i,j,k)}
  }
  rig.chest=bones.chest;
  rig.flutter=start.rig.flutter.map(v=>v*(1-u));
  return {...start,rig,bones,angle}
}
// Rasterize against the same depth plane, even when a cape crosses the other actor.
// Scratch storage is local to the offline compiler or the costume worker.
export function projector(density){
 const w=Math.ceil(336*density),h=Math.ceil(238*density),ox=w/2,oy=h-34*density;
 const px=new Uint8ClampedArray(w*h*4),depth=new Float32Array(w*h);
 const out=new Uint8ClampedArray(px.length),front=new Float32Array(w*h);
 return (bank,clip,n,gear,solo)=>{
   front.fill(-9999);out.fill(0);
   let l=w,r=0,top=h,bottom=0;
   for(const enemy of solo?[solo.enemy]:[false,true]){
     const cfg=solo?arrival(bank,solo,gear):actor(bank,clip,n,enemy,gear),triangles=makeKnight(cfg);
     const d=solo?0:enemy?1:-1;
     depth.fill(-9999);px.fill(0);
     illuminate(triangles,px,depth,w,h,density,ox+d*score.dist*density/2,oy,cfg);
     for(let y=0,id=0,k=0;y<h;y++)for(let x=0;x<w;x++,id++,k+=4){
        if(!px[k+3]||depth[id]+d*score.lane<front[id])continue;
        front[id]=depth[id]+d*score.lane;
        const blue=enemy?max(0,min(1,(px[k+2]-px[k]-6)/26)):0;
        out[k]=px[k]*(1.063-blue*.20)+5;
        out[k+1]=px[k+1]*(1.021+.06*blue)+2;
        out[k+2]=px[k+2]*(.986+.24*blue)+2;
        out[k+3]=solo?px[k+3]*min(1,max(0,1.5-(y-oy)/density*.48)):px[k+3];
        l=min(l,x);r=max(r,x);top=min(top,y);bottom=max(bottom,y);
     }
   }
   if(r<l||!l||!top||r>=w-1||bottom>=h-1)throw Error('Performance outside paint area '+(solo?.state||clip.name)+' '+n);
   // All crops align to two-pixel boundaries for supersampled baking.
   l=max(0,(l-4)&~1);top=max(0,(top-4)&~1);
   const width=min(w,(r+6)&~1)-l,height=min(h,(bottom+6)&~1)-top;
   const rgba=new Uint8ClampedArray(width*height*4);
   for(let y=0;y<height;y++){
     const a=((y+top)*w+l)*4;
     rgba.set(out.subarray(a,a+width*4),y*width*4)
   }
   return {rgba,width,height,x:(l-ox)/density,y:(top-oy)/density}
 }
}
