// Gesture and contact pass. Units are the same for every pose. +Y is up,
// +Z faces the viewer. The camera sees the knight's left shoulder nearer.
const {sin,cos,min,max,hypot,PI,sqrt}=Math;
const tau=2*PI;
export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
export const vec=(a,d,s)=>add(a,mul(d,s));
export const mix=(a,b,t)=>vec(a,sub(b,a),t);
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
export const norm=a=>mul(a,1/(hypot(...a)||1));
export const axes=(o,i,j,k)=>(x,y,z)=>[o[0]+x*i[0]+y*j[0]+z*k[0],o[1]+x*i[1]+y*j[1]+z*k[1],o[2]+x*i[2]+y*j[2]+z*k[2]];
const saturate=t=>min(1,max(0,t));
const ease=t=>saturate(t)**2*(3-2*saturate(t));
const smooth=(a,b,t)=>ease((t-a)/(b-a));
export const stride=68;
export const measures={thigh:29.18,shin:27.46,arm:20.6,forearm:18.7,shoulders:24.1,hip:12.72,spine:34.6};
// Local right, up and anterior axes. Pitch changes the line of action,
// bank changes the weight-bearing side, twist turns the rib cage.
export function basis(o,twist=0,pitch=0,bank=0){
 const v=[cos(pitch),-sin(pitch),0],u=[sin(pitch),cos(pitch),0],z=[0,0,1];
 const r=add(mul(v,cos(twist)),mul(z,-sin(twist)));
 const f=add(mul(v,sin(twist)),mul(z,cos(twist)));
 const i=add(mul(r,cos(bank)),mul(u,sin(bank)));
 const j=add(mul(u,cos(bank)),mul(r,-sin(bank)));
 return {o,i,j,k:f,at:axes(o,i,j,f)}
}
export function projectNormal(axis,hint){
 let v=vec(hint,axis,-dot(hint,axis));
 if(dot(v,v)<1e-6)v=cross(axis,Math.abs(axis[0])>.97?[0,1,0]:[1,0,0]);
 return norm(v)
}
// Solve the intersection of two spheres. The bend pole controls which side
// of that circle the knee or elbow occupies, including during foreshortening.
function reach(start,target,pole,upper,lower){
 const ray=sub(target,start),axis=norm(ray);
 const d=max(Math.abs(upper-lower)+.05,min(hypot(...ray),upper+lower-.045));
 const along=(d*d+upper*upper-lower*lower)/(2*d);
 const side=sqrt(max(0,upper*upper-along*along));
 return {start,mid:vec(vec(start,axis,along),projectNormal(axis,pole),side),end:vec(start,axis,d)}
}
// Clamped Hermite segments keep the breakdown poses at the keyed extremes.
function track(t,keys){
 if(t<=keys[0][0])return keys[0].slice(1);
 let i=0;
 while(i<keys.length-2&&keys[i+1][0]<t)i++;
 const a=keys[i],b=keys[i+1],prev=keys[max(0,i-1)],next=keys[min(keys.length-1,i+2)];
 const span=b[0]-a[0],f=saturate((t-a[0])/span);
 const slope=(l,c,r,n)=>{
   const d1=(c[n]-l[n])/(c[0]-l[0]),d2=(r[n]-c[n])/(r[0]-c[0]);
   return d1*d2>0?2*d1*d2/(d1+d2):0
 };
 return a.slice(1).map((v,j)=>{
   const k=j+1;
   return v+(b[k]-v)*ease(f)+span*f*(1-f)*((1-f)*slope(prev,a,b,k)-f*slope(a,b,next,k))
 })
}
// time, hip offset, height offset, spinal pitch, rib twist, arm gesture,
// prop angle. Anticipation, contact, follow-through and recovery have
// different durations. Every loop begins and ends on the same support.
const swing=[
 [0,0,0,0,0,0,0],[.11,-2.5,-1.4,-.07,-.13,-.27,-.42],
 [.245,-5,-4.3,-.16,-.31,-.86,-1.05],[.31,-3.5,-4.85,-.03,-.23,-.9,-.92],
 [.398,4.45,-4.95,.17,.22,.64,.69],[.452,7.2,-5.1,.26,.34,.97,1.14],
 [.535,7.7,-6.7,.24,.26,.87,1.66],[.64,4.7,-5.1,.16,.1,.56,1.58],
 [.82,-.75,-1.55,-.02,-.05,.04,.4],[.93,-.25,.12,-.012,0,-.02,-.035],
 [1,0,0,0,0,0,0]
];
const brace=[
 [0,0,0,0,0,0,0],[.17,-.8,-1.35,.03,.05,.06,.09],
 [.37,1.5,-4.1,.12,.28,.25,-.12],[.437,2.35,-5.4,.14,.34,.39,-.08],
 [.502,-5.8,-7.2,-.1,.075,-.37,-.56],[.59,-6.55,-7.6,-.16,-.06,-.54,-.73],
 [.7,-4,-4.1,-.12,-.08,-.34,-.56],[.88,.6,-1,.02,.05,.04,.045],[1,0,0,0,0,0,0]
];
// Pelvis follows a bent path. A knee lands first, then the hip and back,
// then the head. Feet, hands, and spine have independent contact times.
const descent=[
 [0,-1,60.18,.068,.655,0,0],
 [.10,-4,55,-.14,.62,.13,0],
 [.23,-3,45,.19,.72,.21,.2],
 [.365,-4,31,.37,.965,.27,.65],
 [.414,-4.7,31.9,.42,1.01,.39,.82],
 [.52,-7.8,26,.22,1.15,.29,1.06],
 [.658,-7,13.8,-.43,1.34,.22,1.3],
 [.756,-3,14.6,-.99,1.28,.29,1.44],
 [.841,-1,12.5,-1.55,1.36,-.04,1.57],
 [.892,1,12.65,-1.44,1.32,.035,1.64],
 [1,2,12.2,-1.55,1.39,-.03,1.59]
];
export function skeleton({phase=0,state='watch',style=0,fall}={}){
 const t=state==='fall'?saturate(fall??phase):0;
 const walking=state==='march',acting=state==='duel'||state==='guard',blocking=state==='guard';
 const landing=state==='land',settle=landing?1-ease(phase):0;
 const p=landing?0:phase*tau;
 const prone=smooth(.42,.88,t),bend=smooth(.13,.37,t);
 const wave=state==='watch'?sin(p):0;
 const nod=state==='watch'?sin(p-.66):0;
 const [dx,dy,flex,turn,reachOut,arc]=acting?track(phase,blocking?brace:swing):[0,0,0,0,0,0];
 const block=blocking?smooth(.07,.37,phase)*(1-smooth(.52,.87,phase)):0;
 const sway=walking?sin(p):0,walkTwist=walking?cos(p):settle;
 const impulse=walking?sin(2*p):0;
 const variant=style-1,watch=state==='watch'?variant:0;
 let pelvis=[-1+dx+.43*wave,60.18+dy*.68+.17*wave,1-.18*wave];
 let pitch=.068+flex+.012*nod,twist=.655+turn+.017*wave,bank=-.042+.037*wave+.135*reachOut;
 if(state==='watch'){
   pelvis[0]-=2.16;pelvis[1]+=.83;pitch-=.042+.015*watch;bank-=.019+.045*watch;twist+=.063+.225*watch
 }
 let headLag=0,tip=0;
 if(walking){
   const bob=sin(2*p-.61);
   pelvis=[-.45+sin(2*p)*.49,59.49-.985*bob,-2.03*sway];
   pitch=.106+.027*impulse;twist=.84+walkTwist*.244;bank=-.11*sway;
 }
 if(landing){
   pelvis=mix(pelvis,[-.45,59.49-.985*sin(-.61),0],settle);
   pitch+=.038*settle;twist+=.429*settle;bank*=1-settle;
 }
 if(t>0){
   const [x,y,a,b,h,q]=track(t,descent);
   pelvis=[x,y,1-3*prone];pitch=a;twist=b;headLag=h;tip=q;
   bank=-.042-.13*sin(t*PI)+.12*prone;
 }
 const hips=basis(pelvis,.92-.21*walkTwist+.068*turn+.41*prone,pitch*.51,(state==='watch'?-.041:.068)+.11*sway-.09*reachOut);
 // Transfer weight through the pelvis. Near extension keep the supporting
 // sole stationary and give the hip the last few millimetres of travel.
 const contacts=[];
 let drop=0;
 const legs=[];
 for(const side of [-1,1]){
   const near=side<0;
   const step=(phase+(near?.5:0))%1;
   const rest=state==='watch';
   let x=side*(rest?11.82+variant*1.63:17),z=near?9:-7,lift=0,roll=0;
   let yaw=near?.53:1.34;
   if(walking){
     // Constant ground speed in stance. The swing leg clears the floor and
     // decelerates into heel contact as the weight transfers to the other hip.
     const u=saturate((step-.5)*2);
     x=stride*(.25-step+ease(u));
     lift=7.1*sin(PI*u)**2;
     roll=.18*(1-smooth(0,.09,step))-.52*smooth(.37,.54,step)*(1-smooth(.55,.79,step))+.18*smooth(.77,.97,step);
     yaw=1.39+side*.11;
   }else if(landing){
     roll=settle*(near?-.52*smooth(.37,.54,.5):.18);yaw+=settle*(1.39+side*.11-yaw);
   }else if(near&&acting){
     roll=-.38*max(0,reachOut);yaw+=.165*max(0,reachOut);
   }
   if(t>0){
     if(near){
       x=track(t,[[0,-17],[.12,-17],[.36,-39],[.42,-39],[.52,-32],[.65,-16],[.84,25],[1,46]])[0];
       z=9+8*prone-10*sin(PI*smooth(.48,.84,t));roll=-1.02*bend+1.36*prone;yaw=.53+.75*bend;
       lift=sin(PI*smooth(.56,.85,t))*6;
     }else{
       x=17+33*smooth(.57,.94,t);z=-7-prone*5;
       yaw=1.34-.55*prone;roll=.56*prone;
     }
   }
   const footAxis=basis([0,0,0],yaw);
   const dir=footAxis.k;
   const toe=add(mul(dir,cos(roll)),[0,sin(roll),0]);
   const soleUp=add(mul(dir,-sin(roll)),[0,cos(roll),0]);
   const pivot=roll<0?11:-4.65;
   let ankle=vec([x,0,z],dir,pivot);
   ankle=vec(vec(ankle,toe,-pivot),soleUp,6.2);
   ankle[1]+=lift;
   const hip=hips.at(side*measures.hip*.5,0,0);
   if(t<.10){
      const [dx,h,dz]=sub(hip,ankle);
      const reachY=sqrt(max(0,(measures.thigh+measures.shin-.08)**2-dx*dx-dz*dz));
      drop=max(drop,h-reachY)
   }
   contacts.push({side,near,step,ankle,footAxis,soleUp,toe})
 }
 pelvis[1]-=drop*(1-smooth(0,.1,t));
 const up=[sin(pitch),cos(pitch),0];
 const chestCenter=vec(pelvis,up,measures.spine);
 chestCenter[2]+=.79+1.2*sway+2.63*turn;
 const chest=basis(chestCenter,twist,pitch,bank);
 const neck=chest.at(.15,4.55,1.45);
 const glance=state==='watch'?.075*sin(p+.51)+variant*.183:0;
 const headPitch=.023+pitch*.54+.023*nod-.16*reachOut+.11*block+headLag+prone*pitch*.4;
 const skull=vec(neck,[sin(headPitch),cos(headPitch),0],10.6);
 skull[2]+=1.7*(1-prone);
 const head=basis(skull,1.017+glance+.12*turn-.21*prone,headPitch,.01-.034*wave);
 for(const {side,near,step,ankle,footAxis,soleUp,toe} of contacts){
   const hip=hips.at(side*measures.hip*.5,0,0);
   const pole=[near?.38+.48*bend:1,prone*.94,near?.68-.515*bend+.55*sin(PI*smooth(.52,.86,t)):-.17];
   if(walking||landing){
     const amount=walking?1:settle;
     pole[0]+=amount*(1-pole[0]);pole[2]+=amount*((near?.12:-.12)-pole[2])
   }
   const chain=reach(hip,ankle,pole,measures.thigh,measures.shin);
   if(near&&t>.46&&t<.92){
      // The toe comes free as the hip lands. Guide the thigh around the
      // outside of the body instead of inverting the knee through the pelvis.
      const [ax,ay,az,bx,by,bz]=track(t,[
        [.46,8,-24,13,-25,6,-8],[.51,11,-20,16,-24,7,-10],
        [.58,12,-10,23,-23,8,-11],[.66,13,3,25,-17,-1,-19],
        [.737,14,15,19,-7,-16,-19],[.786,16,17,12,0,-19.5,-17],[.826,18,21,6,9,-23,-8],[.882,20,19,5,12,-22,5],
        [.92,22,18,5,14,-21,7]
      ]);
      const freedom=smooth(.46,.511,t)*(1-smooth(.88,.92,t));
      const aim=norm(mix(norm(sub(chain.mid,hip)),norm([ax,ay,az]),freedom));
      const oldLeg=norm(sub(chain.end,chain.mid));
      chain.mid=vec(hip,aim,measures.thigh);
      const leg=norm(mix(oldLeg,norm([bx,by,bz]),freedom));
      const y=min(1,max(leg[1],(ankle[1]-chain.mid[1])/measures.shin));
      const f=sqrt(max(0,1-y*y))/(hypot(leg[0],leg[2])||1);
      chain.end=vec(chain.mid,[leg[0]*f,y,leg[2]*f],measures.shin);
   }
   const foot={at:axes(chain.end,footAxis.i,soleUp,toe),i:footAxis.i,j:soleUp,k:toe};
   legs.push({...chain,foot,pole,side,support:walking?step<=.5:!prone});
 }
 const arms=[];
 for(const side of [-1,1]){
   const near=side<0;
   const start=chest.at(side*measures.shoulders*.5,near?1.02:0,.1);
   let hand,pole;
   if(near){
     hand=add(start,[.55+19.3*block-6.2*reachOut+9.5*walkTwist+3.1*watch,-26+4.98*watch+15.55*block-1*reachOut+wave*.7,14+1.6*block]);
     pole=[-1.2,-.42,-.24];
   }else{
     const sweep=reachOut<0?reachOut:0;
     hand=add(start,[21.9+12.9*reachOut-7.3*walkTwist-9.2*sweep-3.06*watch, -17+variant*2.2-4.74*watch+13*reachOut-29*sweep+wave*1.3+3*walkTwist,12.4-5.7*reachOut+6.2*sweep]);
     pole=[-.29,-1,-.47];
   }
   if(t>0){
     const armDrop=smooth(.18,.64,t),rest=smooth(.54,.94,t);
     hand=mix(hand,add(start,near?[9,-30,18]:[13,-29,6]),armDrop);
     hand=mix(hand,add(start,near?[26,4,12]:[22,-5,-6]),rest);
     hand[1]=max(hand[1],near?12:5.8);
     pole=mix(pole,near?[.17,.73,.71]:[0,.63,-.8],rest);
   }
   arms.push({...reach(start,hand,pole,measures.arm,measures.forearm),side})
 }
 const prop=.462+.048*wave+.11*variant+(watch>0?.41:.225*watch)+arc+.124*sway+tip-.31*prone;
 const guard=basis(add(arms[0].end,[1,0,3.3]),.594+.167*watch+.255*block+.058*wave+.18*walkTwist-.43*prone,-.135+.17*block-.18*reachOut+.034*wave-1.15*prone,-.075);
 return {pelvis,hips,chest,head,legs,arms,guard,prop,phase,p,drive:reachOut,block,prone,t,bend,walking,wave,style}
}

