// The soundscape of the keep. Everything here is synthesized at play time:
// a generative score in D minor, a bed of wind and embers, and the effects.
// No samples and no network. One limiter guards the output.
const KEY='king-ddd.sound';
export const prefs={music:.7,sfx:.8,muted:false};
try{Object.assign(prefs,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch{}
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs))}catch{}};

const {random,min,max,floor}=Math;
const rnd=(a=1,b)=>b===undefined?random()*a:a+random()*(b-a);
const pick=a=>a[floor(random()*a.length)];
const clamp=(v,a=-1,b=1)=>min(b,max(a,v));
const hz=m=>440*2**((m-69)/12);

let ctx,live=false,out,verb,tone,noise;
const B={};        // input lanes: near, far, amb, music
const vols=[];     // [gain node, preference key, scale]
const S={scene:'',layer:null,bar:0,cycle:0,next:0,pressure:0,active:false,paused:false,muffled:false,ambAt:0,gust:0,events:{}};

// ------------------------------------------------------------------ graph
function build(c){
  ctx=c;
  out=ctx.createGain();
  const guard=ctx.createDynamicsCompressor();
  guard.threshold.value=-10;guard.knee.value=8;guard.ratio.value=14;guard.attack.value=.004;guard.release.value=.22;
  out.connect(guard);guard.connect(ctx.destination);
  noise=ctx.createBuffer(1,floor(ctx.sampleRate*2.5),ctx.sampleRate);
  const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=random()*2-1;
  verb=ctx.createConvolver();verb.buffer=hall(3.6);
  const wet=ctx.createGain();wet.gain.value=.85;verb.connect(wet);wet.connect(out);
  const lane=(kind,scale,sendAmount)=>{
    const input=ctx.createGain(),vol=ctx.createGain(),send=ctx.createGain();
    vol.gain.value=prefs[kind]*scale;send.gain.value=sendAmount;
    input.connect(vol);vol.connect(out);vol.connect(send);send.connect(verb);
    vols.push([vol,kind,scale]);return input
  };
  B.near=lane('sfx',1,.14);B.far=lane('sfx',1,.8);B.amb=lane('sfx',.8,.3);B.music=lane('music',.45,.4);
  tone=ctx.createBiquadFilter();tone.type='lowpass';tone.frequency.value=16000;tone.Q.value=.4;tone.connect(B.music);
  // A pedal on D that never stops, and two bands of wind.
  const drone=S.drone=ctx.createGain(),lp=ctx.createBiquadFilter();
  drone.gain.value=0;lp.type='lowpass';lp.frequency.value=190;lp.Q.value=2.2;
  for(const [m,cents,type,level] of [[26,-7,'sawtooth',.5],[26,6,'sawtooth',.5],[38,3,'sawtooth',.2],[38,0,'sine',.45],[45,0,'sine',.12]]){
    const o=ctx.createOscillator(),a=ctx.createGain();
    o.type=type;o.frequency.value=hz(m);o.detune.value=cents;a.gain.value=level;o.connect(a);a.connect(lp);o.start()
  }
  const lfo=ctx.createOscillator(),depth=ctx.createGain();
  lfo.frequency.value=.06;depth.gain.value=60;lfo.connect(depth);depth.connect(lp.frequency);lfo.start();
  lp.connect(drone);drone.connect(tone);
  S.wind=[[250,1.5],[1250,.7]].map(([f,q])=>{
    const src=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),g=ctx.createGain();
    src.buffer=noise;src.loop=true;bp.type='bandpass';bp.frequency.value=f;bp.Q.value=q;g.gain.value=0;
    src.connect(bp);bp.connect(g);g.connect(B.amb);src.start();return {bp,g,f}
  })
}
// A stone hall: noise that darkens as it decays.
function hall(seconds){
  const n=floor(seconds*ctx.sampleRate),buffer=ctx.createBuffer(2,n,ctx.sampleRate);
  for(let ch=0;ch<2;ch++){
    const d=buffer.getChannelData(ch);let lp=0;
    for(let i=0;i<n;i++){
      const t=i/ctx.sampleRate;
      lp+=((random()*2-1)-lp)*(.6-.47*min(1,t/seconds*1.5));
      d[i]=t<.014?0:lp*Math.exp(-t*2)*(1+.7*Math.exp(-t*20))
    }
  }
  return buffer
}

