// Non-photographic surface treatments. The seeded fields stay fixed as a
// shield moves. They are computed only at asset creation, never per frame.
const {floor,max,min,cos,sin,PI,abs,hypot}=Math;
function hash(x,y,s=0){
 let n=Math.imul(x,0xb5297a4d)+Math.imul(y,0x68e31da4)+s|0;
 n=Math.imul(n^n>>>16,0x7feb352d);n=Math.imul(n^n>>>15,0x846ca68b);
 return ((n^n>>>16)>>>0)/4294967296
}
function noise(x,y,s=1){
 const i=floor(x),j=floor(y);
 let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
 return (1-v)*(hash(i,j,s)*(1-u)+u*hash(i+1,j,s))+v*(hash(i,j+1,s)*(1-u)+u*hash(i+1,j+1,s));
}
function grime(x,y){
 return noise(x*.042,y*.042,7)*.4+noise(x*.14,y*.14)*.32+noise(x*.38,y*.4,13)*.17+hash(x,y)*.11
}
export function age(g,part){
 const {width:w,height:h}=g.canvas;
 const image=g.getImageData(0,0,w,h),p=image.data;
 const banner=part==='banner', body=part==='body';
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    if(p[i+3]<16)continue;
    const a=p[i],b=p[i+1],c=p[i+2],l=(a+2*b+c)/4;
    const grain=hash(x,y,4)-.5;
    const dirt=grime(x,y);
    const scrape=noise((x*.67+y)*.98,y*.08,11);
    const hatch=sin(x*2.2+y*3.1+(x-y)*.09);
    if(banner&&x<83&&y<70&&(dirt<.25||x<38&&noise(x*.06,y*.54,43)<.21)){p[i+3]=0;continue}
    const fire=a>62&&b*.99<c*.95&&a>2.4*b;
    let streak=(scrape-.51)*13;
    if(body&&scrape<.16&&grain>-.4)streak-=27;
    if(body&&scrape>.84&&grain<.19)streak+=27;
    const mid=body?1.18:1.06;
    const scorch=dirt<.34?max(.35,1-(.34-dirt)*3.4):1;
    const mul=(.97+min(.36,(dirt-.5)*1.53))*scorch;
    const hatching=(grain*19+streak+(hatch<-.4?-8:2))*(body?1:.65);
    const lit=mid*mul*max(0,l-14);
    let v=max(5,lit+10+hatching*min(1,l/57));
    if(l>185)v=v*.87+min(l,225)*.13;
    const hue=fire?1.17:body?.93:.85;
    const value=body?1:.96;
    p[i]=v*1.04+(a-l)*hue*mul-1;
    p[i+1]=v*.98+(b-l)*hue*mul*value;
    p[i+2]=v*.932+(c-l)*hue*mul+(v<43?4:0);
 }
 g.putImageData(image,0,0)
}
let patinaReady=false;
export function burnished(){
 if(patinaReady)return;
 patinaReady=true;
 // Tiny blob URLs keep the same generated PNGs out of inherited CSS
 // variables. Re-parsing hundreds of kilobytes on tab changes is expensive.
 const texture=name=>{
   document.documentElement.style.setProperty(name,'none');
   c.toBlob(blob=>{
     if(blob)document.documentElement.style.setProperty(name,'url('+URL.createObjectURL(blob)+')')
   })
 };
 const c=document.createElement('canvas');c.width=320;c.height=256;
 const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height),p=im.data;
 for(let y=0;y<256;y++)for(let x=0;x<320;x++){
   const i=(320*y+x)*4;
   const u=x/320,v=y/256;
   const d=(1-v)*((1-u)*grime(x,y)+u*grime(x-320,y))+v*((1-u)*grime(x,y-256)+u*grime(x-320,y-256))-.5;
   const scratch=noise(x*.86+y*.65,y*.068);
   let streak=(d*72+(hash(x,y,18)-.5)*14+(scratch>.86?11:0));
   const warm=streak>0;
   p[i]=warm?199:0;p[i+1]=warm?145:0;p[i+2]=warm?98:0;p[i+3]=min(54,abs(streak)*(warm?1:2));
 }
 ctx.putImageData(im,0,0);
 texture('--patina');
 // Edge fragments, pinholes and incised strokes for the brass rails.
 c.width=480;c.height=38;
 for(let i=0;i<1640;i++){
   const x=hash(i,17)*480,y=hash(i,48)**3*38;
   ctx.fillStyle=i%4?'#090609a6':'#ffd59375';ctx.fillRect(x,y,hash(i,67)**4*7+1,1)
 }
 texture('--abrasion');
}
export function smokeBank(){
 const c=document.createElement('canvas');c.width=540;c.height=134;
 const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height),p=im.data;
 for(let j=0;j<c.height;j++)for(let i=0;i<c.width;i++){
   const k=(j*c.width+i)*4;
   const x=i+sin(j*.19)*6,s=(noise(x*.031,j*.074)*.48+noise(x*.009,j*.011,5)*.27+noise(x*.102,j*.197,12)*.19+.06*hash(i,j));
   const v=sin(PI*i/c.width)*sin(PI*j/c.height);
   p[k]=156+s*92;p[k+1]=24+s*117;p[k+2]=11+s*64;
   p[k+3]=max(0,551*(s-.39)*v)
 }
 ctx.putImageData(im,0,0);return c
}

