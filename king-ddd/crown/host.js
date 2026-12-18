import {impressions,paper} from './gesture.js?v=measure';
import {makeKnight} from './harness.js';
import {illuminate} from './oil-figure.js';
import {turnPose,turnZoom} from './measure-pose.js';
import rank from './oils/measure/rank.js';
export {makeKnight};
const {floor,cos}=Math;

export function renderKnight(settings={}){
 const model=settings.sample?turnPose(settings.sample,settings.angle,settings.gear):settings;
 const tris=makeKnight(model),close=settings.hero;
 const field=settings.field&&!close;
 const fit=settings.preview;
 const res=fit?(settings.scale||3):field?fieldLayout.density:1;
 const z=close?8.69:fit?res*(settings.sample?turnZoom:1):fieldLayout.zoom*res;
 const size=(close?440:field?224:fit?208:176)*res;
 const ox=(close?195:field?fieldLayout.x:fit?104-(settings.state==='duel'?6:0)*cos(settings.angle||0):settings.center?88:71)*res;
 const oy=(close?1008:fit?153:fieldLayout.y)*res;
 const height=field?176*res:fit?164*res:size;
 const canvas=typeof document==='undefined'?new OffscreenCanvas(size,height):document.createElement('canvas');
 if(canvas.width!==size)canvas.width=size;
 if(canvas.height!==height)canvas.height=height;
 const ctx=canvas.getContext('2d');
 const frame=ctx.createImageData(size,height),px=frame.data,depth=new Float32Array(size*height).fill(-9999);
 illuminate(tris,px,depth,size,height,z,ox,oy,settings);
 ctx.putImageData(frame,0,0);return canvas
}

