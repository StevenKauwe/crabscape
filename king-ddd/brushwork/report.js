import {campaignMap} from './campaign-map.js';
import {h,bus} from './util.js';
import {outputs} from './model.js';
import {outcomeName,unit,goal,readCheck,requestCheck,retest} from './assessment.js?v=concord';

const value=x=>Number.isFinite(x)?x.toLocaleString('en-US',{maximumSignificantDigits:4}):'—';
const pct=x=>(100*x).toFixed(1)+'%';
function gain(r){
  const n=r.classified?(r.metric-r.base)*100:r.base?(1-r.metric/r.base)*100:null;
  if(n===null)return {tone:r.metric?'loss':'same',text:'Baseline error is zero'};
  if(Math.abs(n)<.05)return {tone:'same',text:'Even with baseline'};
  return {tone:n>0?'win':'loss',text:Math.abs(n).toFixed(1)+(r.classified?' pt '+(n>0?'higher':'lower')+' accuracy':'% '+(n>0?'less':'more')+' error')};
}
function classView(r){
  return h('section.chartPanel.classPanel',h('h3','Recall by class'),
    h('p','Correct predictions out of actual cases'),
    h('table.scoreTable',{'aria-label':'Per-class recall on held-out rows'},
      h('thead',h('tr',['Class','Correct / actual','Predicted'].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',r.classes.map(c=>h('tr',h('th',{scope:'row'},c.label),
        h('td',c.seen?[h('div.recall',h('i',{style:{width:100*c.correct/c.seen+'%'}})),c.correct+' / '+c.seen+' · '+pct(c.correct/c.seen)]:'No cases'),
        h('td',c.called))))));
}
function ledger(r){
  const titles=r.classified?['Actual','Forecast']:['Actual','Forecast','Residual'];
  const number=x=>Number.isFinite(x)?String(Number(x.toPrecision(8))):'—';
  return h('details.scoreDetail',h('summary',{tabIndex:0},'Held-out values · '+r.held+' rows'),
    h('div.ledgerScroll',{tabIndex:0,role:'region','aria-label':'Held-out observations'},
      h('table.scoreTable',{'aria-label':'Actual and forecast values on test rows'},
        h('thead',h('tr',titles.map(t=>h('th',{scope:'col'},t)))),
        h('tbody',r.points.map(p=>h('tr',(r.classified?[p.actual,p.predicted]:
          [p.actual,p.predicted,p.actual-p.predicted].map(number)).map(x=>h('td',x))))))));
}
function verdict(r){
  const g=gain(r),change=r.classified?r.metric-r.base:r.base-r.metric;
  const gap=r.classified?Math.abs(change):r.base?Math.abs(change)/r.base:Math.abs(change)?1:0;
  const close=gap<.02;
  const title=gap===0?'Matches the baseline':
    close?'Close to the baseline':change>0?'Beats the baseline':'Trails the baseline';
  return {title,tone:close?'same':change>0?'win':'loss',detail:g.text};
}
function metrics(o,r){
  const g=verdict(r),as=r.classified?pct:value;
  const high=Math.max(r.metric,r.base);
  const score=(name,n,cls)=>h('div.measureScore.'+cls,h('span',name),h('strong',as(n)),
    h('div.scoreTrack',{'aria-hidden':'true'},h('i',{style:{width:(r.classified?100*n:high?100*n/high:0)+'%'}})));
  return h('div.measureReadout',
    h('div.splitLine',h('b',r.classified?'Held-out accuracy':'Held-out error'),h('span',r.held+' test · '+r.train+' training')),
    h('div.unitLabel',r.classified?'Correct predictions · Higher is better':[h('span.metricTerm','Mean absolute error · '),unit(o)+' · Lower is better']),
    h('div.dualScore',score('Model',r.metric,'testScore'),score(r.classified?'Majority baseline':'Median baseline',r.base,'baseScore')),
    h('div.fitVerdict.'+g.tone,h('strong',g.title),h('span',g.detail)),
    r.held<16?h('small.fitCaution','Small test set. A few rows can reverse this result.'):null,
    r.classified?h('p.classRecord',r.correct+' of '+r.held+' correct. The baseline always predicts “'+r.naive+'”.'):null);
}
function details(o,r){
  return h('section.fitSummary',
    h('div.fitPair',metrics(o,r),r.classified?classView(r):campaignMap(o,r)),
    r.missing?h('div.fitCaution',r.missing+' unlabeled rows omitted.'):null,
    ledger(r),
    h('details.scoreDetail',h('summary',{tabIndex:0},r.classified?'How the test works':'Prediction range & test method'),
      r.classified?null:h('p.coverage',r.coverage==null?'Prediction ranges unavailable.':
        r.inside+' of '+r.held+' test values fell in the model’s 90% range ('+pct(r.coverage)+' coverage).'),
      h('p','A separate BrowserTabICL model trains on the remaining labels after a fixed random split of up to 20% (200 test rows maximum). The battle still uses all labeled rows.'),
      h('p',r.classified?'Accuracy counts the most likely class. The baseline uses the training majority. Each class keeps at least one training row. Classes without test cases have no recall estimate.':
        'Mean absolute error averages the distance between actual values and their forecast medians. The baseline always predicts the training median of '+value(r.naive)+' '+unit(o)+'. The range runs from the predicted 5th to 95th percentile.'),
      h('p','One split is an estimate. Related rows or time trends can make this optimistic. Gaps under '+(r.classified?'2 percentage points':'2% of baseline error')+' are labeled close. This is a display rule.'+(r.classified?'':' Pins can overlap. Step through them or open the table for every row.'))));
}
export function showReport(modal,{back,knight,outcome}={}){
  const outs=outputs();
  let active=[outcome,goal(),...outs].find(o=>outs.includes(o));
  const pane=h('div.assayPage',{'aria-live':'polite','aria-relevant':'additions'});
  const body=h('div.assayBody');
  const returnTo=back?h('button.btn.backToPlan',{on:{click:back}},'Knight '+knight):null;
  const run=h('button.btn.runCheck',{on:{click:()=>{for(const o of new Set([active,...outs]))retest(o)}}},'Retest all');
  const m=modal({role:'modelResults',gem:'◎',kicker:'The Oracle · Field test',title:'Model performance',body,
    reggie:'oracle',instant:false,foot:[returnTo,run]});
  const menu=h('select.inp.outcomeMenu',{'aria-label':'Model outcome',on:{change:e=>choose(outs[+e.target.value])}},
    outs.map((o,i)=>h('option',{value:i},outcomeName(o))));
  const tiles=outs.map(o=>h('button.outcomeTile',{on:{click:()=>choose(o)}},h('b',outcomeName(o)),h('span')));
  const stack=h('div.outcomeStrip',{role:'group','aria-label':'Model outcome'},tiles);
  if(active)body.append(h('label.outcomePicker','Outcome',menu),stack,pane);
  else body.append(h('p.fitNotice','Choose an outcome in Column roles to test its predictions.'));
  function draw(changed){
    if(!m.box.isConnected)return;
    if(!active){run.disabled=true;return}
    tiles.forEach((tile,i)=>{
      const check=readCheck(outs[i]);
      tile.setAttribute('aria-pressed',String(outs[i]===active));
      const summary=check?.result?verdict(check.result).title:check?.error?'Unavailable':check?.busy?'Testing…':'Waiting';
      tile.lastChild.textContent=summary;
      tile.title=outcomeName(outs[i])+' · '+summary;
    });
    run.disabled=outs.some(o=>readCheck(o)?.busy);
    if(changed&&changed!==active)return;
    const check=readCheck(active);
    menu.value=String(outs.indexOf(active));
    pane.replaceChildren(check?.result?details(active,check.result):
      h('div.fitNotice',{role:'status'},h('h3',outcomeName(active)),h('p',check?.error||'Fitting a separate model and checking unseen rows…')));
  }
  function choose(o){
    active=o;
    draw();
    requestCheck(o);
  }
  const off=bus.on('report',changed=>changed?draw(changed):m.close());
  const obs=new MutationObserver(()=>{if(!m.box.isConnected){off();obs.disconnect()}});
  obs.observe(document.body,{childList:true});
  draw();
  if(active)for(const out of new Set([active,...outs.slice(0,4)]))requestCheck(out);
}
