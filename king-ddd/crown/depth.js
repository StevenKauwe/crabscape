import {procession} from './procession.js?v=measure';
import {standards} from './standards.js';

// Keep one finished painting per room, with at most one more in flight.
// The foreground and pointer never have to wait for the distant brushwork.
export function depthPass(canvas,host,wake){
  const plates=[null,null];
  let worker,ready=false,busy=false,local,cloth,send,current,layer;
  let slots=new Float32Array(230*6),count=0,last=-Infinity,deadline=0,previous;
  function release(){
    for(const p of plates)p?.bitmap.close();
    plates.fill(null)
  }
  function fallback(){
    if(local)return;
    worker?.terminate();worker=null;
    release();
    local=procession(host);cloth=standards();
    host.routeStudies(null);
    if(ready)host.change();
    wake()
  }
  if(canvas.isConnected&&typeof Worker!=='undefined'&&globalThis.OffscreenCanvas?.prototype.transferToImageBitmap){
    try{
      worker=new Worker(new URL('./depth-worker.js?v=measure',import.meta.url),{type:'module'});
      worker.onerror=fallback;
      worker.onmessage=({data})=>{
        if(data.failed)return fallback();
        if(data.ready){ready=true;wake();return}
        busy=false;
        slots=data.slots;
        const i=+data.battle;
        plates[i]?.bitmap.close();plates[i]=data;
        wake()
      };
      host.routeStudies(data=>{
        if(data.clear||data.complete){previous=null;wake()}
        if(!data.complete)worker.postMessage(data,data.study?[data.study]:[])
      })
    }catch{fallback()}
  }else fallback();
  function composite(g){
    if(!current)return;
    const {bitmap,layers,left,scale}=current;
    const {top,y,h}=layers[layer++];
    g.drawImage(bitmap,0,y,bitmap.width,h,left,top,bitmap.width/scale,h/scale)
  }
  return {
    invalidate(){previous=null},
    begin(g,battle,view,wind,motion,age,time,paused){
      if(local)return;
      current=plates[+battle];layer=0;count=0;
      const changed=previous!==view;
      // The rear poses have multiple painted exposures per cycle. Sample
      // their individual movement and the cloth at up to 60 Hz. Always
      // finish the very last sample on pause, resize or a room change.
      send=null;
      if(!ready||busy||(!changed&&(time===last||(!paused&&time+.0005<deadline))))return;
      deadline=(changed||time-deadline>1/60?time:deadline)+1/60;
      previous=view;last=time;
      // The source underpainting is 2×. Bound excess supersampling of
      // these transparent strips only. The front figures keep full density.
      const scale=Math.min(2.5,4096/view.width,g.getTransform().a);
      send={battle,view,wind,scale,motion,age,slots}
    },
    backdrop(g,wind,view,covered=false){
      // Inside the court, skip the outdoor standards but advance past
      // their strip. The two independent ranks behind the duels still move.
      if(covered){layer++;return}
      if(local){local.bank(g,0);cloth(g,wind,view)}
      else composite(g)
    },
    add(i,x,y,size,blue,battle,form,phase,depth,motion,age){
      if(local)return local.add(i,x,y,size,blue,battle,form,phase,depth,motion,age);
      const id=i+(blue?127:0);
      if(send){
        const k=count++*6;
        slots[k]=id;slots[k+1]=x;slots[k+2]=y;slots[k+3]=size;slots[k+4]=phase;slots[k+5]=form==='rise'?-depth:depth
      }
      const a=current?.anchors,k=id*3;
      if(a?.[k+1])return {X:a[k],y:a[k+1],Y:a[k+2]||null}
    },
    paint(g){
      if(local)local.paint(g);
      else composite(g)
    },
    bank(g,i){if(local)local.bank(g,i)},
    end(){
      if(!send)return;
      send.count=count;busy=true;
      worker.postMessage(send,[slots.buffer]);send=null
    }
  }
}
