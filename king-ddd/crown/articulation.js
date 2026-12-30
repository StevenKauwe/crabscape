// Local rotations for an articulated character. Units are arbitrary and +Y is up.
// The same functions run in the asset builder and the in-game worker.
// Game authoring limits, in degrees. No subject-specific or clinical calibration.
const {sin,cos,sqrt,min,max,hypot,tanh,asin,atan2,PI}=Math,rad=PI/180
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,t)=>[a[0]*t,a[1]*t,a[2]*t]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
const len=a=>hypot(...a),unit=a=>mul(a,1/(len(a)||1))
const clip=(x,a,b)=>min(b,max(a,x))
const at=(o,u,x)=>add(o,mul(u,x))
const reject=(v,n)=>at(v,n,-dot(v,n))
const up=[0,1,0]
export const rotate=(v,n,t)=>add(add(mul(v,cos(t)),mul(cross(n,v),sin(t))),mul(n,dot(n,v)*(1-cos(t))))
export const angle=(v,w)=>atan2(len(cross(v,w)),dot(v,w))/rad
const signed=(v,w,n)=>atan2(dot(n,cross(v,w)),dot(v,w))
const arc=(v,a,b)=>{
 const t=1+dot(a,b)
 if(t<1e-6)return unit(reject(v,b))
 const k=cross(a,b)
 return add(add(v,cross(k,v)),mul(cross(k,cross(k,v)),1/t))
}
// Ease inside a constraint. Always bounded even for huge input excursions.
const ease=(x,l,h)=>Math.abs(x)<=l?x:Math.sign(x)*(l+(h-l)*tanh((Math.abs(x)-l)/(h-l)))
export const directional=(t,x,y,z)=>add(add(mul(t.i,x),mul(t.j,y)),mul(t.k,z))
export const local=(t,v)=>[dot(t.i,v),dot(t.j,v),dot(t.k,v)]
export function collarbone(t,side,span,rise,sweep){
 const scale=span/26.18,anchor=add(t.o,directional(t,side*1.44*scale,-1.29*scale,4.37*scale))
 const reach=scale*hypot(11.65,4.70),a=ease(rise,.225,.325),b=ease(sweep,.282,.414)-.38345
 const arm=directional(t,side*cos(b)*cos(a),sin(a),sin(b)*cos(a))
 const shoulder=at(anchor,arm,reach)
 // Scapular motion is coupled to clavicular motion. Rotate the base
 // around the ribs before the arm moves relative to the socket.
 const az=-side*(b+.38345)*.63,bank=side*a*1.52
 const k=rotate(t.k,t.j,az),i=rotate(rotate(t.i,t.j,az),k,bank)
 return {anchor,shoulder,base:{o:shoulder,i,j:cross(k,i),k}}
}
// Shortest rotation of a resting limb. Separates lifting the bone from
// turning it on its long axis. The hinge plane supplies the roll reference.
export function neutral(t,u){return unit(arc(t.k,mul(t.j,-1),u))}
export function axialAngle(t,u,pole){
 const v=reject(pole,u)
 if(len(v)<1e-6||dot(t.j,u)>.99999)return null
 return signed(neutral(t,u),unit(v),u)/rad
}
export function fitArm(t,a,foreLength){
 const shaft=sub(a.mid,a.start),rest=mul(t.j,-1)
 let u=unit(shaft)
 const v=unit(sub(a.end,a.mid))
 // Project a requested elevation into the socket space. The hinge
 // still has to close after the broad swing has been limited.
 const sweep=angle(rest,u)*rad
 if(sweep>2.35){
   const side=reject(u,rest)
   u=add(mul(rest,cos(2.35)),mul(len(side)>1e-6?unit(side):t.k,sin(2.35)))
 }
 const lateral=mul(t.i,-a.side)
 for(const [axis,limit] of [[lateral,.472],[mul(t.k,-1),.68]]){
   if(dot(u,axis)>sin(limit)){
     const side=reject(u,axis)
     u=add(mul(axis,sin(limit)),mul(len(side)>1e-6?unit(side):rest,cos(limit)))
   }
 }
 const mid=at(a.start,u,len(shaft))
 const pole=unit(reject(v,u)),n=neutral(t,u)
 const roll=signed(n,pole,u)
 const cap=ease(roll,.86,1.285)
 const flex=clip(atan2(len(cross(u,v)),dot(u,v)),.045,2.51)
 const k=rotate(n,u,cap)
 const axis=add(mul(u,cos(flex)),mul(k,sin(flex)))
 return {axis,mid,end:at(mid,axis,foreLength),anterior:k}
}
// Follow an upper limb part way. The suspended cap stays in the collar
// saddle when the arm comes forwards or rolls inside the sleeve.
export function capFrame(t,a){
 const u=unit(sub(a.start,a.mid)),e=dot(t.j,u)
 const weight=.49+.078*clip(e,-1,1)
 const j=unit(add(mul(t.j,1-weight),mul(u,weight)))
 const k=unit(arc(t.k,t.j,j)),i=cross(j,k)
 return {o:at(at(a.start,t.j,-.47),t.k,.35),i,j,k}
}
export function jointAngles(t,f){
 // Signed horizontal turn, forward lift and bank relative to parent.
 const [x,y,z]=local(t,f.k)
 return [atan2(x,z)/rad,-asin(clip(y,-1,1))/rad,atan2(dot(t.j,f.i),dot(t.j,f.j))/rad]
}
export function limitFrame(parent,child,bounds){
 const values=jointAngles(parent,child)
 if(values.every((v,i)=>Math.abs(v)<=bounds[i]))return child
 const axes=ankleFrame(parent,...values.map((v,i)=>rad*clip(v,-bounds[i],bounds[i])))
 return {...axes,o:child.o,at:(x,y,z)=>add(child.o,directional(axes,x,y,z))}
}
export function shinBasis(thigh,shin,pole){
 const flex=reject(thigh,shin),f=unit(len(flex)<.015?reject(pole,shin):flex)
 return {i:cross(mul(shin,-1),f),j:mul(shin,-1),k:f}
}
export function ankleFrame(shin,yaw,tilt,bank){
 const side=add(mul(shin.i,cos(yaw)),mul(shin.k,-sin(yaw)))
 const k=rotate(rotate(shin.k,shin.j,yaw),side,tilt)
 const i=rotate(side,k,bank)
 return {i,j:cross(k,i),k}
}

