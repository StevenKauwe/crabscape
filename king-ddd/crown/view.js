// The world is measured in the same units at every aspect ratio. The two
// anchors are the unoccluded skyline and the ground under the front rank.
// Opening a wider window reveals the flanks. Never scale one axis by itself.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const center=432;
export function framing(w,h,battle,upper,lower){
 const head=battle?113:42,feet=battle?441:428;
 // In a shallow window, let the UI overlap the smoke first.
 const clear=Math.max(lower-upper,h*.44);
 const zoom=Math.max(.08,Math.min(clear/(feet-head),h/(battle?425:424)));
 const top=battle?head-upper/zoom:head;
 const width=w/zoom;
 return {zoom,width,height:h/zoom,top,left:center-width/2};
}
export function stage(canvas){
 const ctx=canvas.getContext('2d');
 const panel=canvas.parentElement;
 const fallback={zoom:1,width:864,height:540,left:0,top:0};
 let camera=fallback,signature='',stale=true,mode,density,bar,title;
 const invalidate=()=>{stale=true};
 const observer=panel&&typeof ResizeObserver!=='undefined'?new ResizeObserver(invalidate):null;
 if(observer){
   observer.observe(panel);
   addEventListener('resize',invalidate);
   // The rule editor can replace the bar while staying on the same tab.
   const combat=document.getElementById('combat');
   if(combat)new MutationObserver(invalidate).observe(combat,{childList:true})
 }
 function compose(battle){
   if(observer&&!stale&&mode===battle&&density===devicePixelRatio)return camera;
   // Detached canvases (including the formation test) use the native framing.
   if(!panel||!panel.clientHeight){
     if(!signature){canvas.width=1728;canvas.height=1080;ctx.setTransform(2,0,0,2,0,0);signature='detached'}
     return fallback
   }
   const bounds=getComputedStyle(panel),w=parseFloat(bounds.width),h=parseFloat(bounds.height);
   const lower=document.querySelector(battle?'.battleBar':'#commander');
   const names=battle&&document.querySelector('#combat .battleNames,#combat .scoreboard');
   if(observer){
     if(bar!==lower||title!==names){
       if(bar)observer.unobserve(bar);
       if(title)observer.unobserve(title);
       if(lower)observer.observe(lower);
       if(names)observer.observe(names);
       bar=lower;title=names
     }
     stale=false;mode=battle;density=devicePixelRatio
   }
   const from=names?names.offsetTop+names.offsetHeight+3:0;
   const to=(lower?.offsetTop||h*.9)-3;
   const dpr=Math.min(Math.max(1.25,devicePixelRatio||1),2,Math.sqrt(4200000/(w*h)));
   const key=[w,h,battle,from,to,dpr].join('/');
   if(key!==signature){
     signature=key;
     camera=framing(w,h,battle,from,to);
     const pw=Math.round(w*dpr),ph=Math.round(h*dpr);
     if(canvas.width!==pw)canvas.width=pw;
     if(canvas.height!==ph)canvas.height=ph;
     // Account for the last fractional CSS pixel when rounding the backing store.
     const x=pw/w*camera.zoom,y=ph/h*camera.zoom;
     ctx.setTransform(x,0,0,y,-x*camera.left,-y*camera.top);
     ctx.imageSmoothingEnabled=true
   }
   return camera
 }
 function project(box,x,y){
   return {left:box.left+(x-camera.left)*box.width/camera.width,top:box.top+(y-camera.top)*box.height/camera.height}
 }
 function unproject(box,x,y){
   return {x:camera.left+(x-box.left)*camera.width/box.width,y:camera.top+(y-box.top)*camera.height/box.height}
 }
 return {compose,project,unproject}
}
