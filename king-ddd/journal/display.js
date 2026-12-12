'use strict';
const find=(id)=>document.getElementById(id);
const plates=Array.from(document.querySelectorAll('figure .art'));
const dialog=find('viewer'),art=find('study'),original=find('full'),source=find('source');
const buttons=(group,value)=>group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.version===value)));
let page=0,version='oil';
function show(n,v){
 page=(n+plates.length)%plates.length;
 const current=plates[page],data=current.dataset;
 version=data[v]?v:'oil';
 art.src=original.href=data[version];art.alt=data.title;
 source.hidden=!data.credit;source.href=data.credit||'#';source.textContent=data.creditname||'Source';
 find('caption').textContent=data.title;find('folio').textContent=(page+1)+' / '+plates.length;
 find('compare').hidden=!data.ref;
 if(data.ref){
   const group=document.querySelector('[data-target="'+current.closest('.grid').id+'"]');
   find('compare').querySelectorAll('button').forEach(btn=>{
     const label=group.querySelector('[data-version="'+btn.dataset.version+'"]');
     btn.hidden=!label;
     if(label)btn.textContent=label.textContent
   });
 }
 buttons(find('compare'),version);
 if(!dialog.open)dialog.showModal()
}
for(const [n,b] of plates.entries())b.onclick=()=>show(n,b.closest('[data-view]')?.dataset.view||'oil');
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>show(plates.indexOf(find(b.dataset.open)),'oil'));
for(const group of document.querySelectorAll('[data-target]')){
 for(const tab of group.querySelectorAll('button'))tab.onclick=()=>{
   const grid=find(group.dataset.target),v=tab.dataset.version;
   grid.dataset.view=v;
   grid.querySelectorAll('figure .art').forEach(b=>{b.firstElementChild.src=b.dataset[v+'small']||b.dataset[v]});
   buttons(group,v);
 }
}
find('compare').querySelectorAll('button').forEach(b=>b.onclick=()=>show(page,b.dataset.version));
find('close').onclick=()=>dialog.close();
find('prev').onclick=()=>show(page-1,version);find('next').onclick=()=>show(page+1,version);
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
dialog.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(page+(e.key==='ArrowLeft'?-1:1),version)}};
find('jump').onchange=e=>{if(e.target.value)location.hash=e.target.value;e.target.selectedIndex=0};
