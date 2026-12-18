// The city is an orthographic miniature. Build each keep as an assembly
// of polygonal towers, battered rings, lancets and faceted slate roofs.
const {sin,cos,PI,max,min}=Math;
const tau=PI*2;
const stone=['#291723','#35202b','#412332','#532a32','#70332d','#95472d'];
const slate=['#191322','#211422','#271725','#36202d','#4c232e','#713128'];
function raster(g,tri,x,y,s,flip){
 const proj=([a,b,z])=>[x+flip*s*(a+z*.31),y+s*(-b+z*.094)];
 tri.sort((a,b)=>a[0]-b[0]);
 for(const [,col,face] of tri){
   g.fillStyle=col;g.strokeStyle=col;g.lineWidth=.4;
   g.beginPath();for(const v of face)g.lineTo(...proj(v));
   g.closePath();g.fill();g.stroke()
 }
}
export function citadel(g,x,y,s,flip){
 const pieces=[];
 const polygon=(color,...face)=>pieces.push([face.reduce((z,p)=>z+(p[2]-p[0]*.31)/face.length,0),color,face]);
 function tower(X,Z,w,h,pitch=1,n=8){
   const P=(i,b,r=w)=>[X+r*cos(tau*i/n+.27),b,Z+r*sin(tau*i/n+.27)];
   function skin(base,top,a,b,colors){
     for(let j=0;j<n;j++){
       const u=tau*(j+.5)/n+.27;
       const l=max(0,min(5,Math.round(2.07-2.6*cos(u)+.52*sin(base*.47))));
       polygon(colors[l],P(j,base,a),P(j+1,base,a),P(j+1,top,b),P(j,top,b))
     }
   }
   skin(0,h*.47,w*1.19,w,stone);
   skin(h*.47,h,w,w*.96,stone);
   skin(h*.44,h*.47,w*1.28,w*1.33,slate);
   skin(h*.47,h*.49,w*1.33,w,stone);
   skin(h-5,h-1,w*.97,w*1.29,slate);
   skin(h-1,h+2,w*1.31,w*1.31,stone);
   skin(h+2,h+w*1.58*pitch,w*1.35,w*.33,slate);
   skin(h+w*1.58*pitch,h+w*4.62*pitch,w*.33,.1,slate);
   skin(h+w*4.62*pitch,h+w*4.62*pitch+5,.62,.11,stone);
   for(let j=0;j<n;j++)for(let k=0;k<3;k++){
     const u=j+.5,b=h-9-k*(w*.77+5),d=w*.66;
     if(b<h*.52)continue;
     const L=(i,j)=>P(i,j,w*1.07);
     polygon('#160d15',L(u-.18,b-d),L(u+.18,b-d),L(u+.17,b),L(u,b+2),L(u-.17,b));
     if(sin(j*30+k*4+h)>.02)polygon('#fab153',L(u-.06,b-d+1),L(u+.05,b-d+1),L(u+.05,b-.5),L(u-.06,b-.5))
   }
 }
 for(let i=-5;i<=5;i++){
   tower(i*13,-26+cos(i)*11,5.4+sin(i*17),36+28*cos(i*7.71)-Math.abs(i)*3,1.3)
 }
 tower(0,-4,13.6,91,1.03,12);
 for(const side of [-1,1]){
   tower(side*13,-2,4.4,96,1.93);
   tower(side*25,7,8.1,73,1.22);
   tower(side*42,19,7,52,1.58);
   tower(side*58,14,6,34,1.1);
   tower(side*6,15,6,61,1.31);
   for(let i=0;i<4;i++){
     const a=17+i*12,h=44-i*6;
     for(let j=0;j<2;j++){
       const v=13+j*14;
       polygon(j?'#49252d':'#361c29',[side*a,h+12,v],[side*(a+11),h-8,v],[side*(a+11),h-22,v],[side*a,h+6,v])
     }
   }
 }
 for(let i=-4;i<=4;i++)tower(i*11,28,6.5,24+8*cos(i*1.56),.71);
 raster(g,pieces,x,y,s,flip)
}

