// Keep the verdict in step with the scoreboard, including its tie breaker.
// A rule can change the champion without changing the wave number.
export function courtFor(war){
  if(war.error||!war.activeGoals||!war.generation)return null;
  if(!war.complete)return war.generation===war.waves-1?'bell':null;
  const side=war.ranked[0]?.side;
  return side==='gold'?'rose':side==='steel'?'scales':'bell'
}

export function judgmentCourt(canvas,wake){
  // Load on approach. Reuse the decoded WebPs directly instead of painting
  // a second full-size copy of each scene onto a backing canvas.
  const images=new Map();
  function request(key){
    if(!images.has(key)){
      const img=new Image();
      const item={img,ready:false,failed:false};
      images.set(key,item);
      img.decoding='async';img.fetchPriority='low';
      img.src=new URL('./oils/court/'+key+'.webp',import.meta.url).href;
      img.decode().then(()=>{item.ready=true;wake()},()=>{item.failed=true;wake()})
    }
    return images.get(key)
  }
  let from=null,to=null,progress=1;
  function step(war,battle,dt,reduced){
    const key=battle?courtFor(war):null;
    if(!key&&battle&&war.activeGoals&&war.generation>0&&war.generation===war.waves-2)request('bell');
    const image=key&&request(key);
    if(key==='bell'&&!war.complete)request(war.ranked[0]?.side==='gold'?'rose':'scales');
    // The armory has its own lighting and its own room dissolve.
    if(!battle){
      if(to||from){from=to=null;progress=1;delete canvas.dataset.court}
      return
    }
    const desired=image&&!image.ready&&!image.failed?to:image?.ready?key:null;
    if(to!==desired){
      // Reverse cleanly if the player drags a bound back mid-transition.
      if(desired===from){
        from=to;progress=1-progress
      }else{
        from=progress>=.5?to:from;progress=0
      }
      to=desired;
      if(to)canvas.dataset.court=to;
      else delete canvas.dataset.court;
      if(war.paused)progress=1;
      wake()
    }
    progress=reduced?1:Math.min(1,progress+dt/.64);
    if(progress===1)from=null
  }
  function draw(g,key,alpha){
    if(!key||alpha<=0)return;
    // Same 2× world and x=432 anchor as the valley. The camera crops both
    // sides equally on portrait screens without stretching the brushwork.
    const art=images.get(key).img;
    g.globalAlpha=alpha;
    g.drawImage(art,432-art.naturalWidth/4,0,art.naturalWidth/2,art.naturalHeight/2)
  }
  return {
    step,
    get covered(){return !!to&&(progress===1||!!from)},
    paint(g){
      if(!from&&!to)return 0;
      const t=progress*progress*(3-2*progress);
      g.save();g.imageSmoothingEnabled=true;
      draw(g,from,to?1:1-t);
      draw(g,to,t);
      g.restore();
      return from&&to?1:to?t:1-t
    }
  }
}