// ------------------------------------------------------------------ voices
function shape(t,a,hold,d,peak){
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+a);
  g.gain.setTargetAtTime(0,t+a+hold,max(.003,d/4.5));
  return g
}
function swell(t,a,dur,release,peak){
  const g=ctx.createGain(),off=t+max(a,dur);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+a);
  g.gain.setValueAtTime(peak,off);g.gain.setTargetAtTime(0,off,release/3);
  return g
}
function send(node,dest,pan){
  if(pan){const p=ctx.createStereoPanner();p.pan.value=clamp(pan);node.connect(p);p.connect(dest)}
  else node.connect(dest)
}
function tone1(t,{f,to,glide,type='sine',a=.004,hold=0,d=.2,gain=.2,dest=B.near,pan=0,cents=0}){
  const o=ctx.createOscillator(),g=shape(t,a,hold,d,gain);
  o.type=type;o.frequency.setValueAtTime(f,t);o.detune.value=cents;
  if(to)o.frequency.exponentialRampToValueAtTime(to,t+(glide||a+hold+d));
  o.connect(g);send(g,dest,pan);o.start(t);o.stop(t+a+hold+d*1.7+.02)
}
function hiss(t,{type='bandpass',f=1000,to,q=1,a=.002,hold=0,d=.1,gain=.1,dest=B.near,pan=0}){
  const src=ctx.createBufferSource(),bq=ctx.createBiquadFilter(),g=shape(t,a,hold,d,gain);
  src.buffer=noise;src.loop=true;
  bq.type=type;bq.Q.value=q;bq.frequency.setValueAtTime(f,t);
  if(to)bq.frequency.exponentialRampToValueAtTime(to,t+a+hold+d);
  src.connect(bq);bq.connect(g);send(g,dest,pan);
  src.start(t,rnd(2));src.stop(t+a+hold+d*1.7+.02)
}
function saws(t,end,f,cents,into,bend){
  for(const c of cents){
    const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=f;o.detune.value=c;
    bend?.connect(o.detune);o.connect(into);o.start(t);o.stop(end)
  }
}
function vibrato(t,end,rate,cents,rise=.5){
  const lfo=ctx.createOscillator(),depth=ctx.createGain();
  lfo.frequency.value=rate;depth.gain.setValueAtTime(0,t);depth.gain.linearRampToValueAtTime(cents,t+rise);
  lfo.connect(depth);lfo.start(t);lfo.stop(end);return depth
}
function pluck(t,m,{gain=.1,pan=0,dest}){
  const f=hz(m),lp=ctx.createBiquadFilter(),g=shape(t,.003,0,1.5,gain);
  lp.type='lowpass';lp.Q.value=.8;lp.frequency.setValueAtTime(min(9000,f*9),t);lp.frequency.exponentialRampToValueAtTime(f*1.6,t+.5);
  for(const [mult,type,level] of [[1,'triangle',1],[2,'sine',.35],[3.01,'sine',.12],[1,'sawtooth',.16]]){
    const o=ctx.createOscillator(),a=ctx.createGain();
    o.type=type;o.frequency.value=f*mult;o.detune.value=rnd(-4,4);a.gain.value=level;
    o.connect(a);a.connect(lp);o.start(t);o.stop(t+2.7)
  }
  lp.connect(g);send(g,dest,pan);
  hiss(t,{f:f*4,q:1.5,d:.012,gain:gain*.45,dest,pan})
}
function flute(t,m,dur,{gain=.06,dest,pan=0}){
  const f=hz(m),end=t+dur+.6,g=swell(t,.13,dur-.1,.3,gain),bend=vibrato(t,end,rnd(4.8,5.4),9,.7);
  for(const [mult,type,level] of [[1,'sine',1],[2,'triangle',.15],[3,'sine',.05]]){
    const o=ctx.createOscillator(),a=ctx.createGain();
    o.type=type;o.frequency.value=f*mult;a.gain.value=level;bend.connect(o.detune);
    o.connect(a);a.connect(g);o.start(t);o.stop(end)
  }
  send(g,dest,pan);
  hiss(t,{f:f*2.4,q:1.1,a:.08,hold:max(0,dur-.25),d:.2,gain:gain*.1,dest,pan})
}
const VOWEL={a:[[700,5,1],[1150,6,.6],[2600,8,.2]],o:[[430,5,1],[820,6,.45],[2500,8,.1]]};
function choir(t,dur,notes,{gain=.08,dest,vowel='a',pan=0,attack=.9}){
  const mix=ctx.createGain(),end=t+dur+1.8,g=swell(t,attack,dur-.3,1.3,gain*5),bend=vibrato(t,end,4.7,7,1);
  mix.gain.value=1/notes.length;
  for(const m of notes)saws(t,end,hz(m),[-9+rnd(-3,3),8+rnd(-3,3)],mix,bend);
  for(const [f,q,level] of VOWEL[vowel]){
    const bp=ctx.createBiquadFilter(),a=ctx.createGain();
    bp.type='bandpass';bp.frequency.value=f;bp.Q.value=q;a.gain.value=level;mix.connect(bp);bp.connect(a);a.connect(g)
  }
  send(g,dest,pan)
}
function brass(t,m,dur,{gain=.1,dest,pan=0}){
  const f=hz(m),lp=ctx.createBiquadFilter(),g=swell(t,.05,dur,.26,gain);
  lp.type='lowpass';lp.Q.value=1.2;
  lp.frequency.setValueAtTime(f*1.5,t);lp.frequency.linearRampToValueAtTime(f*6,t+.09);lp.frequency.setTargetAtTime(f*3.2,t+.09,.25);
  saws(t,t+dur+.6,f,[-6,5],lp);lp.connect(g);send(g,dest,pan)
}
function horn(t,m,dur,{gain=.2,dest=B.far,pan=0}={}){
  const f=hz(m),lp=ctx.createBiquadFilter(),end=t+dur+1.2,g=swell(t,.2,dur,.75,gain),bend=vibrato(t,end,5,11,dur*.7);
  lp.type='lowpass';lp.Q.value=2;
  lp.frequency.setValueAtTime(f*1.2,t);lp.frequency.linearRampToValueAtTime(f*5,t+.35);lp.frequency.setTargetAtTime(f*2.6,t+.5,.6);
  for(const c of [-7,0,6]){
    const o=ctx.createOscillator();o.type='sawtooth';o.detune.value=c;bend.connect(o.detune);
    o.frequency.setValueAtTime(f*.93,t);o.frequency.exponentialRampToValueAtTime(f,t+.22);
    o.connect(lp);o.start(t);o.stop(end)
  }
  lp.connect(g);send(g,dest,pan)
}
function stab(t,m,{gain=.1,dest,pan=0}){
  const f=hz(m),lp=ctx.createBiquadFilter(),g=shape(t,.006,.03,.16,gain);
  lp.type='lowpass';lp.frequency.value=f*5;lp.Q.value=.7;
  saws(t,t+.4,f,[-8,7],lp);lp.connect(g);send(g,dest,pan)
}
function bass(t,m,dur,{gain=.2,dest}){
  const f=hz(m),lp=ctx.createBiquadFilter(),g=swell(t,.03,dur,.2,gain);
  lp.type='lowpass';lp.frequency.value=230;lp.Q.value=.8;
  saws(t,t+dur+.5,f,[-4,4],lp);
  const o=ctx.createOscillator();o.frequency.value=f;o.connect(lp);o.start(t);o.stop(t+dur+.5);
  lp.connect(g);g.connect(dest)
}
function drum(t,{f=58,gain=.6,d=.42,dest=B.near,pan=0}={}){
  tone1(t,{f:f*2.1,to:f,glide:.045,a:.002,d,gain,dest,pan});
  hiss(t,{type:'lowpass',f:520,a:.001,d:.05,gain:gain*.5,dest,pan});
  hiss(t,{f:f*3,q:1.2,a:.002,d:d*.5,gain:gain*.35,dest,pan})
}
function bell(t,m,{gain=.1,dest=B.far,pan=0}={}){
  const f=hz(m);
  for(const [r,level,d] of [[.5,.5,5],[1,1,4],[1.19,.55,3.2],[1.5,.3,2.6],[2,.5,2.2],[2.51,.22,1.6],[2.66,.18,1.4],[3.01,.2,1.1],[4.1,.1,.8]])
    tone1(t,{f:f*r,d,gain:gain*level,dest,pan});
  hiss(t,{f:f*6,q:2,d:.03,gain:gain*.6,dest,pan})
}
function clank(t,{gain=1,pan=0,dest=B.near}={}){
  const f=rnd(650,1400);
  for(const [r,level] of [[1,1],[1.58,.7],[2.37,.45],[3.4,.25]])
    tone1(t,{f:f*r,type:'square',a:.001,d:rnd(.05,.12),gain:.018*level*gain,dest,pan});
  hiss(t,{f:rnd(2500,4500),q:1.5,a:.001,d:.05,gain:.12*gain,dest,pan})
}
function sword(t,{gain=1,pan=0,dest=B.near}={}){
  const f=rnd(1500,2500);
  for(const [r,level,d] of [[1,1,.5],[1.47,.6,.4],[2.09,.7,.3],[2.56,.4,.22],[3.87,.3,.15],[5.2,.15,.1]])
    tone1(t,{f:f*r*rnd(.995,1.005),a:.001,d:d*rnd(.7,1.2),gain:.035*level*gain,dest,pan});
  hiss(t,{type:'highpass',f:3500,a:.001,d:.045,gain:.2*gain,dest,pan});
  tone1(t,{f:190,to:120,d:.07,gain:.1*gain,dest,pan});
  if(random()<.3)hiss(t+.03,{f:5200,to:2100,q:4,a:.01,d:.16,gain:.05*gain,dest,pan})
}
function shout(t,{gain=1,pan=0}={}){
  const f=rnd(105,165),mix=ctx.createGain(),g=shape(t,.03,.05,.3,.5*gain);
  const o=ctx.createOscillator();o.type='sawtooth';o.frequency.setValueAtTime(f*1.12,t);o.frequency.exponentialRampToValueAtTime(f*.85,t+.35);
  o.connect(mix);o.start(t);o.stop(t+.8);
  for(const [bf,q] of [[620,5],[1050,6]]){const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=bf;bp.Q.value=q;mix.connect(bp);bp.connect(g)}
  send(g,B.far,pan)
}