// The flexion plane is shared by the two halves of a hinge. Find the
// closest knee plane on the circle about hip-to-ankle before redirecting
// a free boot. Preserve both link lengths on every iteration.
export function fitLeg(t,chain,foot,pole,free,releasing){
 const hip=chain.start,knee=chain.mid,end=chain.end
 const span=unit(sub(end,hip)),pivot=at(hip,span,dot(sub(knee,hip),span))
 const radius=sub(knee,pivot)
 const shinLength=len(sub(end,knee))
 let point=knee,ankle=end,u,v,sh
 function sample(){
   u=unit(sub(point,hip));v=unit(sub(ankle,point))
   sh=shinBasis(u,v,pole)
 }
 sample()
 // Split yaw between the hip and ankle, preserving planted foot marks.
 const raw=jointAngles(sh,foot)[0]*rad
 const roll=(axialAngle(t,u,mul(v,-1))??0)*rad
 const aim=roll-.67*(raw-ease(raw,.17,.23))
 const correction=ease(aim,.73,.961)-roll
 point=at(pivot,rotate(radius,span,correction),1)
 if(point[1]<6.54&&knee[1]>=6.539999){
   let a=0,b=1
   for(let i=0;i<12;i++){
     const m=(a+b)/2,w=at(pivot,rotate(radius,span,correction*m),1)
     if(w[1]<6.54)b=m;else a=m
   }
   point=at(pivot,rotate(radius,span,correction*a),1)
 }
 sample()
 if(point[1]<6.54){
    const maxdrop=6.54-hip[1],h=len(sub(point,hip)),delta=sub(point,hip);
    const xz=unit([delta[0],0,delta[2]])
    point=add(at(hip,xz,sqrt(max(0,h*h-maxdrop*maxdrop))),mul(up,maxdrop))
    ankle=at(point,unit(sub(ankle,point)),shinLength)
    sample()
 }
 if(free){
   const bend=angle(u,v)*rad
   const flex=bend+free*(ease(bend,1.67,2.027)-bend)
   const base=mul(t.j,-1)
   const theta=angle(base,u)*rad
   const swing=theta+free*(ease(theta,1.84,2.034)-theta)
   const twist=(axialAngle(t,u,mul(v,-1))??0)*rad
   const tuned=twist+free*(ease(twist,.65,.905)-twist)
   const axis=unit(reject(u,base)),h=len(sub(point,hip))
   const x=add(mul(base,cos(swing)),mul(axis,sin(swing)))
   const dir=rotate(neutral(t,x),x,tuned)
   point=at(hip,x,h)
   ankle=at(point,add(mul(x,cos(flex)),mul(dir,-sin(flex))),shinLength)
   sample()
 }
 if(releasing){
   const yaw=jointAngles(sh,foot)[0]*rad
   const change=(ease(yaw,.182,.302)-yaw)*releasing
   foot={i:rotate(foot.i,up,change),j:rotate(foot.j,up,change),k:rotate(foot.k,up,change)}
   // At the kneel, bank stays zero until the heel is unloaded. Roll
   // over the toes and carry the shin at constant length.
   if(free<1){
     const tilt=jointAngles(sh,foot)[1]*rad
     const pitch=(ease(tilt,.481,.672)-tilt)*releasing
     foot={i:foot.i,j:rotate(foot.j,foot.i,pitch),k:rotate(foot.k,foot.i,pitch)}
     const h=6.2*foot.j[1]-min(-4.65*foot.k[1],11*foot.k[1])
     const dy=clip((h-point[1])/shinLength,-.99999,.99999)
     const adjust=at(point,add(mul(unit([v[0],0,v[2]]),sqrt(1-dy*dy)),mul(up,dy)),shinLength)
     const follow=1-free
     ankle=at(point,unit(sub(add(mul(adjust,follow),mul(ankle,free)),point)),shinLength)
     sample()
   }
 }
 let boot=foot
 if(free){
   for(let it=0;it<16;it++){
     const [y,p,b]=jointAngles(sh,foot).map(x=>x*rad)
     const within=(a,m,l)=>a+free*(ease(a,m,l)-a)
     boot=ankleFrame(sh,within(y,.26,.37),within(p,.49,.702),within(b,.144,.255))
     // The sole is a contact patch. Preserve the ankle-to-knee distance
     // as the free foot rolls out of the old support.
     const height=6.2*boot.j[1]+2.7*Math.abs(boot.i[1])-min(-4.65*boot.k[1],11*boot.k[1])
     const gap=height-ankle[1]
     if(gap<=1e-7)break
     const dy=clip((height-point[1]+.00001)/shinLength,-.99999,.99999)
     const dir=unit([v[0],0,v[2]])
     ankle=at(point,add(mul(dir,sqrt(1-dy*dy)),mul(up,dy)),shinLength)
     sample()
   }
 }
 const bend=unit(reject(mul(v,-1),u))
 return {point,ankle,boot,shin:sh.k,thigh:bend}
}
