// One wind field for silk, clouds and birds. Smooth random values are keyed
// by time and position. A resize or a skipped frame never reseeds a trajectory.
const {floor,sin,cos,PI}=Math;
export function random(i,seed){
 let n=Math.imul(i,1597334677)^Math.imul(seed,3812015801);
 n=Math.imul(n^(n>>>16),2246822507);n=Math.imul(n^(n>>>13),3266489909);
 return ((n^(n>>>16))>>>0)/4294967296
}
export function drift(t,seed=1){
 const i=floor(t),f=t-i,a=random(i,seed);
 return a+(random(i+1,seed)-a)*f*f*f*(10+f*(6*f-15))
}
// Integrate the gust curve analytically so clouds never drift backwards.
// The random acceleration has zero slope where adjacent intervals meet.
export function air(t){
 const dt=4.3,p=t/dt,i=floor(p),u=p-i;
 // Differences telescope. The integral has constant cost even after hours.
 const r=j=>random(j,4103),g=j=>.5+.5*(r(j)-r(j-1));
 const a=g(i),b=g(i+1);
 const gust=a+(b-a)*u**3*(10+u*(6*u-15));
 const all=.5*i+.25*(r(i)+r(i-1)-r(0)-r(-1));
 const amount=dt*(all+a*u+(b-a)*u**4*(2.5+u*(-3+u)));
 return {time:t,gust,travel:.74*t+.58*amount}
}