// ------------------------------------------------------------------ score
const E=.42;          // an eighth note of the vigil, six to the bar
const Q=.1442;        // a sixteenth on the field, sixteen to the bar
const BAR={title:E*6,arm:E*6,battle:Q*16},LEN={title:4,arm:16,battle:8};
const LUTE={Dm:[50,57,62,65],Bb:[46,53,58,62],Gm:[43,50,55,58],A:[45,52,57,61],As:[45,52,57,62],C:[48,55,60,64],DmA:[45,53,57,62]};
const TRIAD={Dm:[50,53,57],Bb:[50,53,58],Gm:[50,55,58],A:[49,52,57],As:[50,52,57],C:[48,52,55],DmA:[50,53,57]};
const VIGIL=['Dm','Dm','Bb','Bb','Gm','Gm','As','A','Dm','C','Bb','A','Gm','DmA','A','Dm'];
const AIR=[[[69,6]],[[65,3],[64,2],[65,1]],[[62,6]],[[62,3],[65,3]],[[67,4],[69,2]],[[70,3],[69,2],[67,1]],[[69,6]],[[64,4]],
  [[74,4],[72,2]],[[72,4],[70,2]],[[74,3],[70,3]],[[69,4],[73,2]],[[74,3],[70,2],[67,1]],[[65,3],[69,3]],[[64,4],[61,2]],[[62,6]]];
