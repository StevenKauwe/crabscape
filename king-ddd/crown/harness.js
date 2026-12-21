import {capFrame} from './articulation.js';
// The same joint frames drive the game, Blender and the fitting turntable.
import {skeleton,basis,add,sub,mul,mix,vec,norm,cross,projectNormal} from './pose.js?v=measure';
import {ford} from './ford-mesh.js';
const {sin,cos,min,max,PI,hypot}=Math;
export function unpack([joint,name,kit,n,data]){
 const raw=atob(data),words=new Int16Array(raw.length/2);
 for(let i=0;i<words.length;i++)words[i]=raw.charCodeAt(2*i)|raw.charCodeAt(2*i+1)<<8;
 const faces=words.subarray(3*n),points=new Float32Array(n*3),normals=new Float32Array(3*n);
 for(let i=0;i<points.length;i++)points[i]=words[i]/128;
 // Smooth normals only within a patch. Face normals retain the broken
 // planes at turned edges and the raised centerline of the plate.
 for(let i=0;i<faces.length;i+=4){
   const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3;
   const ux=points[b]-points[a],uy=points[b+1]-points[a+1],uz=points[b+2]-points[a+2];
   const vx=points[c]-points[a],vy=points[c+1]-points[a+1],vz=points[c+2]-points[a+2];
   const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
   for(const k of [a,b,c]){normals[k]+=x;normals[k+1]+=y;normals[k+2]+=z}
 }
 for(let k=0;k<n*3;k+=3){
   const d=hypot(normals[k],normals[k+1],normals[k+2])||1;
   normals[k]/=d;normals[k+1]/=d;normals[k+2]/=d;
 }
 return {joint,name,kit,n,points,normals,faces}
}
const library=ford.map(unpack);
// A performance can carry its own prop while sharing the wardrobe meshes.
export const costume=prop=>library.filter(p=>p.joint!=='shield'&&(!prop||p.joint!=='grip')).concat(prop||[]);
const frame=(o,j,hint)=>{
 const k=projectNormal(j,hint);
 return {o,i:cross(j,k),j,k}
}
export function sockets(r){
 const {head,hips,chest,guard,arms,legs,prop}=r;
 const glove=arms[1].frame;
 // Register the long steel meshes in the palm's painted coordinate
 // system once. This basis is constant in glove space through the whole
 // clip, including holds, all angles and the transitions between clips.
 const silver=r.kit.hand!==1;
 const i=silver?add(mul(glove.k,.4539905),mul(glove.i,.8910065)):glove.k;
 const grip={o:glove.o,i,j:glove.j,k:cross(i,glove.j)};
 const out={head,hip:hips,chest,shield:guard,grip,palmN:glove,palmF:arms[0].frame};
 for(const id of [0,1]){
   const d=id?'F':'N',l=legs[id],a=arms[1-id];
   const thigh=norm(sub(l.start,l.mid)),shin=norm(sub(l.mid,l.end));
   out['thigh'+d]=frame(l.start,thigh,l.thighFront);
   out['shin'+d]=frame(l.mid,shin,l.shinFront);
   out['knee'+d]=frame(l.mid,norm(add(thigh,shin)),add(l.thighFront,l.shinFront));
   out['foot'+d]={...l.foot,o:l.end};
   const upper=norm(sub(a.start,a.mid)),lower=norm(sub(a.mid,a.end));
   out['upper'+d]=frame(a.start,upper,a.anterior);
   out['cap'+d]=capFrame(a.joint.base,a);
   const shaft=norm(sub(a.start,a.joint.anchor));
   out['collar'+d]=frame(a.joint.anchor,shaft,chest.k);
   out['scapula'+d]=a.joint.base;
   out['lower'+d]=frame(a.mid,lower,a.frame.j);
   out['wrist'+d]={...a.frame,o:a.end};
   out['elbow'+d]=frame(a.mid,norm(add(upper,lower)),sub(lower,upper))
 }
 return out
}
// A seam fixed to the collar, inextensible longitudinal strips and a
// shorter tailored cut for Design. Gusts propagate from shoulder to hem.
export function mantle(r){
 const {chest,p,kit,t,prone,drive,style,settle}=r;
 const rows=[],n=22,m=10,blue=kit.crest;
 const lag=p+(blue?.61:0)+style*.71;
 const turn=drive*8+settle*cos(p-.22)*3;
 for(let j=0;j<=m;j++){
   const v=j/m,row=[];
   for(let i=0;i<=n;i++){
     const u=i/n*2-1;
     const top=chest.at(14.86*u,1.85-3.52*u*u,-7.84+3.04*u*u);
     const w=sin(lag-5.28*v+u*1.37),ripple=sin(14.71*u+1.95*v+.46*w+.32*sin(22.72*u+3*v));
     const tail=blue?63.13+3.31*cos(2.6*u):83.91+3.1*sin(10.17*u)+3.1*sin(i*5.44)+2.4*cos(i*14.2)-(i%6===2?4.37:0);
     // Narrow folds broaden as the cloth clears the back.
     const pull=(blue?9:18)+6*w+turn-9*u+4.9*settle;
     let x=top[0]-v*(6+(pull-5.41)*v)+u*10.37*v+3.38*sin(v*5.31+u*3)*v;
     let z=top[2]-v*(blue?17:24)+(3.39+2.18*v)*ripple*min(1,v*3.41)-7.16*u*v;
     let y=top[1]-tail*v+v*v*(-1+w*4.4+settle*2.1-6*u);
     if(r.flutter){
       const [travel,lift]=r.flutter,free=v*v*(blue?.69:1);
       x+=free*travel;
       y+=free*lift*(.88+.12*cos(6*u));
       z+=free*travel*(.16+.23*u)
     }
     x+=prone*v*76;z-=prone*v*(6+u*4);
     y=max(.58+v*.17,(1-prone)*y+prone*(top[1]*(1-v)+1.08+1.4*ripple));
     // Keep the cloth outside the moving back. Simulate in the thorax
     // frame at the shoulders, release it into world space below the belt.
     if(j&&v<.71){
       const ox=x-chest.o[0],oy=y-chest.o[1],oz=z-chest.o[2];
       const {i:across,k:forward}=chest;
       const lateral=ox*across[0]+oy*across[1]+oz*across[2];
       const depth=ox*forward[0]+oy*forward[1]+oz*forward[2];
       const clear=11.98-3.87*u*u+.72*ripple+.82*v;
       const a=min(1,max(0,(.71-v)/.33)),stick=a*a*(3-2*a);
       const push=stick*max(0,depth+clear);
       const gather=stick*(1-prone)*.78*(u*(14.8+4.6*v)-lateral);
       x+=gather*across[0]-push*forward[0];
       y+=gather*across[1]-push*forward[1];
       z+=gather*across[2]-push*forward[2]
     }
     // Project distance constraints against gravity and ground from the fixed seam.
     if(j){
       const b=rows[j-1][i],dx=x-b[0],dy=y-b[1],dz=z-b[2];
       const ratio=min(1,(tail+9.55)/m/(hypot(dx,dy,dz)||1));
       x=b[0]+dx*ratio;y=b[1]+dy*ratio;z=b[2]+dz*ratio
     }
     row.push([x,max(.16,y),z,u*28,84-v*tail,5*ripple,0,0,0])
   }
   rows.push(row)
 }
 return rows
}
export function makeKnight(opts={}){
 const rig=opts.rig||skeleton(opts),bones=opts.bones||sockets(rig),{kit}=rig;
 const chosen=['base','crest'+kit.crest,'helm'+kit.helm,'hand'+kit.hand,'plate'+kit.plate];
 const tris=[],angle=opts.angle||0,c=cos(angle),s=sin(angle);
 const parts=opts.costume||library;
 for(const {joint,kit:which,n,points,normals,faces} of parts){
   if(!chosen.includes(which))continue;
   const {o,i,j,k}=bones[joint];
   // The swatches are lifted from inside the metal of the cabinet oils.
   // Bind each to its own local section; never project a finished face.
   const paint=joint==='head'?[0,1,2,1][kit.helm]:
     which.startsWith('plate')?[3,4,5,5][kit.plate]:
     (joint.startsWith('upper')||joint.startsWith('cap'))?[8,9,10,10][kit.plate]:
     joint==='grip'?12+kit.hand:joint==='chest'?8:
     joint==='hip'?6:joint.startsWith('thigh')?7:15;
   const vs=Array(n);
   for(let v=0,h=0;v<n;v++,h+=3){
     const a=points[h],b=points[h+1],d=points[h+2];
     const x=o[0]+a*i[0]+b*j[0]+d*k[0],y=o[1]+a*i[1]+b*j[1]+d*k[1],z=o[2]+a*i[2]+b*j[2]+d*k[2];
     const A=normals[h],B=normals[h+1],D=normals[h+2],X=A*i[0]+B*j[0]+D*k[0],Z=A*i[2]+B*j[2]+D*k[2];
     // Cloth and the tips of the skirt pool on the ground at impact.
     const floor=rig.t>.19&&y<.04&&joint!=='grip'?.04:y;
     vs[v]=[x*c+z*s,floor,z*c-x*s,a,b,d,X*c+Z*s,A*i[1]+B*j[1]+D*k[1],Z*c-X*s,paint]
   }
   for(let t=0;t<faces.length;t+=4)tris.push([vs[faces[t]],vs[faces[t+1]],vs[faces[t+2]],faces[t+3]])
 }
 {
   const rows=mantle(rig);
   for(let j=0;j<rows.length;j++){
     for(let i=0;i<rows[j].length;i++){
       const b=rows[j][i],x=b[0],z=b[2];
       b[0]=x*c+z*s;b[2]=z*c-x*s;
       if(j&&i){
         const a=rows[j-1][i-1],d=rows[j-1][i],e=rows[j][i-1],m=i===1||i===22?8:7;
         tris.push([a,d,e,m],[e,d,b,m])
       }
     }
   }
 }
 return tris
}
