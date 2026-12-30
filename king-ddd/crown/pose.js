import {collarbone,fitArm,fitLeg,limitFrame} from './articulation.js';
import {cadence} from './cadence.js';
import {gait} from './gait.js';
import {settleHand} from './settle-hand.js';
// Ford Guard, articulated actor. Units are the same for every pose. +Y is up,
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
export const stride=61;
export const planted=.58;
export const measures={thigh:29.18,shin:27.46,arm:20.6,forearm:18.7,hand:4.22,shoulders:26.18,hip:12.72,spine:34.6};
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
// A turn around an existing joint line preserves every link length.
function twistAbout(v,k,theta){
 const c=cos(theta);
 return add(vec(mul(v,c),k,(1-c)*dot(v,k)),mul(cross(k,v),sin(theta)))
}
const softAngle=(n,a,b)=> Math.abs(n)<a?n:Math.sign(n)*(a+(b-a)*Math.tanh((Math.abs(n)-a)/(b-a)));
const axial=(a,j)=>{
 const pole=projectNormal(a.axis,sub(a.start,a.mid)),v=projectNormal(a.axis,j);
 return Math.atan2(dot(cross(pole,v),a.axis),dot(pole,v))
};
// Solve the intersection of two spheres. The bend pole controls which side
// of that circle the knee or elbow occupies, including during foreshortening.
function reach(start,target,pole,upper,lower,soft=0){
 const ray=sub(target,start),axis=norm(ray);
 const limit=upper+lower-.045, length=hypot(...ray), easeAt=limit-soft;
 // A fully extended IK arm otherwise hits the last few degrees in a
 // single frame. Ease the target distance, preserving both bone lengths.
 const d=max(Math.abs(upper-lower)+.05,soft&&length>easeAt
   ?limit-soft*Math.exp((easeAt-length)/soft):min(length,limit));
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
// Each motion shares the same neutral contact. The wrist trails the torso,
// the shoulders have a separate recovery and the head returns to level early.
// time, hip X, hip height, spine, yaw, reach, prop angle (offsets).
const swing=[
 [0,0,0,0,0,0,0],[.144,-3.66,-2.34,-.08,-.222,-.471,-.37],
 [.253,-6.04,-4.12,-.108,-.356,-.86,-.982],[.315,-3.87,-4.58,-.074,-.34,-.752,-.87],
 [.378,1.67,-4.8,.085,-.045,.041,.245],[.455,9.04,-6.06,.246,.487,1,1.426],
 [.533,9.52,-7.95,.277,.609,.927,1.77],[.608,7.21,-7.1,.174,.47,.651,1.95],
 [.74,1.3,-2.97,.07,.086,.12,1.073],[.922,-.762,-.44,-.024,-.031,-.092,-.106],[1,0,0,0,0,0,0]
];
// Posed by hand for the field camera. The measured timing of a change
// of weight governs the separation between the belt, collar and glove.
const gesture=[
 [0,7,-18,22],[.13,-1,-11,24],[.243,-8,2,21],[.29,-8.5,4.7,21],
 [.337,-.7,7,24],[.385,18,6.5,22],[.455,35,-1,7],[.508,36,-8,6],
 [.61,31,-22,11],[.684,23,-23,19],[.784,15,-19,24],[.932,5,-18,20],[1,7,-18,22]
];
// Clash is drawn in overlapping arcs. On the main beat, animate the
// two local bone directions in sequence. A single IK target made the
// whole silhouette slide as one. Frame numbers are Armory exposures.
const sleeve=[
 [10,-.71,-.64,.24],[13,-.80,-.55,.27],[15,-.78,-.39,.51],
 [16.22,-.56,-.17,.81],[17.99,.206,.116,.973],[19.72,.804,.056,.598],
 [21,.87,-.15,.49],[22,.87,-.26,.43],[24,.76,-.5,.43],
 [27,.52,-.80,.33],[30.5,.25,-.9,.39],[35,.05,-.92,.39]
];
const cuff=[
 [10,.42,.56,.71],[13,.34,.65,.67],[15,.1,.76,.64],
 [17.56,-.18,.806,.52],[18.81,-.29,.78,.58],[20.48,.6,.64,.56],
 [21.77,.883,.213,.415],[22.75,.924,-.103,.37],[24.7,.779,-.427,.46],
 [27.4,.49,-.527,.70],[31,.78,-.22,.57],[35,.79,-.11,.61]
];
const accent=[
 [10,-.74,.66,-.12],[13,-.82,.56,-.12],[15,-.84,.49,-.22],
 [18.85,-.951,.213,-.217],[19.79,-.884,.395,-.244],[20.99,-.352,.75,-.543],
 [22,.56,.64,-.53],[23.1,.846,.239,-.47],[24.8,.863,-.24,-.46],
 [27.4,.686,-.45,-.55],[30.5,.66,-.057,-.74],[35,.52,.76,-.39]
];
const brace=[
 [0,0,0,0,0,0,0],[.16,-1.08,-.91,.03,.04,.059,-.061],
 [.31,1.2,-3.32,.09,.18,.14,-.22],[.425,2.2,-4.54,.119,.26,.26,-.18],
 [.51,-5.2,-6.47,-.096,.055,-.34,-.58],[.6,-6.17,-6.62,-.126,-.078,-.32,-.43],
 [.755,-2.94,-3.3,-.057,-.098,-.07,-.12],[.907,.69,-.78,.021,.024,.026,.046],[1,0,0,0,0,0,0]
];
// Collapse dissipates momentum through the knee, hips, then upper body.
const descent=[
 [0,-1.61,59.64,.076,.664,0,0],[.104,-4.81,54.29,-.096,.634,.13,.056],
 [.226,-2.44,43.8,.18,.83,.24,.22],[.36,-4.63,30.82,.42,.92,.26,.61],
 [.42,-5,31.38,.451,1.01,.39,.82],[.51,-8.31,22,.24,1.15,.28,1.08],
 [.63,-7.14,14.46,-.24,1.29,.19,1.31],[.748,-2.93,14.76,-.99,1.29,.03,1.46],
 [.847,-1.01,12.39,-1.55,1.36,-.04,1.57],[.904,1,12.61,-1.44,1.32,.026,1.61],
 [1,2,12.2,-1.55,1.39,-.03,1.59]
];
// Recovery has its own timing and center path. Curl up, draw a foot in,
// settle into a kneel, pass over the planted knee, extend, then exhale.
const recovery=[
 [0,2,12.2,-1.55,1.39,-.03,1.59],[.09,.12,12.21,-1.42,1.33,.29,1.59],
 [.182,-4.42,12.8,-.78,1.17,.36,1.39],[.302,-5.92,14.85,.15,1.01,.33,1.02],
 [.448,-3.92,24.02,.54,.75,.18,.89],[.568,1.98,32.9,.34,.62,.14,.57],
 [.652,5.53,34.8,.39,.63,.089,.51],[.839,2.12,52.78,.227,.78,-.094,.129],
 [.94,-1.65,60.14,.051,.66,-.015,-.022],[1,-1.61,59.64,.076,.664,0,0]
];
const liftPhase=[[0,1],[.135,.828],[.295,.648],[.45,.51],[.574,.381],[.663,.32],[.834,.135],[1,0]];
const mass=(i,key)=>key[i]??key[0];
export function loadout({gear={},enemy=false,style=0}={}){
 const helm=enemy?3:gear.helm||0,plate=enemy?3:gear.plate||0,hand=enemy?style:gear.weapon||0;
 // Relative artistic loads. Lighter cloth has a different drag than plate.
 return {helm,plate,hand,crest:+enemy,crown:mass(helm,[0,.28,.61,.11]),body:mass(plate,[0,-.41,.61,.18]),grip:mass(hand,[0,.92,.49])}
}
export function skeleton(opts={}){
 const {phase=0,state='watch',style=0,fall,enemy=false}=opts;
 const kit=loadout(opts),idle=state==='watch',walking=state==='march',landing=state==='land',rising=state==='rise';
 const acting=state==='duel'||state==='guard',blocking=state==='guard';
 const t=rising?track(phase,liftPhase)[0]:state==='fall'?saturate(fall??phase):0;
 const settle=landing?1-ease(phase):+walking;
 const p=(idle||walking?phase:0)*tau,prone=smooth(.42,.88,t),bend=smooth(.13,.37,t);
 const wave=idle?sin(p):0,nod=idle?sin(p-.66):0;
 const active=state==='duel';
 const time=active?phase+.061*smooth(.165,.292,phase)*(1-smooth(.36,.546,phase)):phase;
 const frame=48*phase;
 const tail=active?smooth(12,17,frame)*(1-smooth(29,35,frame)):0;
 const delay=kit.grip*tail;
 const overlap=active?smooth(11.6,15,frame)*(1-smooth(28.6,35,frame)):0;
 let [dx,dy,flex,turn,reachOut,arc]=acting?track(time,blocking?brace:swing):[0,0,0,0,0,0];
 const [hipsLead,collar,span]=active?track(time,cadence):[0,0,0];
 const action=active?smooth(.014,.19,phase)*(1-smooth(.774,.998,phase)):0;
 const transfer=active?smooth(.258,.354,time)*(1-smooth(.505,.664,time)):0;
 if(active){
   dx+=transfer*.31*(-5.91+15*hipsLead-dx);
   turn+=transfer*.53*(-.356+1.03*collar-turn);
 }
 const block=blocking?smooth(.07,.366,phase)*(1-smooth(.52,.87,phase)):0;
 const trace=settle?gait(p):Array(15).fill(0);
 const [sway,rise,crossing,shoulder,rock,rElbow,rReach,rLift,lElbow,lReach,lLift]=trace;
 const variant=style-1;
 let pelvis=[-1.61+dx,59.64+dy,1],pitch=.076+flex,twist=.664+turn,bank=-.048+.12*reachOut;
 let hipTwist=.747+.31*turn,hipBank=.057-.077*reachOut,headLag=0,tip=0;
 hipTwist+=transfer*(.31*hipsLead-.094-.21*turn);
 // Three asymmetrical resting poses. The loaded hip stays high. The other
 // knee is allowed to bend. Breathing starts in the ribs, not in the feet.
 // A single sentry changes his resting side. Others keep watch and
 // breathe independently. Both boots stay fixed across the change.
 const shift=style===2?smooth(.12,.387,phase)-smooth(.616,.956,phase):opts.transfer?smooth(.127,.39,phase)-smooth(.611,.947,phase):0;
 const support=(style===1?-1:1)*(1-2*shift);
 if(idle){
   const d=style===2?.96:1;
   // The load travels between the two ankle centres. Leave the free knee
   // soft. Only a small countertilt crosses the belt and the collar.
   pelvis=[support*(4.62*d+.24*wave),61.87+.053*wave-.91*shift*(1-shift),-support*2.8*d+.11*nod];
   hipBank=support*.076*d+.006*nod;hipTwist=.625+.069*variant+.028*shift;
   pitch=.041+.008*variant+.008*nod;twist=0.681+.066*variant+.023*wave+.071*shift;
   bank=-support*.044*d+.008*nod
 }
 if(settle){
   pelvis=mix(pelvis,[-.37+.37*sin(2*p-.65),60.81+1.53*rise,-1.97*sway],settle);
   pitch+=(.079+.023*sin(2*p-.76)-pitch)*settle;
   twist+=(1.061+.159*shoulder-twist)*settle;bank+=(-.078*rock-bank)*settle;
   hipTwist+=(1.184-.119*crossing-hipTwist)*settle;hipBank+=(.072*rock-hipBank)*settle
 }
 if(t>0){
   const [x,y,a,b,h,q]=rising?track(phase,recovery):track(t,descent);
   pelvis=[x,y,1-3*prone];pitch=a;twist=b;headLag=h;tip=q;
   bank=-.048-.13*sin(t*PI)+.12*prone;hipTwist+=.41*prone
 }
 // Counterbalance the carried kit. The planted contacts remain authoritative.
 const standing=1-smooth(.03,.29,t);
 pelvis[0]+=(.96*kit.grip-.36*kit.body)*standing;
 pelvis[1]-=(.205*kit.body+.13*kit.crown+.081*kit.grip)*standing;
 pitch+=(.018*kit.grip+.013*kit.body)*standing;
 bank+=.029*kit.grip*standing;
 const hips=basis(pelvis,hipTwist,pitch*.51-.669*smooth(.46,.717,t),hipBank);
 const contacts=[],legs=[];let drop=0;
 for(const side of [-1,1]){
   const near=side<0,step=(phase+(near?.5:0))%1;
   let x=side*(idle?11.42+variant*.55:16.71),z=idle?(near?6.2:-5.1):near?9:-7,lift=0,roll=0,yaw=idle?(near?.273:1.17):near?.53:1.34;
   if(settle){
     // Finite double support before the rear foot lifts. Contact transfers
     // about the heel, sole and toe in that order. Both curves are periodic.
     const s=walking?step:(near?.5:0),u=saturate((s-planted)/(1-planted));
     x+=(stride*(.25-s+ease(u))-x)*settle;
     z+=((near?6.33:-6.33)-z)*settle;
     lift=(4.87+1.93*trace[near?12:14])*sin(PI*u)**2*settle;
     roll=(.258*(1-smooth(0,.105,s))-.649*smooth(.411,.632,s)*(1-smooth(.647,.862,s))+.258*smooth(.811,.956,s))*settle;
     yaw+=settle*(1.39+side*.11-yaw)
   }else if(near&&acting){
      roll=-.36*max(0,reachOut);yaw+=.154*max(0,reachOut);
   }
   if(t>0){
     if(near){
       x=track(t,[[0,-16.71],[.12,-16.71],[.36,-39],[.42,-39],[.52,-32],[.65,-16],[.84,25],[1,46]])[0];
       z=9+8*prone-10*sin(PI*smooth(.48,.84,t));roll=-1.02*bend+1.36*prone;yaw=.53+.75*bend;
       lift=sin(PI*smooth(.56,.85,t))*6;
     }else{
       x=16.71+33*smooth(.57,.94,t);z=-7-prone*5;yaw=1.34-.55*prone;roll=.56*prone
     }
   }
   const footAxis=basis([0,0,0],yaw),dir=footAxis.k;
   const toe=add(mul(dir,cos(roll)),[0,sin(roll),0]),soleUp=add(mul(dir,-sin(roll)),[0,cos(roll),0]);
   const pivot=roll<0?11:-4.65;
   let ankle=vec([x,0,z],dir,pivot);
   ankle=vec(vec(ankle,toe,-pivot),soleUp,6.2);ankle[1]+=lift;
   const hip=hips.at(side*measures.hip*.5,0,0);
   if(t<.1){
      const [dx,h,dz]=sub(hip,ankle);
      const reachY=sqrt(max(0,(measures.thigh+measures.shin-.10)**2-dx*dx-dz*dz));
      drop=max(drop,h-reachY)
   }
   contacts.push({side,near,step,ankle,footAxis,soleUp,toe})
 }
 pelvis[1]-=drop*(1-smooth(0,.1,t));
 const chestCenter=vec(pelvis,[sin(pitch),cos(pitch),0],measures.spine);
 chestCenter[2]+=(idle?-.11*support:.48)+1.01*sway*settle+1.84*turn;
 const chest=limitFrame(hips,basis(chestCenter,twist,pitch,bank),[39,42,34]);
 // Clavicle saddle to the base of the skull. Maintain the neck through
 // shoulder rotations and preserve the same axis through recovery.
 const neck=chest.at(0,5.54,.13);
 const glance=idle?.034*sin(p+.54)+variant*.081-.214:0;
 const headPitch=.022+pitch*.41+.021*nod-.13*reachOut+.084*block+headLag+prone*pitch*.49+.024*kit.crown*standing;
 const skull=vec(neck,[sin(headPitch),cos(headPitch),0],8.96);
 skull[0]+=1.69*chest.k[0]*(1-prone);skull[2]+=1.69*chest.k[2]*(1-prone);
 const head=limitFrame(chest,basis(skull,1.04+glance+.15*turn-.23*prone+.159*settle,headPitch,.01-.024*wave),[58,36,28]);
 for(const {side,near,step,ankle,footAxis,soleUp,toe} of contacts){
   const hip=hips.at(side*measures.hip*.5,0,0);
   const pole=[near?.39+.48*bend:1,prone*.94,near?.68-.515*bend+.55*sin(PI*smooth(.52,.86,t)):idle?.188:-.17];
   if(idle){
      pole[0]=footAxis.k[0]+.036;pole[2]=footAxis.k[2]
   }
   if(settle){
      pole[0]+=settle*(1-pole[0]);pole[2]+=settle*((near?.135:-.119)-trace[near?11:13]*.065-pole[2])
   }

   const chain=reach(hip,ankle,pole,measures.thigh,measures.shin);
   if(near&&t>.46&&t<.92){
     // The ankle passes outside the pelvis in depth. Re-solve the knee
     // around that arc, preserving the lengths of both links.
     const w=smooth(.46,.603,t)*(1-smooth(.788,.92,t));
     const [x,z]=track(t,[[.46,-31,13],[.55,-28,19],[.635,-20,24],[.705,-5,26],[.78,14,23],[.85,30,18],[.92,37,16]]);
     const goal=mix(ankle,[x,ankle[1],z],w);
     const aim=mix(pole,[.84,.28+prone,1.09],w)
     const free=reach(hip,goal,aim,measures.thigh,measures.shin);
     chain.mid=free.mid;chain.end=free.end
   }
   if(near&&t>.35&&t<.65&&chain.mid[1]<6.54){
     // The rear knee takes the weight. Keep both links rigid and let the
     // heel come up as the greave meets the floor.
     const k=chain.mid,u=norm([k[0]-hip[0],0,k[2]-hip[2]]);
     const y=(6.54-hip[1])/measures.thigh,c=sqrt(max(0,1-y*y));
     chain.mid=vec(hip,[c*u[0],y,c*u[2]],measures.thigh);
     const lower=sub(chain.end,chain.mid),w=max(-1,min(1,lower[1]/measures.shin));
     const len=sqrt(1-w*w)/(hypot(lower[0],lower[2])||1);
     chain.end=vec(chain.mid,[lower[0]*len,w,lower[2]*len],measures.shin)
   }
   const fit=fitLeg(hips,chain,{i:footAxis.i,j:soleUp,k:toe},pole,smooth(.42,.545,t),smooth(.058,.24,t));
   chain.mid=fit.point;chain.end=fit.ankle;
   chain.thighFront=fit.thigh;chain.shinFront=fit.shin;
   const {i,j,k}=fit.boot;
   const foot={at:axes(chain.end,i,j,k),i,j,k};
   legs.push({...chain,foot,pole,side,support:walking?step<=planted:!prone});
 }
 const arms=[],swingBack=settle*(.66*rElbow+.34*rReach),burden=kit.grip*standing;
 // Arm list is shield first. The near pauldron and open side of the
 // mantle leave a band of daylight between the hand and the ribs.
 for(const side of [1,-1]){
   const near=side<0;
   // Plan the carry relative to the rib cage. Let the brachium fall by
   // the flank; the hand travels forward from the elbow in depth.
   // Two constant-length clavicles at separate pivots. Feed the
   // scapular frame into both the shoulder limit and the mantle.
   const lift=near&&active?smooth(11,18.5,frame)*(1-smooth(19,25.5,frame)):0;
   const raised=near?-.019+.06*reachOut+.134*lift+.02*settle*rLift:.081*block+.018*settle*lLift;
   const reachAngle=near?.203*reachOut-.065*lift+.034*settle*rReach:.145*block-.053*reachOut+.034*settle*lReach;
   const joint=collarbone(chest,side,measures.shoulders,raised,reachAngle);
   const start=joint.shoulder;
   const out=mul(chest.i,side);
   let hand,pole;
   if(near){
     const rest=[-18.35+.71*variant-2.67*burden,-18.26+.36*wave-.84*variant-1.13*burden,20.91+variant*1.02];
     const carry=[-18.66+(reachOut<0?8.3:14.5)*reachOut,-20.18+16*reachOut-24*min(0,reachOut)-1.96*burden,21.6+17.1*reachOut];
     const step=[-17.91-.81*rElbow,-28.44+2.15*rLift,19.34+5.61*rElbow+2.56*rReach];
     hand=chest.at(...(idle?rest:mix(carry,step,settle)));
     if(active){
       const [x,y,z]=track(phase,gesture);
       hand=mix(hand,add(start,[x+10.5*span,y-1.2*burden,z]),action);
     }
     pole=add(vec(mul(chest.j,-1),chest.k,-.62),mul(out,(idle?0.396:.28)+.35*settle+.34*max(0,-reachOut)))
   }else{
     const rest=[12.14+.89*variant,-24.38+.43*nod-.41*variant,24.26-.68*variant];
     const carry=[11.47+8.32*reachOut+2.15*block,-21.18+7.55*block+5.46*reachOut,23.51+6.21*block-3.92*reachOut];
     const step=[13.22+.78*lElbow,-25.91+1.81*lLift,21.9+3.85*lElbow+2.57*lReach];
     hand=chest.at(...(idle?rest:mix(carry,step,settle)));
     pole=vec(vec(mul(chest.j,-1),chest.k,-.62),out,.32)
   }
   if(t>0){
     const rest=smooth(.55,.927,t),fold=smooth(.127,.588,t);
     hand=mix(hand,add(start,near?[11,-29,17]:[16,-25,1]),fold);
     hand=mix(hand,add(start,near?[26,3,13]:[16,-1,-21]),rest);
     if(rising){
       const plant=sin(PI*smooth(.14,.79,phase))**2;
       hand=mix(hand,near?[start[0]-10,8.3,start[2]+17]:[start[0]+17,32.5,start[2]-3],plant)
     }
     hand[1]=max(hand[1],near?10.8:33.14-10.24*smooth(.704,.859,t));
     pole=mix(pole,near?[.21,.65,.72]:[.09,.64,-.91],rest);
   }
   const chain=reach(start,hand,pole,measures.arm,measures.forearm+measures.hand,4.05);
   let axis=norm(sub(chain.end,chain.mid));
   if(near&&overlap){
     const upper=norm(mix(norm(sub(chain.mid,start)),norm(track(frame+.15*delay,sleeve)),overlap));
     chain.mid=vec(start,upper,measures.arm);
     axis=norm(mix(axis,norm(track(frame-.21*delay,cuff)),overlap))
   }
   let end=vec(chain.mid,axis,measures.forearm);
   if(idle&&near){
     // Carry the measured Rigify offsets along with each actor's shoulders.
     // The phase is held at rest for a breath either side of the adjustment.
     const time=saturate((phase-.11-.052*style)/(.746-.09*style))
     const ctrl=settleHand(time),weight=[1,.51,.79][style]??1
     const elbow=vec(chain.mid,ctrl.slice(0,3),weight);
     const wrist=vec(end,ctrl.slice(3),weight)
     const fitted=reach(start,wrist,sub(elbow,start),measures.arm,measures.forearm)
     chain.mid=fitted.mid;end=fitted.end
     axis=norm(sub(end,chain.mid))
   }
   if(t>0){
     // In the reclined poses the elbows settle beside the body.
     // Blend directions, never lengths or screen positions.
     const k=smooth(.48,.748,t),onFloor=smooth(.73,.865,t);
     const u=norm(mix(norm(sub(chain.mid,start)),norm(near?[13,-6+1.97*onFloor,15]:[15,-7,-12]),k));
     chain.mid=vec(start,u,measures.arm);
     axis=norm(mix(axis,norm(near?[.85,.31-.11*onFloor,.18]:[.64,.93,-.07]),k))
     end=vec(chain.mid,axis,measures.forearm)
   }
   arms.push({...chain,side,end,axis,joint,palm:chain.end})
 }
 const tilt=(idle?-0.538+.021*wave-.072*variant-.25*kit.grip:-.29+(arc<0?.71:1)*arc+.224*swingBack)+tip+.428*prone-.127*burden;
 for(const a of arms){
    const near=a.side<0;
    // Keep the centre of the fist on the continuation of the ulna.
    // Roll it about that line; never orient a glove to the camera.
    const up=near?[sin(tilt),cos(tilt),-.13]:vec(chest.j,chest.i,.24-.313*(1-prone)+.083*block);
    const carry=projectNormal(a.axis,up)
    const flex=Math.atan(.186*dot(up,a.axis)/max(.38,hypot(...cross(up,a.axis))))
    let j=add(mul(carry,cos(flex)),mul(a.axis,sin(flex)));
    if(near&&overlap){
       // The glove and its attachment share a single orthonormal socket.
       const q=norm(mix(j,norm(track(frame-.18-.34*delay,accent)),overlap));
       const d=dot(q,a.axis),t=d+overlap*(.65*Math.tanh(d/.65)-d);
       j=add(mul(projectNormal(a.axis,q),sqrt(1-t*t)),mul(a.axis,t))
    }
    if(near){
       // Share the roll between the shoulder and the glove. Swivel the
       // elbow on its circle without moving the wrist or stretching a bone.
       const roll=axial(a,j);
       const pull=(roll-softAngle(roll,.68,1.02))*.71*overlap;
       if(pull){
         a.mid=add(a.start,twistAbout(sub(a.mid,a.start),norm(sub(a.end,a.start)),pull));
         a.axis=norm(sub(a.end,a.mid))
       }
       const solved=fitArm(a.joint.base,a,measures.forearm);
       a.mid=solved.mid;a.end=solved.end;a.axis=solved.axis;a.anterior=solved.anterior;
       if(t>.51)j=norm(mix(j,projectNormal(a.axis,[.19,.035,-1]),rising?smooth(.63,.839,t):smooth(.51,.747,t)));
       const turn=axial(a,j);
       const thumb=twistAbout(projectNormal(a.axis,j),a.axis,softAngle(turn,.86,1.255)-turn);
       const bend=softAngle(Math.asin(dot(j,a.axis)),.157,.348);
       j=add(mul(thumb,cos(bend)),mul(a.axis,sin(bend)));
    }
    if(!near){
       const solved=fitArm(a.joint.base,a,measures.forearm);
       a.mid=solved.mid;a.end=solved.end;a.axis=solved.axis;a.anterior=solved.anterior;
       j=projectNormal(a.axis,j);
    }
    if(!near&&t>.34){
       // The chest can pass the far forearm during a collapse. Resolve
       // the roll from the elbow plane before those axes line up.
       const support=projectNormal(a.axis,sub(a.start,a.mid));
       const home=twistAbout(support,a.axis,-.19);
       j=norm(mix(j,home,smooth(.34,.618,t)))
    }
    const k=projectNormal(j,a.axis),i=cross(j,k);
    a.palm=vec(a.end,k,measures.hand);
    a.frame={o:a.palm,i,j,k}
 }
 // Cloth trails a change of direction. These offsets animate the free
 // edge only. They are zero at both ends of the local game loop.
 const flutter=active?track(phase,[[0,0,0],[.19,3.4,.5],[.276,1.6,1.6],[.393,-11.9,3.8],[.527,-7.7,7.7],[.652,2.7,4.5],[.772,6,1.3],[.884,1.3,.15],[1,0,0]]):null;
 const prop=Math.atan2(arms[1].frame.j[0],arms[1].frame.j[1]);
 // Bind the painted face to the far glove in local coordinates.
 const board=arms[0].frame;
 const guard={...board,o:vec(board.o,board.k,1.36)};
 guard.at=axes(guard.o,guard.i,guard.j,guard.k);

 return {pelvis,hips,chest,head,legs,arms,guard,prop,flutter,phase,p,drive:reachOut,block,prone,t,bend,walking,wave,style,kit,settle}
}
