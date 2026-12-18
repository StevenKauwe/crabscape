// Repaint the changed kit and both distant impressions off the main thread.
import {renderKnight} from './host.js?v=measure';
import {impressions} from './gesture.js?v=measure';
let current;
self.onmessage=async({data})=>{
   // A null message cancels a batch while the new selection settles.
   current=data;
   if(!data)return;
   const {list,gear,revision}=data;
   let next=performance.now()+10;
   for(const job of list){
     const model=renderKnight({...job,gear,field:true});
     const study=job.n%2===0&&!(job.enemy&&job.state==='watch')?impressions(model,job.style,{...job,gear}).transferToImageBitmap():null;
     const frame=model.transferToImageBitmap();
     self.postMessage({revision,frame,study,enemy:job.enemy,id:job.id},study?[frame,study]:[frame]);
     if(performance.now()>=next){
       // Let cancellations through during a long batch of mesh renders.
       if(self.scheduler?.yield)await self.scheduler.yield();
       else await new Promise(resolve=>setTimeout(resolve,0));
       if(current!==data)return;
       next=performance.now()+10
     }
   }
   current=null;
   self.postMessage({revision,complete:true})
};
