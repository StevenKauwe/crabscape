import score from './oils/measure/score.js';
import entry from './oils/measure/arrival.js';
import {loadPoses,projector} from './measure-pose.js';
const density=1.25,render=projector(density);
let job;
self.onmessage=async({data})=>{
 job=data;if(!data)return;
 const {revision,gear}=data;
 try{
   const bank=await loadPoses();
   if(data!==job)return;
   const canvas=new OffscreenCanvas(1,1),ctx=canvas.getContext('2d');
   let since=performance.now();
   for(const stride of [2,6,3,1]){
    const solo=stride===2;
    for(const id of solo?[score.clips.length]:[0,2,1,5,4,3]){
     const clip=solo?entry:score.clips[id];
     for(let n=0;n<clip.frames.length;n+=stride){
       if(stride===3&&n%6===0||stride===1&&n%3===0)continue;
       const {rgba,width,height,x,y}=render(bank,clip,n,gear,solo?clip.frames[n]:null);
       canvas.width=width;canvas.height=height;
       ctx.putImageData(new ImageData(rgba,width,height),0,0);
       const image=canvas.transferToImageBitmap();
       const ready=(solo||stride===6)&&n+stride>=clip.frames.length;
       self.postMessage({revision,id,n,image,x,y,density,ready},[image]);
       if(performance.now()-since>35){
         await new Promise(resolve=>setTimeout(resolve,0));
         if(job!==data)return;
         since=performance.now()
       }
     }
    }
   }
 }catch(err){console.error(err);self.postMessage({revision,failed:true})}
}
