// The fitting room has one renderer and one replaceable pending request.
// Rapid turns/scrubs never queue up a replay of the whole drag.
import {renderKnight} from './host.js';
const cache=new Map();
let worker,active,next,latest;
function finish(frame){
  const job=active;active=null;
  cache.set(job.key,frame);
  // 36 full-size studies cover a complete watch cycle. Release native
  // bitmap storage promptly when cycling through kits and angles.
  if(cache.size>36){
    const oldest=cache.keys().next().value;
    cache.get(oldest).close?.();cache.delete(oldest)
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
        worker=new Worker(new URL('./fitting-worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>finish(data);
        worker.onerror=fallback
      }catch{}
    }
  }
  if(worker)worker.postMessage(job.pose);
  else finish(renderKnight(job.pose))
}
export function fit(gear,state,n,yaw,target,exact,show,enemy=false,style=0){
  const outfit=[enemy,style,gear.helm,gear.plate,gear.weapon].join('/');
  const key=[outfit,state,n,yaw].join('/');
  const pose={gear:{...gear},state,enemy,style,preview:true,angle:yaw*Math.PI/12,phase:n/32};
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