const HOST=['Dm','Dm','Bb','C','Dm','Dm','Gm','A'];
const ROOT={Dm:38,Bb:34,C:36,Gm:43,A:45};
const THIRD={Dm:3,Bb:4,C:4,Gm:3,A:4};
const THEME=[[[62,16]],[[62,8],[64,8]],[[65,12],[62,4]],[[64,16]],[[62,8],[65,8]],[[69,12],[67,4]],[[70,8],[69,4],[67,4]],[[69,16]]];
const SCORE={
  // The threshold: a choir in an empty hall and a bell.
  title(t,bar){
    const L=S.layer;
    choir(t,E*6.4,TRIAD[['Dm','Dm','Bb','Dm'][bar]],{gain:.1,dest:L,vowel:'o',attack:1.4});
    if(bar===0)bell(t+.02,38,{gain:.15,dest:L});
    if(bar===2)bell(t,50,{gain:.045,dest:L});
    if(bar%2)pluck(t+E*3,pick([62,65,69]),{gain:.06,dest:L,pan:rnd(-.3,.3)})
  },
  // The vigil: a lute in six-eight, a lament above it, voices in the second half.
  arm(t,bar,cycle){
    const L=S.layer,name=VIGIL[bar],tones=LUTE[name],cadence=bar===7||bar===15;
    if(bar===0)bell(t,38,{gain:.09,dest:L});
    (cadence?[0,1,2,3]:[0,1,2,3,2,1]).forEach((k,i)=>
      pluck(t+i*E+rnd(-.008,.012),tones[k],{gain:(i%3?.085:.13)*rnd(.8,1.1),pan:-.25+k*.13,dest:L}));
    if(cycle%3){
      let at=0;
      for(const [m,n] of AIR[bar]){flute(t+at*E,m,n*E*.96,{gain:.05,dest:L,pan:.15});at+=n}
    }
    if(bar>=8||cycle%2||S.pressure>.55)choir(t,E*6.3,TRIAD[name],{gain:.045+S.pressure*.04,dest:L,vowel:bar>=8?'a':'o'})
  },
  // The host: war drums, galloping strings and horns. The pressure drives it.
  battle(t,bar,cycle){
    const L=S.layer,name=HOST[bar],root=ROOT[name];
    const on=S.active&&!S.paused,I=on?.35+.65*S.pressure:0;
    choir(t,Q*17,TRIAD[name],{gain:on?.05+.04*I:.085,dest:L,vowel:on?'a':'o',attack:on?.5:1.2});
    if(!on){
      drum(t,{f:52,gain:.3,dest:L});drum(t+Q*3,{f:50,gain:.17,dest:L});
      if(bar%4===0)bell(t,38,{gain:.07,dest:L});
      if(bar%2)pluck(t+Q*8,pick(LUTE[name]),{gain:.06,dest:L});
      return
    }
    bass(t,root-12,Q*15.5,{gain:.16,dest:L});
    for(const s of [0,6,8,14])drum(t+s*Q,{f:58,gain:s%8?.3:.5,dest:L});
    if(I>.5)for(const s of [3,11])drum(t+s*Q,{f:96,gain:.26,d:.2,dest:L,pan:.3});
    if(I>.72)for(const s of [2,10,12])drum(t+s*Q,{f:74,gain:.2,d:.22,dest:L,pan:-.3});
    if(bar%4===3)for(let s=12;s<16;s++)drum(t+s*Q,{f:90-(s-12)*6,gain:.22+(s-12)*.1,d:.2,dest:L});
    if(I>.6)for(const s of [4,12]){tone1(t+s*Q,{f:2100,type:'triangle',d:.07,gain:.02,dest:L,pan:.4});hiss(t+s*Q,{type:'highpass',f:5000,d:.03,gain:.04,dest:L,pan:.4})}
    if(bar===0)hiss(t,{type:'highpass',f:4000,a:.005,d:1.6,gain:.04+.03*I,dest:L});
    for(let beat=0;beat<4;beat++){
      const m=root+(beat===2?7:beat===3&&bar%2?THIRD[name]+12:0);
      for(const [s,level] of [[0,1],[2,.6],[3,.75]])stab(t+(beat*4+s)*Q,m,{gain:(.06+.07*I)*level,dest:L,pan:-.2})
    }
    if(cycle%2||I>.8){
      let at=0;
      for(const [m,n] of THEME[bar]){
        brass(t+at*Q,m-12,n*Q*.94,{gain:.075+.05*I,dest:L,pan:.2});
        if(I>.8)brass(t+at*Q,m,n*Q*.94,{gain:.035,dest:L,pan:-.1});
        at+=n
      }
    }else if(bar%4===0){brass(t,root+12,Q*7,{gain:.085,dest:L});brass(t,root+19,Q*7,{gain:.06,dest:L})}
  }
};
const SCENE={title:{drone:.34,wind:[.055,.024],crackle:3},arm:{drone:.24,wind:[.035,.016],crackle:7},battle:{drone:.34,wind:[.06,.03],crackle:2}};

