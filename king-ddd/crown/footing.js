// The stride advances by the exact distance baked into the displayed
// exposure. Quantizing the root and legs together avoids skating even on
// faster displays. A wrapped step uses the next stride's origin.
import {skeleton,stride} from './pose.js?v=measure';
import {frames,phaseAt,poseIndex} from './host.js?v=measure';
export function exposure(form,phase){
 const count=frames[form];
 if(form==='march'){
   const n=Math.round(phase*count);
   return {step:n%count,offset:stride*(n/count-phase)}
 }
 return {step:poseIndex(form,phase),offset:0}
}
const table=new Map();
export function shadows(state,n,style){
 const id=state+'-'+n+'-'+style;
 let pair=table.get(id);
 if(!pair){
   const rig=skeleton({state,style,phase:phaseAt(state,n)});
   pair=rig.legs.map(({foot})=>{
     const h=foot.at(0,-6.2,-4.65),t=foot.at(0,-6.2,11);
     if(Math.min(h[1],t[1])>.85)return null;
     const u=Math.max(0,Math.min(1,.5+(h[1]-t[1])*.21));
     return [h[0]*(1-u)+t[0]*u,4.4+Math.abs(h[0]-t[0])*.34*(1-Math.abs(2*u-1))]
   });
   table.set(id,pair)
 }
 return pair
}
