import score from './oils/measure/score.js';
import atlas from './oils/measure/atlas.js';
import entry from './oils/measure/arrival.js';
const {clips,fps}=score;
const soloId=clips.length;
// Staggered routes through the same six cues. Adjacent ranks can share a
// recovery, but their active passages fall at different times. Each route
// visits every clip once including when some front slots have fallen.
const routes=[[4,5,1,2,0,3],[5,1,2,0,3,4],[0,2,4,3,1,5],[2,3,0,5,4,1],[1,0,3,4,5,2]];
const spans=[212,301,250,220,260,280];
export const rotation=spans.reduce((a,b)=>a+b,0);
export function exposureAt(clip,t){
  let low=0,high=clip.frames.length;
  while(low+1<high){
    const mid=(low+high)>>1;
    if(clip.frames[mid][0]<=t)low=mid;else high=mid
  }
  return low
}
export function passage(j,tick,still=false){
  const round=Math.floor(tick/rotation);
  let u=still?0:tick%rotation;
  for(const id of routes[j]){
    if(u<spans[id]){
      const clip=clips[id];
      const clock=still?clip.contacts[0][0]:u*clip.duration/spans[id];
      return {id,clip,clock,round,index:exposureAt(clip,clock)}
    }
    u-=spans[id]
  }
}
function decode(url){
  if(typeof createImageBitmap==='function'){
    return fetch(url).then(r=>{if(!r.ok)throw Error('Missing atlas');return r.blob()})
      .then(blob=>createImageBitmap(blob)).then(resident)
  }
  return new Promise((resolve,reject)=>{
    const image=new Image();image.decoding='async';image.onload=()=>resolve(image);
    image.onerror=reject;image.src=url.href
  })
}
// Drawing small, changing windows into a large CPU bitmap can evict and
// upload the same texture every frame. Promote each page once at load.
function resident(image){
  if(!globalThis.OffscreenCanvas?.prototype.transferToImageBitmap)return image;
  try{
    const canvas=new OffscreenCanvas(image.width,image.height);
    canvas.getContext('2d').drawImage(image,0,0);
    const texture=canvas.transferToImageBitmap();
    image.close();return texture
  }catch{return image}
}
const key=g=>[g.helm||0,g.plate||0,g.weapon||0].join('-');
export function ensemble(gear,invalidate){
  // Keep the default fighting atlas out of the workbook's critical path.
  // A changed costume is painted from the joint bank in a cancellable worker.
  let active=false,wardrobe='',revision=0,worker,changeTimer;
  const pages=[],pending=new Set(),custom=[],complete=new Set();
  function sheet(id){
    if(pages[id]||pending.has(id))return;
    pending.add(id);
    const page=id===soloId?entry:atlas.pages[id];
    decode(new URL('./oils/measure/'+page.name,import.meta.url)).then(image=>{
      if(id===soloId||wardrobe==='0-0-0'||!worker){pages[id]=image;invalidate()}else image.close?.()
    }).catch(()=>{pages[id]=null}).finally(()=>pending.delete(id))
  }
  function fallback(){
    worker?.terminate();worker=null;
    for(const id of [0,2,1,5,4,3])sheet(id)
  }
  function change(){
    const next=key(gear);
    if(next===wardrobe)return;
    wardrobe=next;revision++;
    clearTimeout(changeTimer);
    if(worker)worker.postMessage(null);
    for(const list of custom)for(const part of list||[])part?.image.close();
    custom.length=0;complete.clear();
    if(!active)return;
    sheet(soloId);
    if(next==='0-0-0'){fallback();return}
    if(!globalThis.Worker||!globalThis.OffscreenCanvas?.prototype.transferToImageBitmap){fallback();return}
    changeTimer=setTimeout(()=>{
      try{
        if(!worker){
          worker=new Worker(new URL('./measure-worker.js',import.meta.url),{type:'module'});
          worker.onerror=fallback;
          worker.onmessage=({data})=>{
            if(data.revision!==revision){data.image?.close();return}
            if(data.failed){fallback();return}
            const {id,n}=data;
            (custom[id]??=[])[n]=data;
            if(data.ready){
              complete.add(id);
              if(id!==soloId&&pages[id]){pages[id].close?.();pages[id]=null}
              invalidate()
            }
          }
        }
        worker.postMessage({revision,gear:{helm:gear.helm,plate:gear.plate,weapon:gear.weapon}})
      }catch{fallback()}
    },90)
  }
  function prepare(){
    if(active)return;
    active=true;wardrobe='';change()
  }
  function sample(j,elapsed,still){
    const {id,clock,round,clip,index}=passage(j,Math.max(0,elapsed)*fps,still);
    const list=complete.has(id)?custom[id]:null;
    let n=index,cell=list?.[n];
    if(!cell&&!pages[id]&&list){
      // The sparse pass covers all costumes before filling in-betweens.
      for(let gap=1;gap<=6;gap++){
        cell=list[n-gap]||list[n+gap];if(cell){n=cell.n;break}
      }
    }
    const page=pages[id];
    if(!cell&&!page)return null;
    const {density}=atlas;
    const [sx,sy,w,h,x,y]=atlas.pages[id].cells[n];
    const cue=still?null:clip.contacts.findLast(c=>clock>=c[0]&&clock-c[0]<fps*.14);
    const token=cue?round+':'+id+':'+cue[0]:null;
    return {id,n,info:clip.frames[n],cue,token,life:cue?(clock-cue[0])/(fps*.14):0,
      paint(g,cx,cy,unit){
        if(cell){
          const scale=unit/cell.density;
          g.drawImage(cell.image,cx+cell.x*unit,cy+cell.y*unit,cell.image.width*scale,cell.image.height*scale)
        }else{
          const scale=unit/density;
          g.drawImage(page,sx,sy,w,h,cx+x*scale,cy+y*scale,w*scale,h*scale)
        }
      }}
  }
  function single(g,enemy,form,step,x,y,unit){
    const n=entry.solo[form]+(form==='watch'?0:2*step)+Number(enemy);
    const part=custom[soloId]?.[n],sheet=pages[soloId];
    if(part){
      const s=unit/part.density;
      g.drawImage(part.image,x+part.x*unit,y+part.y*unit,part.image.width*s,part.image.height*s)
    }else if(sheet){
      const [l,t,w,h,dx,dy]=entry.cells[n],s=unit/atlas.density;
      g.drawImage(sheet,l,t,w,h,x+dx*s,y+dy*s,w*s,h*s)
    }else return false;
    return true
  }
  return {sample,prepare,change,single}
}
