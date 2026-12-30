// The mesh is used as a value and direction study only. Start with clear
// paper, mix a pool of light or shadow from each passage, then pull a few
// dry strokes along its strongest contours. No pixels of the model survive.
import {skeleton} from './pose.js?v=measure';
import {impasto} from './pigments.js';
const {abs,sin,cos,sqrt,min,max,ceil,floor,atan2}=Math;
const cut=t=>max(0,min(1,t));
export const paper={w:224,h:176};
const hash=i=>{i=Math.imul(i^i>>>16,0x7feb352d);i=Math.imul(i^i>>>15,0x846ca68b);return (i^i>>>16)>>>0};
export function study(rgba,W,height,rough=false,style=0,pose={}){
 const {w,h}=paper,ratio=W/w;
 const out=new Uint8ClampedArray(w*h*4),ink=impasto[style%3];
 const light=new Float32Array(w*h),color=new Float32Array(w*h*4);
 let count=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=4*(floor(y*ratio)*W+floor(x*ratio)),u=x+y*w;
   const a=rgba[k+3];if(!a)continue;
   const r=rgba[k],g=rgba[k+1],b=rgba[k+2];
   light[u]=(15+.31*r+.57*g+.12*b)*(a/255);
   color[u*4]=r;color[u*4+1]=g;color[u*4+2]=b;color[u*4+3]=a/255
 }
 function pull(x,y,angle,length,width,r,g,b,alpha,seed){
    count++;
    const ax=cos(angle),ay=sin(angle);
    const X=ceil(abs(length*ax)+abs(width*ay)*1.5),Y=ceil(abs(length*ay)+abs(width*ax)*1.5);
    const off=seed&63,line=(seed>>9)&63,bend=(seed>>16&31)*.023-.357;
    for(let j=max(0,floor(y)-Y),hi=min(h,ceil(y)+Y);j<hi;j++){
      for(let i=max(0,floor(x)-X),end=min(w,ceil(x)+X);i<end;i++){
        const a=i-x,d=j-y,u=(a*ax+d*ay)/length;if(abs(u)>1)continue;
        const v=(d*ax-a*ay)/width+u*u*bend;
        const fiber=ink[(((line+floor(v*10))&63)<<6)+((off+floor(u*6))&63)];
        const core=.97-.73*v*v-u*u+.012*fiber;
        if(core<0)continue;
        const press=cut(3.7*core)*alpha*min(1,.92+.006*fiber);
        const p=4*(i+j*w),keep=out[p+3]/255*(1-press),A=press+keep;
        if(A<=.005)continue;
        const lift=fiber*.35;
        out[p]=((r+lift)*press+out[p]*keep)/A;
        out[p+1]=((g+lift)*press+out[p+1]*keep)/A;
        out[p+2]=((b+lift)*press+out[p+2]*keep)/A;out[p+3]=A*255
      }
    }
 }
 // Find the brush direction from a local structure tensor. A stroke on
 // a bent elbow is consequently very different from the one on a cloak.
 const spacing=rough?[17,10,6]:[13,7,3.6];
 for(let pass=0;pass<3;pass++){
    const step=spacing[pass],pad=ceil(step*.56),last=pass===2;
    for(let y=4;y<h-2;y+=step)for(let x=3;x<w-2;x+=step){
       const z=hash(floor(x*78+y*239+pass*76247)*177+style*1697);
       const cx=floor(x+step*(z&127)/128),cy=floor(y+step*(z>>8&127)/128);
       let r=0,g=0,b=0,weight=0,dx=0,dy=0,xx=0,xy=0,yy=0,lit=0,peak=0,bright=0;
       for(let j=max(1,cy-pad);j<min(h-1,cy+pad);j+=2)for(let i=max(1,cx-pad);i<min(w-1,cx+pad);i+=2){
          const s=i+j*w,k=s*4,a=color[k+3],v=light[s];
          if(a<.12)continue;
          const gx=light[s+1]-light[s-1],gy=light[s+w]-light[s-w];
          xx+=gx*gx;xy+=gx*gy;yy+=gy*gy;
          if(v>peak){bright=s;peak=v}
          dx+=i*a;dy+=j*a;weight+=a;lit+=v;
          r+=color[k]*a;g+=color[k+1]*a;b+=color[k+2]*a
       }
       if(weight<.28)continue;
       const avg=lit/weight,coverage=cut(weight/(pad*pad));
       const fraction=(z>>>24)/256;
       if(last&&(peak<97||peak-avg<13||fraction<.26))continue;
       if(!pass&&coverage<.12)continue;
       let X=dx/weight,Y=dy/weight;
       const angle=xx+yy<600?-1.15+.53*fraction:atan2(-2*xy,yy-xx)*.5;
       const lightLoad=last?.74:pass?.13:.026;
       r=r/weight*(1-lightLoad)+color[bright*4]*lightLoad;
       g=g/weight*(1-lightLoad)+color[bright*4+1]*lightLoad;
       b=b/weight*(1-lightLoad)+color[bright*4+2]*lightLoad;
       if(last){
          X=X*.26+.74*(bright%w);Y=Y*.26+.74*floor(bright/w)
       }
       const k=last?1.055:pass?.85:.68;
       const flat=last?.293:pass?.464:.681;
       const width=max(.79,step*flat*(.57+.36*sqrt(coverage))*(.85+.26*fraction));
       const length=step*(last?.41+.736*fraction:pass?.64+.566*fraction:.69+.466*fraction);
       pull(X,Y,angle+(fraction-.5)*.35,length,width,r*k,g*k,b*k,(last?.81:pass?.94:.95)*min(1,.47+coverage*1.9),z)
    }
 }
 // The last, almost dry load follows the actual pose. Pick out the
 // negative shapes between helm and shoulder, then the breaks in the rim.
 const rig=pose.figure||skeleton(pose),blue=pose.enemy;
 const warm=blue?[184,202,210]:[241,190,117],chalk=blue?[239,242,229]:[255,232,174];
 const shade=blue?[16,19,29]:[30,18,23],red=blue?[50,71,82]:[148,43,26];
 const at=p=>[88+p[0]*1.12,163-p[1]*1.12];
 const {head,arms,guard}=rig;
 const headPoint=(x,y)=>at(head.at(x,y,1.8));
 const mark=(A,B,r,tone,strength,n)=>{
   const [x,y]=A,dx=B[0]-x,dy=B[1]-y;
   pull(x+dx*.49,y+dy*.49,atan2(dy,dx),sqrt(dx*dx+dy*dy)*.613,r,...tone,strength,n*473+style*42)
 };
 const H=headPoint;
 const load=rough?.69:.91;
 mark(H(-4,-7),H(3,3),6.95,shade,.69,40);
 mark(H(-6,4),H(2,9),3.1,warm,load*.71,12);
 mark(H(.4,9),H(8,4.8),1.51,chalk,load,13);
 mark(H(-4,.5),H(10,-1),1.92,shade,load,24);
 mark(H(2,2),H(10,.52),.92,warm,load,71);
 mark(H(8,-1.5),H(5,-6.7),1.41,warm,.52*load,31);
 const cap=at(arms[0].start),p=(x,y)=>[cap[0]+x,cap[1]+y];
 mark(p(-7,3),p(-2,-4),2.01,warm,.8*load,37);
 mark(p(-3,-5),p(4,-4),1.37,chalk,.93*load,47);
 mark(p(-5,4),p(4,2),2.34,shade,.67*load,42);
 if(guard){
   const S=(x,y)=>at(guard.at(x,y,2));
   mark(S(-6,10),S(1,-11),7.74,red,.6*load,83);
   mark(S(-11,12),S(-6,-3),1.42,warm,load,75);
   mark(S(-9,12),S(3,16),1.87,chalk,load,82);
   if(!rough){
     mark(S(0,2),S(-4,7),2.23,warm,load,81);
     mark(S(-3,3),S(5,2),1.43,chalk,.69,77);
   }
 }
 const {mid,palm:end}=arms[1];
 mark(at(mid),at(end),2.15,shade,.66*load,61);
 const wrist=at(end),[ux,uy]=arms[1].frame.j;
 const accent=k=>[wrist[0]+ux*k,wrist[1]-uy*k];
 const tip=pose.figure?0:blue?style:pose.gear?.weapon;
 mark(accent(3),accent(tip===1?35:54),1.6,shade,load,88);
 mark(accent(21),accent(tip===1?38:54),1.1,chalk,.89*load,87);
 return {data:out,count}
}