function enter(){
  const t=ctx.currentTime,old=S.layer;
  if(old){
    old.gain.cancelScheduledValues(t);old.gain.setTargetAtTime(0,t,.3);
    if(live)setTimeout(()=>old.disconnect(),4500)
  }
  const layer=S.layer=ctx.createGain();
  layer.gain.setValueAtTime(0,t);layer.gain.linearRampToValueAtTime(1,t+.45);layer.connect(tone);
  S.bar=0;S.cycle=0;S.next=t+.1;
  S.drone.gain.setTargetAtTime(SCENE[S.scene].drone,t,1.2);
  voice();pump()
}
// Muffle the score behind the workbook, and deaden it while time is suspended.
function voice(){
  if(ctx)tone.frequency.setTargetAtTime(S.muffled?650:S.paused&&S.scene==='battle'?480:16000,ctx.currentTime,.22)
}
const due=(k,t,a,b)=>{
  if(S.events[k]===undefined){S.events[k]=t+rnd(a,b)*.6;return false}
  if(t<S.events[k])return false;
  S.events[k]=t+rnd(a,b);return true
};
function pump(until){
  if(!ctx||!S.scene||!S.layer)return;
  const now=ctx.currentTime,horizon=until??now+.45;
  if(S.next<now)S.next=now+.06;
  while(S.next<horizon){
    SCORE[S.scene](S.next,S.bar,S.cycle);
    S.next+=BAR[S.scene];
    if(++S.bar>=LEN[S.scene]){S.bar=0;S.cycle++}
  }
  if(S.ambAt<now)S.ambAt=now+.02;
  const p=SCENE[S.scene],hush=S.muffled?.3:1;
  while(S.ambAt<horizon){
    const t=S.ambAt;S.ambAt+=.11;
    if(random()<p.crackle*.11*hush){
      const pops=random()<.2?floor(rnd(2,5)):1;
      for(let i=0;i<pops;i++)hiss(t+rnd(.1),{f:rnd(900,5200),q:rnd(2,7),a:.001,d:rnd(.004,.03),gain:rnd(.2,1)**2*.05,dest:B.amb,pan:rnd(-.8,.8)})
    }
    if(t>=S.gust){
      S.gust=t+rnd(2.5,6);
      S.wind.forEach((w,i)=>{
        w.g.gain.setTargetAtTime(p.wind[i]*rnd(.35,1.5)*hush,t,rnd(.8,2));
        w.bp.frequency.setTargetAtTime(w.f*rnd(.6,1.7),t,rnd(1,2.5))
      })
    }
    if(S.muffled)continue;
    if(S.scene!=='battle'&&due('crow',t,18,45))play('crow',t,{pan:rnd(-.7,.7)});
    if((S.scene==='battle'||S.pressure>.7)&&due('thunder',t,26,70))play('thunder',t,{gain:rnd(.4,.9)});
    if(S.scene==='battle'&&S.active&&!S.paused&&due('din',t,.2,.8/(.4+S.pressure))){
      const pan=rnd(-.9,.9);
      if(random()<.72)sword(t,{gain:rnd(.12,.4),pan,dest:B.far});else shout(t,{gain:rnd(.05,.13),pan})
    }
  }
}

