// The depth pass only sees motion, slot numbers and cosmetic studies.
// No workbook, predictions or game state are duplicated here.
import {procession} from './procession.js?v=measure';
import {standards} from './standards.js';
import {paper} from './gesture.js?v=measure';
import {washes,studyCell,cropStudy} from './host.js?v=measure';
const pages={},custom=[new Map(),new Map()];
const image=async name=>{
  const res=await fetch(new URL('./oils/'+name+'.webp'+(name.startsWith('impressions/')?'?v=measure':''),import.meta.url));
  if(!res.ok)throw Error('No texture for '+name);
  return createImageBitmap(await res.blob())
};
const host={
  impression(blue,state,n,style,rough){
    const step=n-n%2;
    const study=custom[+blue].get(state+'-'+step+'-'+style);
    if(study)return cropStudy(study,0,0,rough);
    const page=pages[state];
    if(!page)return null;
    const cell=studyCell(blue,state,step,style);
    return cropStudy(page,cell%10*paper.w*1.5,Math.floor(cell/10)*paper.h,rough,state==='rank'?page.width/(15*paper.w):1)
  }
};
const ranks=procession(host);
const canvas=new OffscreenCanvas(1,1),g=canvas.getContext('2d');
let cloth;
async function init(){
  const [red,blue]=await Promise.all([image('solstice'),image('winter'),
    ...Object.entries(washes).map(async ([name,resource])=>pages[name]=await image(resource))]);
  cloth=standards([red,blue]);red.close();blue.close();
  self.postMessage({ready:true})
}
function paint(job){
  const {battle,view,wind,scale,slots,count,motion,age}=job;
  const anchors=new Float32Array(3*256);
  const width=Math.ceil(view.width*scale),left=view.left;
  // Use one transferable bitmap for all strips. Each has an independent
  // clip, preserving the original layering around arrows and haze.
  const clips=battle?[[128,362],[192,359],[198,420]]:[[201,443]];
  const layers=[];
  let height=0;
  for(const [top,bottom] of clips){
    const h=Math.ceil((bottom-top)*scale);
    layers.push({top,y:height,h});
    height+=h+2
  }
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
  function strip(index,draw){
    const {top,y,h}=layers[index];
    g.save();g.beginPath();g.rect(0,y,width,h);g.clip();
    g.setTransform(scale,0,0,scale,-left*scale,y-top*scale);
    draw();g.restore()
  }
  if(battle)strip(0,()=>{ranks.bank(g,0);cloth(g,wind,view)});
  let pos=0;
  function soldiers(limit){
    while(pos<count){
      const i=pos*6,id=slots[i],blue=id>=127,slot=blue?id-127:id;
      if(slot>=limit)break;
      const x=slots[i+1],y=slots[i+2],size=slots[i+3],phase=slots[i+4],depth=Math.abs(slots[i+5]);
      const point=ranks.add(slot,x,y,size,blue,battle,slots[i+5]<0?'rise':depth>0?'fall':'watch',phase,depth,motion,age);
      anchors[id*3]=point.X;anchors[id*3+1]=point.y;anchors[id*3+2]=point.Y??0;
      pos++
    }
    ranks.paint(g)
  }
  if(battle){
    strip(1,()=>{soldiers(46);ranks.bank(g,1)});
    strip(2,()=>soldiers(115))
  }else strip(0,()=>soldiers(110));
  const bitmap=canvas.transferToImageBitmap();
  self.postMessage({bitmap,anchors,slots,layers,scale,left,battle},[bitmap,anchors.buffer,slots.buffer])
}
self.onmessage=({data})=>{
  if(data.clear){
    for(const study of custom[0].values())study.close();
    custom[0].clear()
  }else if(data.study){
    const book=custom[data.side];
    book.get(data.id)?.close();book.set(data.id,data.study)
  }else paint(data)
};
init().catch(()=>self.postMessage({failed:true}));
