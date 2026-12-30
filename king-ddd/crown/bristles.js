// Wet-on-dry finishing for a posed mesh. Work on the transparent silhouette.
// Drag opaque flecks along value contours. Lose edges in the shadows, and
// pick out lit lips with a final broken stroke. All paint stays in the pose cache.
import {impasto} from './pigments.js';
const {abs,min,max,floor,ceil,sqrt}=Math;
const tangentX=[1,.924,.707,.383,0,-.383,-.707,-.924];
const tangentY=[0,.383,.707,.924,1,.924,.707,.383];
const pigment=impasto[2];
const seed=i=>{i=Math.imul(i^i>>>16,0x7feb352d);i=Math.imul(i^i>>>15,0x846ca68b);return (i^i>>>16)>>>0};
const luma=(p,k)=>((p[k*4]+p[k*4+2]+p[k*4+1]*2)>>2);
function direction(a,b){
 // Normal to the local edge, quantized to a family of flat brushes.
 if(abs(a)>abs(b)*5)return 4;
 if(abs(b)>abs(a)*5)return 0;
 const i=abs(b)>abs(a)*1.52?1:abs(a)>abs(b)*1.52?3:2;
 return a*b>0?8-i:i
}
export function finish(px,depth,w,h,z,cold,ox,oy){
 const base=px.slice(),edge=max(1,Math.round(z*1.37)),n=w*edge;
 const unit=1/z,margin=ceil(z*5);
 // Light reflected from the sky above, warm earth beneath. The occlusion
 // window follows a change in depth, giving overlaps weight under the plates.
 for(let y=edge;y<h-edge;y++)for(let x=edge;x<w-edge;x++){
   const i=x+y*w,k=4*i,d=depth[i];if(d< -900)continue;
   const v=(oy-y)*unit,up=depth[i-n],left=depth[i-edge],right=depth[i+edge],down=depth[i+n];
   const ambient=max(0,min(1,(v-2)/112));
   const shade=1-.113*((up>d+2.6)+(left>d+3.6)+(right>d+3.6)+(down>d+4.6));
   const glint=up< -900||right< -900;
   const dark=max(0,min(.95,.90-(base[k]+base[k+1]*2+base[k+2])/560));
   const wash=.59+.427*ambient+.093*max(-1,min(1,(x-ox)*unit/34));
   // Carry reflected light along the silhouette. Break the edge rather than
   // drawing a solid outline around every plane of the armor.
   const tooth=pigment[((x+y*2)&63)+(((y-x)&63)<<6)];
   const rim=glint?(.71+.01*tooth)*(.36+ambient*.94):0;
   const mul=shade*wash*(.93+.12*(1-dark));
   const r=base[k]*mul,g=base[k+1]*mul,b=base[k+2]*mul;
   const amber=(cold?.27:.59)*(1-ambient)*.24;
   const fire=glint?max(0,45*rim):0;
   base[k]=r*(1.09+amber)+dark*(cold?4:6)+fire+5;
   base[k+1]=g*(1.01+amber*.36)+dark*4+fire*.65+2;
   base[k+2]=b*(cold?1.04:.96)+dark*(cold?11:8)+fire*.29+4;
   px[k]=base[k];px[k+1]=base[k+1];px[k+2]=base[k+2]
 }
 // Two paint loads. The first pulls loose passages over the geometric
 // boundaries, the second brings back ridges of pigment and lit rivets.
 for(let pass=0;pass<2;pass++){
   const pitch=max(1,floor(z*(pass?.82:1.47))),D=pass?1:edge;
   for(let y=margin;y<h-margin;y+=pitch)for(let x=margin;x<w-margin;x+=pitch){
     const hash=seed((x+371*y)*17+pass*433021);
     const X=x+floor((hash&255)*pitch/256),Y=y+floor((hash>>8&255)*pitch/256);
     const i=X+Y*w,k=i*4;
     if(depth[i]<-900)continue;
     const tone=luma(base,i);
     const a=luma(base,i+D)-luma(base,i-D),b=luma(base,i+D*w)-luma(base,i-D*w);
     const edgeStrength=abs(a)+abs(b);
     if(pass&&tone<90&&edgeStrength<53&&(hash&31)<17)continue;
     const dir=edgeStrength>23?direction(a,b):((hash>>>18&1)+6);
     const vx=tangentX[dir],vy=tangentY[dir];
     const short=(hash>>>27)/32;
     const level=(oy-Y)*unit;
     const small=level>84;
     const middle=level>52&&!small;
     const length=(small?.58:middle?.735:.97)*(pass?.63+short*.94:1.28+short*1.75)*z;
     const width=max(.54,(small?.59:middle?.74:.88)*(pass?.31+short*.17:.59+short*.44)*z);
     const knife=pass&&tone>102&&edgeStrength>41&&(hash&7)<4;
     const load=(small?.75:middle?.84:1)*(knife?.84:pass?.41:.51);
     const bristle=(hash>>>13&15)-7;
     const lift=knife?max(6,23-.17*bristle):bristle*(pass?1.05:.53);
     const R=base[k]+lift*(cold?.93:1.45),G=base[k+1]+lift,B=base[k+2]+lift*(cold?1.22:.54);
     const rx=ceil(abs(vx)*length+abs(vy)*width),ry=ceil(abs(vy)*length+abs(vx)*width);
     for(let yy=-ry;yy<=ry;yy++)for(let xx=-rx;xx<=rx;xx++){
        const u=(xx*vx+yy*vy)/length,v=(yy*vx-xx*vy)/width;
        const dist=u*u+v*v;if(dist>=1)continue;
        const j=i+xx+yy*w,diff=abs(depth[j]-depth[i]);
        if(diff>6&&dist>.25)continue;
        if(depth[j]<-900&&tone<87)continue;
        const q=4*j;
        const fibre=pigment[((X+xx+yy)&63)+(((Y+yy-xx)&63)<<6)];
        const alpha=load*(1-.68*dist)*min(1,.87+.012*fibre)*(diff>6?.36:1);
        px[q]+=alpha*(R-px[q]);px[q+1]+=alpha*(G-px[q+1]);px[q+2]+=alpha*(B-px[q+2]);
        if(!px[q+3])px[q+3]=max(0,alpha*189)
     }
   }
 }
}