// For a kit change the same two paint loads are made on the worker from
// the new mesh. Pack the distant study into the right margin of its sheet.
export function impressions(model,style,pose){
 const {w,h}=paper;
 const c=typeof document==='undefined'?new OffscreenCanvas(w*1.5,h):document.createElement('canvas');
 c.width=w*1.5;c.height=h;
 const ctx=c.getContext('2d'),r=model.getContext('2d').getImageData(0,0,model.width,model.height).data;
 for(const rough of [true,false]){
    const {data}=study(r,model.width,model.height,rough,style,pose);
    ctx.putImageData(new ImageData(data,w,h),0,0);
    if(rough)ctx.drawImage(c,0,0,w,h,w,0,w/2,h/2);
 }
 ctx.putImageData(new ImageData(groundPaint(r,model.width,model.height,pose.enemy),w/2,h/2),w,h/2);
 return c
}

// Two quiet, solid paint loads fit below the rough study on each page.
// Keep only the region around the moving figure. Light in the distance
// comes from the colour of the oil, never a person showing through it.
export const core={left:36,width:112};
export function groundPaint(rgba,W,H,enemy=false){
 const w=core.width,h=paper.h/2,out=new Uint8ClampedArray(w*h*4);
 const scale=W/paper.w;
 const mid=enemy?[27,25,34]:[37,23,25],far=enemy?[72,54,49]:[79,49,39];
 for(let y=0;y<h;y++)for(let x=0;x<w/2;x++){
   const sx=floor((core.left+2*x)*scale),sy=floor(2*y*scale);
   const ink=impasto[enemy?1:0][(x&63)+((y&63)<<6)];
   let A=0,L=0;
   for(let dy=0;dy<3;dy++)for(let dx=0;dx<3;dx++){
     const k=4*(min(H-1,sy+dy)*W+sx+dx);
     const a=rgba[k+3]/255;
     A+=a;L+=a*(rgba[k]*.31+rgba[k+1]*.57+rgba[k+2]*.12)
   }
   if(A<.03)continue;
   const load=cut((A-.34)/5.1)*cut(min(x,w/2-x)/3);
   const value=(L/A-55)*.073+ink*.16;
   for(let i=0;i<2;i++){
     const base=i?far:mid,j=(x+i*w/2+y*w)*4;
     const fade=cut(((i?67:74)-y+ink*.077)/20);
     out[j]=base[0]+value;out[j+1]=base[1]+value;out[j+2]=base[2]+value;
     out[j+3]=255*load*fade
   }
 }
 return out
}