// ------------------------------------------------------------------ effects
const FX={
  hover:t=>hiss(t,{f:3600,q:4,d:.018,gain:.03}),
  tick(t){hiss(t,{f:2400,q:2.5,d:.025,gain:.16});tone1(t,{f:rnd(540,620),to:360,d:.05,gain:.09,type:'triangle'})},
  select(t){tone1(t,{f:rnd(290,320),to:200,d:.1,gain:.2,type:'triangle'});hiss(t,{f:1600,q:2,d:.03,gain:.12})},
  toggle(t,{on=true}){FX.tick(t);tone1(t+.02,{f:on?1320:880,d:.18,gain:.05})},
  tab(t){hiss(t,{f:420,to:2600,q:1.1,a:.06,d:.22,gain:.13});tone1(t+.03,{f:196,to:147,d:.2,gain:.16,type:'triangle'})},
  open(t){
    tone1(t,{f:98,to:55,d:.3,gain:.38});hiss(t,{f:900,to:3200,q:.9,a:.03,d:.18,gain:.07});
    for(const [f,dt] of [[880,.03],[1320,.09]])tone1(t+dt,{f,d:.7,gain:.03,dest:B.far})
  },
  close(t){hiss(t,{f:2600,to:500,q:1,a:.01,d:.16,gain:.07});tone1(t+.03,{f:82,to:50,d:.2,gain:.26})},
  slide(t,{v=.5}){hiss(t,{f:1800+v*2600,q:7,d:.012,gain:.1});tone1(t,{f:900+v*900,d:.02,gain:.02,type:'square'})},
  ok(t){[[784,0],[1175,.08],[1568,.16]].forEach(([f,dt])=>tone1(t+dt,{f,d:.5,gain:.055,dest:B.far}))},
  error(t){for(const f of [110,116.5,155.6])tone1(t,{f,type:'sawtooth',d:.4,gain:.06});tone1(t,{f:70,to:40,d:.3,gain:.32})},
  remove(t){tone1(t,{f:210,to:88,d:.22,gain:.2,type:'triangle'});hiss(t,{f:1200,to:400,q:1.5,d:.14,gain:.08})},
  coin(t,{refund=false,n=4}){
    for(let i=0;i<n;i++){
      const k=refund?i:n-1-i,f=2100+k*330+rnd(-60,60),at=t+i*rnd(.045,.07),pan=rnd(-.3,.3);
      for(const [r,level] of [[1,1],[2.76,.5],[5.4,.25]])tone1(at,{f:f*r,type:r===1?'triangle':'sine',d:.22/r**.5,gain:.05*level,pan});
      hiss(at,{type:'highpass',f:6000,d:.012,gain:.05,pan})
    }
    if(refund)tone1(t+n*.06,{f:3136,d:.6,gain:.03,dest:B.far})
  },
  fall(t,{n=1,pan=0}){
    const k=min(1,.4+n/30);
    tone1(t,{f:120,to:36,d:.5,gain:.5*k,pan});
    hiss(t,{type:'lowpass',f:300,d:.25,gain:.4*k,pan});
    for(let i=min(9,2+floor(n/4));i--;)clank(t+.03+rnd(.35)*(1+k),{gain:rnd(.3,.8)*k,pan:pan+rnd(-.4,.4)});
    tone1(t+.05,{f:rnd(92,104),to:62,type:'sawtooth',a:.05,d:.6,gain:.05*k,dest:B.far,pan});
    if(n>12)hiss(t,{type:'lowpass',f:110,a:.05,d:1.4,gain:.5*k})
  },
  rise(t,{n=1,pan=0}){
    const k=min(1,.45+n/30);
    [50,57,62,65,69,76].forEach((m,i)=>tone1(t+i*.07,{f:hz(m+12),type:'triangle',d:1.3,gain:.045*k,dest:B.far,pan:pan+(i-2.5)*.1}));
    hiss(t,{type:'highpass',f:1200,to:7000,a:.5,d:.4,gain:.03*k,dest:B.far});
    choir(t,1.3,[62,69,74],{gain:.04*k,dest:B.far,attack:.5})
  },
  clash(t,{gain=1,pan=0}){sword(t,{gain,pan})},
  inspect(t){clank(t,{gain:.5});tone1(t+.04,{f:659,d:.4,gain:.04,dest:B.far})},
  equip(t){
    clank(t,{gain:.9});clank(t+.09,{gain:.6,pan:.2});
    hiss(t+.02,{f:520,to:300,q:8,a:.03,d:.16,gain:.14});tone1(t+.14,{f:150,to:90,d:.12,gain:.2})
  },
  horn(t){horn(t,38,2.2);horn(t+.5,45,1.8,{gain:.1,pan:.3})},
  march(t){
    FX.horn(t);
    let at=t+.15;
    for(let i=0;i<8;i++){drum(at,{f:60-i,gain:.3+i*.07,dest:B.far});at+=.3-i*.022}
  },
  wave(t){drum(t,{f:56,gain:.6,dest:B.far});drum(t+.17,{f:50,gain:.85,dest:B.far});horn(t+.05,50,.7,{gain:.07})},
  honor(t,{champion=false,steel=false}={}){
    // A short response to the victory theme. Keep the full cadence for
    // the end of a search, even if the player opens several reports.
    const root=steel?50:45;
    drum(t,{f:62,d:.42,gain:champion?.42:.19,dest:B.near});
    bell(t+.035,root+19,{gain:champion?.07:.034});
    if(champion){
      for(const [i,n] of [0,7,12,16].entries())
        brass(t+.06+i*.115,root+n,i===3?.94:.58,{gain:.047,dest:B.far,pan:(i-1.5)*.14});
      hiss(t+.33,{type:'highpass',f:4700,a:.06,d:.92,gain:.037,dest:B.far})
    }
  },
  victory(t){
    const steps=[[[50,57,62,65],0,.5],[[46,53,58,62],.6,.5],[[48,55,60,64],1.2,.5],[[50,57,62,66,69],1.8,2.6]];
    for(const [notes,at,dur] of steps){
      for(const m of notes)brass(t+at,m,dur,{gain:.055,dest:B.far,pan:(m-58)*.03});
      drum(t+at,{f:62,gain:.6,dest:B.far})
    }
    hiss(t+1.8,{type:'highpass',f:3800,a:.01,d:2.4,gain:.07,dest:B.far});
    bell(t+1.8,50,{gain:.12});choir(t+1.8,2.8,[62,66,69],{gain:.07,dest:B.far,attack:.4})
  },
  enter(t){
    drum(t,{f:48,gain:1,d:.9});drum(t+.02,{f:70,gain:.6,dest:B.far});
    tone1(t,{f:82,to:30,d:1.6,gain:.5});
    hiss(t,{type:'highpass',f:3000,a:.01,d:2.2,gain:.08,dest:B.far});
    horn(t+.1,38,2.6,{gain:.2});horn(t+.6,45,2.1,{gain:.11,pan:.3});
    choir(t+.15,3,[50,57,62,65],{gain:.1,dest:B.far,attack:.7})
  },
  decree(t){bell(t,50,{gain:.045});hiss(t,{f:1400,q:.8,a:.08,d:.5,gain:.022,dest:B.far})},
  quill(t){for(let i=0;i<5;i++)hiss(t+i*.05+rnd(.02),{f:rnd(2800,4200),q:3,a:.01,d:.035,gain:.05})},
  write(t){FX.quill(t);FX.ok(t+.25)},
  pause(t){tone1(t,{f:520,to:130,d:.5,gain:.09,type:'triangle',dest:B.far});hiss(t,{f:3000,to:300,q:1,d:.5,gain:.06})},
  resume(t){tone1(t,{f:130,to:520,d:.4,gain:.09,type:'triangle',dest:B.far});hiss(t,{f:300,to:3000,q:1,a:.3,d:.15,gain:.06})},
  reset(t){hiss(t,{f:300,to:4000,q:1,a:.35,d:.1,gain:.09});drum(t+.36,{f:54,gain:.7,dest:B.far})},
  thunder(t,{gain=.6}){
    hiss(t,{f:900,q:.5,a:.005,d:.14,gain:.12*gain,dest:B.far,pan:rnd(-.5,.5)});
    hiss(t+.05,{type:'lowpass',f:150,a:.06,d:3,gain:.55*gain,dest:B.far});
    hiss(t+.5,{type:'lowpass',f:70,a:.3,d:3.4,gain:.6*gain,dest:B.far})
  },
  crow(t,{pan=0}){
    for(let i=floor(rnd(2,4)),at=t;i--;at+=rnd(.24,.36)){
      const f=rnd(470,560);
      tone1(at,{f,to:f*.72,type:'sawtooth',a:.015,d:.16,gain:.016,dest:B.far,pan});
      tone1(at,{f:f*1.04,to:f*.7,type:'square',a:.015,d:.14,gain:.008,dest:B.far,pan});
      hiss(at,{f:1900,q:3,a:.01,d:.13,gain:.02,dest:B.far,pan})
    }
  }
};
const GAP={honor:450,hover:45,slide:26,clash:60,tick:25,select:30,fall:110,rise:110,coin:140,thunder:4000,decree:300};
const TRIM={hover:2.5,tick:2,select:1.3,toggle:2,tab:1.3,slide:2.5,ok:1.4,coin:2,rise:1.6,inspect:2.5,quill:3,write:1.6,pause:2,resume:2,
  crow:2,thunder:3,horn:.65,march:.5,wave:.65,victory:.65,enter:.6,reset:.6,decree:1.3,fall:1.1};
