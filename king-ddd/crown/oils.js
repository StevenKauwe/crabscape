// Oil paintings are stage plates. The animated figures stay independent,
// preserving every candidate ID and every frame of the existing rigs.
export const oilURL=name=>new URL('./oils/'+name+'.webp'+(name==='rites/arrival'?'?v=7e7728d1':''),import.meta.url).href;
const plates={};
for(const key of ['regent','storm','light/calm','light/strained','light/breaking','ground','mercy','gear/helm-1','gear/helm-2']){
 const im=new Image();im.decoding='async';im.src=oilURL(key);plates[key]=im
}
const loaded=im=>im.complete&&im.naturalWidth>0;
const W=864,H=540;
const dims={'gear/helm-1':[261,13,338],'gear/helm-2':[262,20,340],regent:[266,1,332],mercy:[286,29,292],storm:[0,0,1900.8],ground:[0,0,1900.8]};
const cache=new Map();
function surface(w,h){
 const c=document.createElement('canvas');c.width=Math.ceil(w*2);c.height=Math.ceil(h*2);
 const g=c.getContext('2d',{alpha:true});g.scale(2,2);g.imageSmoothingQuality='high';return g
}
function shade(g,x,y,X,Y,stops){
 const grad=g.createLinearGradient(x,y,X,Y);
 for(const [k,p] of stops)grad.addColorStop(k,'rgba(9,7,12,'+p+')');
 g.fillStyle=grad;g.fillRect(0,0,g.canvas.width/2,g.canvas.height/2)
}
function scene(name){
 if(cache.has(name))return cache.get(name);
 const img=plates[name];if(!loaded(img))return null;
 const [x,y,width]=dims[name]||dims.storm,height=width*img.naturalHeight/img.naturalWidth;
 const panorama=name==='storm'||name==='ground'||name.startsWith('light/');
 const g=surface(panorama?width:W,panorama?height:H);
 g.drawImage(img,x,y,width,height);
 g.globalCompositeOperation='destination-in';
 if(!panorama)shade(g,x,0,x+width,0,[[0,0],[.13,1],[.87,1],[1,0]]);
 if(panorama){
   shade(g,0,0,width,0,[[0,0],[.088,1],[.912,1],[1,0]]);
   if(name==='ground')shade(g,0,0,0,height,[[0,0],[.12,1],[.81,1],[1,0]]);
   else shade(g,0,0,0,height,[[0,0],[.15,1],[.9,1],[1,0]]);
 }
 else shade(g,0,0,0,H,[[0,1],[.49,1],[name==='mercy'?.66:.588,0],[1,0]]);
 g.globalCompositeOperation='destination-over';
 if(!panorama){
   const span=W*1.1;
   const soft=document.createElement('canvas');soft.width=28;soft.height=35;
   soft.getContext('2d').drawImage(img,0,0,28,35);
   g.globalAlpha=.18;
   g.drawImage(soft,-.05*W,-200,span,span*img.naturalHeight/img.naturalWidth);g.globalAlpha=1;
   g.fillStyle='#130f13';g.fillRect(0,0,W,H);
   g.globalCompositeOperation='source-over';shade(g,0,0,W,0,[[0,1],[.15,0],[.85,0],[1,1]])
 }
 cache.set(name,g.canvas);return g.canvas
}
// Decode the plates and apply their edge masks once, while the threshold is
// up. A late or missing plate still follows the ordinary scene() fallback.
for(const [name,im] of Object.entries(plates)){
  im.decode?.().then(()=>scene(name)).catch(()=>{})
}
// Prime the first large report header before its modal is requested.
for(const key of ['victory','rites/arrival','rites/valley-clouds','rites/silence','rites/verdict','rites/summons','rites/fire','rites/diadem','rites/tally','rites/tableau','rites/channel','rites/sceptre']){
  const art=new Image();art.decoding='async';art.fetchPriority='low';
  art.src=oilURL(key);art.decode?.().catch(()=>{})
}
export function studio(canvas){
 // Every field frame covers its entire backing store with opaque paint.
 const g=canvas.getContext('2d',{alpha:false});
 let until=0,returning=0;
 // While pressure moves, blend directly on the field. Once the same
 // exposure is requested again, hold one flattened copy. Never keep a
 // texture per pressure value or repaint the background on slider input.
 let laid=null,top=null,weight=-1,still=null,ready=false;
 const drawValley=plate=>{
   const w=dims.storm[2];
   g.drawImage(plate,(W-w)/2,0,w,w*plate.height/plate.width)
 };
 return {
   g,
   horizon(from,to,alpha){
     const first=scene(from)||scene('storm'),second=scene(to);
     if(!first&&!second)return;
     if(!second||alpha<.002)return drawValley(first||second);
     if(!first||alpha>.998)return drawValley(second);
     const opacity=Math.round(255*alpha)/255;
     if(first===laid&&second===top&&opacity===weight){
       if(!ready){
         if(!still){
           const c=document.createElement('canvas');
           c.width=first.width;c.height=first.height;
           still=c.getContext('2d')
         }
         still.globalCompositeOperation='copy';still.globalAlpha=1;still.drawImage(first,0,0);
         still.globalCompositeOperation='source-over';still.globalAlpha=opacity;still.drawImage(second,0,0);
         ready=true
       }
       return drawValley(still.canvas)
     }
     laid=first;top=second;weight=opacity;ready=false;
     drawValley(first);g.globalAlpha=opacity;drawValley(second);g.globalAlpha=1
   },
   earth(){
     const plate=scene('ground');
     if(!plate)return false;
     const w=dims.ground[2];g.drawImage(plate,(W-w)/2,251,w,260);return true
   },
   reprieve(now){until=now+2.5},
   backdrop(battle,war,gear,seconds,dt,reduced){
     const leader=gear.helm?'gear/helm-'+gear.helm:'regent';
     const a=battle?scene('storm'):(scene(leader)||scene('regent'));
     if(!a)return false;
     const target=(!battle&&war.guard.length>0&&(!war.guard.some(k=>!k.reason)||(!reduced&&seconds<until)))?1:0;
     returning=reduced?target:returning+(target-returning)*Math.min(1,dt*5.7);
     // The weather pass paints the valley and the disk with one pressure clock.
     if(!battle){
       g.drawImage(a,0,0,W,H);
       if(gear.plate){
         g.save();g.globalCompositeOperation='soft-light';
         const wash=g.createLinearGradient(0,23,0,330);
         const c=['#725040','#396598','#b1452b'];
         wash.addColorStop(0,'#807f80');wash.addColorStop(.95,c[gear.plate]||c[0]);
         g.fillStyle=wash;g.globalAlpha=.62;g.fillRect(225,0,414,335);g.restore()
       }
       if(returning>.006){
          const b=scene('mercy');
          if(b){g.save();g.globalAlpha=returning;g.drawImage(b,0,0,W,H);g.restore()}
       }
     }
     return true
   },get returning(){return returning}
 }
}