// The older individual poses remain readable by offline tools and fallbacks.
const clashTicks=[],clashCells=new Uint8Array(48);
for(let i=0;i<48;i++){
 if(i%2===0||i>=12&&i<28)clashTicks.push(i);
 clashCells[i]=clashTicks.length-1
}
export const frames={watch:36,march:36,land:7,duel:clashTicks.length,guard:24,fall:22,rise:26};
const states=['watch','march','land','fall','rise'];
export const washes={watch:'impressions/watch',march:'impressions/march',rank:'measure/rank',fall:'impressions/fall',rise:'impressions/rise'};
export function studyCell(blue,state,step,style){
  if(state==='rank')return (blue?rank.tracks[0].length:0)+step/2;
  return (style+(blue?1:0))*Math.ceil(frames[state]/2)+step/2
}
const once=state=>state==='fall'||state==='rise'||state==='land';
export const phaseAt=(state,n)=>state==='duel'?(clashTicks[n]??48)/48:n/(frames[state]-(once(state)?1:0));
export function poseIndex(state,phase){
 if(state==='rank')return 2*(floor(phase*rank.tracks[0].length)%rank.tracks[0].length);
 if(state==='duel')return clashCells[Math.max(0,Math.min(47,floor(phase*48)))];
 const count=frames[state];
 return once(state)?Math.round(phase*(count-1)):Math.min(count-1,floor(phase*count))
}
export const fieldLayout={x:88,y:163,zoom:1.12,width:224,height:176,density:1.5};
export function cropStudy(sheet,x,y,rough,sampling=1){
 const {w,h}=paper;
 return {sheet,x:(rough?x+w:x)*sampling,y:y*sampling,w:(rough?w/2:w)*sampling,h:(rough?h/2:h)*sampling,
   baseX:(x+w)*sampling,baseY:(y+h/2)*sampling,sampling}
}
export function sculpt(gear,live=true){
 const memo=[new Map(),new Map()];
 const key=(state,n,variant)=>state+'-'+n+'-'+variant;
 let painter,delay,revision=0;
 // Download the default rendered poses from this local installation. A
 // changed kit still uses the very same meshes and brush pass in the worker.
 const pages={},dabs={},studies=[new Map(),new Map()],pending=new Set();
 let preparing=false,sendStudy;
 const original=()=>!(gear.helm||gear.plate||gear.weapon);
 // A live atlas must be decoded before it is handed to drawImage.
 // HTMLImageElement.decode() alone can be evicted between the gate and
 // first contact. Retain the decoded bitmap for each foreground action.
 function loadSheet(state){
   pending.add(state);
   const url=new URL('./oils/poses/'+state+'.webp?v=measure',import.meta.url);
   const ready=image=>{
     // Upload each large sheet once on decode. Drawing an atlas for
     // the first time during a clash would otherwise stall that frame.
     if(live&&image.close&&typeof OffscreenCanvas!=='undefined'){
       try{
         const texture=new OffscreenCanvas(image.width,image.height);
         texture.getContext('2d').drawImage(image,0,0);
         const resident=texture.transferToImageBitmap();
         image.close();image=resident
       }catch{}
     }
     pages[state]=image;pending.delete(state)
   };
   function fallback(){
     const sheet=new Image();sheet.decoding='async';
     sheet.onload=()=>ready(sheet);
     sheet.onerror=()=>pending.delete(state);
     sheet.src=url.href;
     sheet.decode?.().catch(()=>{})
   }
   if(!live||typeof createImageBitmap==='undefined')return fallback();
   fetch(url).then(res=>res.blob()).then(blob=>createImageBitmap(blob)).then(ready,fallback)
 }
 function localStudies(){
   for(const [state,resource] of Object.entries(washes)){
     const sketch=new Image();sketch.decoding='async';
     sketch.onload=()=>dabs[state]=sketch;
     sketch.src=new URL('./oils/'+resource+'.webp?ground=measure',import.meta.url).href;
     sketch.decode?.().catch(()=>{})
   }
 }
 // Arrival owns the live march. Keep a small landing sheet for first
 // paint while it decodes. The armory only needs its own red exposures.
 for(const state of states)if(!live||state!=='march')loadSheet(state);
 function onPage(enemy,state){
   return (enemy||original())&&(state!=='watch'||!enemy)
 }
 // Train and optimize independently. This worker only receives cosmetic IDs.
 // Transfer frames progressively, keeping an on-demand path for slow devices.
 function prime(){
    preparing=false;
    if(!live||typeof OffscreenCanvas==='undefined'||!OffscreenCanvas.prototype.transferToImageBitmap||
       typeof Worker==='undefined')return;
    const list=[];
    for(const state of ['watch','fall','rise']){
      for(const style of state==='watch'?[0,1,2]:[0]){
         if(original()&&(pending.has(state)||pages[state]))continue;
         for(let n=0;n<frames[state];n++){
           const id=key(state,n,style);
           if(!memo[0].has(id))list.push({state,style,enemy:false,id,n,phase:phaseAt(state,n)})
         }
      }
    }
    if(!list.length){sendStudy?.({complete:true});return}
    // A sparse pass gets every motion into the correct kit before filling
    // intermediate frames.
    const priority=job=>job.n%6?2:job.n?1:0;
    list.sort((a,b)=>priority(a)-priority(b));
    // Reuse the graphics context. Tearing it down after every kit can
    // synchronously block the renderer on all outstanding GPU commands.
    try{
      if(!painter){
        painter=new Worker(new URL('./figures.js?v=measure',import.meta.url),{type:'module'});
        painter.onmessage=({data})=>{
          const {enemy,id,frame,study}=data;
          if(data.revision!==revision){frame?.close();study?.close();return}
          if(data.complete){preparing=false;sendStudy?.({complete:true});return}
          if(study){
            const book=studies[+enemy];
            if(book.has(id))study.close();
            else if(sendStudy)sendStudy({side:+enemy,id,study});
            else book.set(id,study)
          }
          const cache=memo[+enemy];
          if(cache.has(id))frame.close();
          else cache.set(id,frame)
        };
        painter.onerror=paintFailed
      }
      preparing=true;
      painter.postMessage({gear,list,revision})
    }catch{paintFailed()}
 }
 function paintFailed(){
   painter?.terminate();painter=null;preparing=false;sendStudy?.({complete:true})
 }
 function page(enemy,state,n,style){
   if(pages[state]){
     const cell=(style+(enemy?1:0))*frames[state]+n;
     const w=fieldLayout.width*fieldLayout.density,h=fieldLayout.height*fieldLayout.density;
     return {sheet:pages[state],x:cell%10*w,y:floor(cell/10)*h,w,h}
   }
 }
 function pose(enemy,state,n,style=0){
   if(live&&(enemy||state==='march'||state==='land'))return page(enemy,'land',0,0);
   const cache=memo[+enemy],id=key(state,n,style);
   if(onPage(enemy,state)&&pages[state])return page(enemy,state,n,style);
   if(cache.has(id))return cache.get(id);
   // Never build a mesh in the live paint callback while it is being
   // sculpted elsewhere. Prefer the nearest exposure of the same action.
   if(live&&(preparing||pending.has(state))){
     for(let gap=1;gap<frames[state];gap++){
       const im=cache.get(key(state,n-gap,style))||cache.get(key(state,n+gap,style));
       if(im)return im
     }
     if(enemy&&state==='watch')return page(true,'land',frames.land-1,style);
     return page(enemy,state,n,style)
   }
   if(!cache.has(id))cache.set(id,renderKnight({enemy,gear,state,style,field:true,phase:phaseAt(state,n)}));
   return cache.get(id)
 }
 function impression(enemy,state,n,style,rough){
   const p=n-n%2,id=key(state,p,style),book=studies[+enemy];
   const {w,h}=paper;
   let x=0,y=0,sheet=book.get(id);
   if(!sheet){
     const body=memo[+enemy].get(id);
     if(body?.getContext&&!onPage(enemy,state)){
        sheet=impressions(body,style,{state,enemy,gear,style,phase:phaseAt(state,p)});book.set(id,sheet)
     }else if(dabs[state]){
        sheet=dabs[state];
        const cell=studyCell(enemy,state,p,style);
        x=cell%10*w*1.5;y=floor(cell/10)*h
     }else return null
   }
   return cropStudy(sheet,x,y,rough,state==='rank'?sheet.width/(15*w):1)
 }
 preparing=true;
 delay=setTimeout(prime,80);
 return {pose,impression,routeStudies(send){sendStudy=send;if(!send)localStudies()},change(){
   sendStudy?.({clear:true});
   clearTimeout(delay);revision++;painter?.postMessage(null);
   for(const im of memo[0].values())im.close?.();
   memo[0].clear();
   for(const im of studies[0].values())im.close?.();studies[0].clear();
   preparing=true;delay=setTimeout(prime,65)
 }}
}