const last={};
// Each effect is balanced by one trim, applied to both lanes while it is scheduled.
function play(name,t,o={}){
  // `level` plays an effect further off (a wave heard from the armory).
  const fn=FX[name],k=(TRIM[name]??1)*(o.level??1);
  if(!fn)return;
  if(k===1)return fn(t,o);
  const {near,far}=B;
  for(const lane of ['near','far']){const g=ctx.createGain();g.gain.value=k;g.connect(B[lane]);B[lane]=g}
  try{fn(t,o)}finally{B.near=near;B.far=far}
}

// ------------------------------------------------------------------ interface
export const awake=()=>!!ctx&&!prefs.muted;
export function sfx(name,o={}){
  if(!ctx||prefs.muted||(live&&(ctx.state!=='running'||document.hidden)))return;
  if(live){
    const now=performance.now();
    if(now-(last[name]??-1e9)<(GAP[name]||0))return;
    last[name]=now
  }
  play(name,o.at??ctx.currentTime+.006,o)
}
export function scene(name){
  S.muffled=name==='sheet';
  if(name!=='sheet'&&S.scene!==name){S.scene=name;if(ctx)enter()}
  voice()
}
export function mood(m){
  const was=S.active&&!S.paused;
  Object.assign(S,m);
  if(!ctx)return;
  voice();
  if(was!==(S.active&&!S.paused)&&S.scene==='battle')enter()
}
export function setVolume(kind,v){
  prefs[kind]=clamp(v,0,1);keep();
  if(ctx)for(const [node,k,scale] of vols)if(k===kind)node.gain.setTargetAtTime(prefs[kind]*scale,ctx.currentTime,.03)
}
// Browsers allow sound only after a gesture. Call this from a click or a key.
export async function unlock(){
  if(prefs.muted)return false;
  if(!ctx){
    build(new AudioContext({latencyHint:'interactive'}));live=true;
    setInterval(()=>{if(ctx.state==='running'&&!prefs.muted)pump()},110);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)ctx.suspend();else if(!prefs.muted)ctx.resume()
    })
  }
  await ctx.resume().catch(()=>{});
  out.gain.cancelScheduledValues(ctx.currentTime);out.gain.setTargetAtTime(1,ctx.currentTime,.08);
  if(S.scene)enter();
  return true
}
export function setMuted(value){
  prefs.muted=value;keep();
  if(!value)return unlock();
  if(ctx){
    out.gain.setTargetAtTime(0,ctx.currentTime,.05);
    setTimeout(()=>{if(prefs.muted)ctx.suspend()},350)
  }
}
// For checks: build on an OfflineAudioContext and schedule ahead by hand.
export function rehearse(offline,until){
  if(offline){build(offline);out.gain.value=1}
  if(until){if(!S.layer&&S.scene)enter();pump(until)}
}
