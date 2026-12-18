// The fitting room has one renderer and one replaceable pending request.
// Rapid turns/scrubs never queue up a replay of the whole drag.
import {renderKnight} from './host.js?v=measure';
const cache=new Map();
// A close-up on a dense display can exceed 900 physical pixels. Budget
// the cache by pixels so the larger stills cost no additional cache space.
export const fittingScale=()=>Math.min(5,Math.max(3,Math.ceil((globalThis.devicePixelRatio||1)*1.65)));
const budget=36*208*164*9;
let pixels=0;
let worker,active,next,latest;
function finish(frame){
  const job=active;active=null;
  cache.set(job.key,frame);
  pixels+=frame.width*frame.height;
  // Keep the whole report loop and bound native
  // bitmap storage promptly when cycling through kits and angles.
  while(pixels>budget&&cache.size>1){
    const oldest=cache.keys().next().value;
    const old=cache.get(oldest);
    pixels-=old.width*old.height;
    old.close?.();cache.delete(oldest)
  }
  if(job===latest)job.show?.(frame);
  else if(next&&!next.exact&&next.target===job.target&&next.outfit===job.outfit)job.show?.(frame,true);
  pump()
}
function fallback(){
  worker?.terminate();worker=null;
  const pending=active;active=null;
  next??=pending;pump()
}
function pump(){
  if(active||!next)return;
  const job=next;next=null;
  if(job.target&&!job.target.isConnected)return;
  const ready=cache.get(job.key);
  if(ready){job.show?.(ready);return}
  active=job;
  if(worker===undefined){
    worker=null;
    if(typeof Worker!=='undefined'&&globalThis.OffscreenCanvas?.prototype.transferToImageBitmap){
      try{
        worker=new Worker(new URL('./fitting-worker.js?v=measure',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>finish(data);
        worker.onerror=fallback
      }catch{}
    }
  }
  if(worker)worker.postMessage(job.pose);
  else finish(renderKnight(job.pose))
}
export function fit(gear,state,n,yaw,target,exact,show,enemy=false,style=0,samples=32,transfer=false,sample){
  const scale=target?target.width/208:fittingScale();
  const outfit=[scale,enemy,style,samples,transfer,gear.helm,gear.plate,gear.weapon].join('/');
  const key=[outfit,state,n,yaw].join('/');
  const pose={gear:{...gear},state,enemy,style,scale,preview:true,angle:yaw*Math.PI/12,phase:n/samples,transfer,sample};
  const job={key,outfit,pose,target,exact,show};
  if(!target&&active)return;
  latest=job;
  next=null;
  const ready=cache.get(key);
  if(ready){
    cache.delete(key);cache.set(key,ready);show?.(ready);
  }else{
    if(target)target.setAttribute('aria-busy','true');
    next=job;pump()
  }
}
