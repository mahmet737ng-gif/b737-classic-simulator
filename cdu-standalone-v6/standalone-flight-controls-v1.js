/* Local training-only route replay. No Unified or real aircraft control outputs. */
(function(w,make){
 'use strict';const api=make();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(w){
  const mount=()=>api.mount(w,typeof state==='object'?state:null,typeof core==='object'?core:null);
  if(w.document.readyState==='loading')w.document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
 }
})(typeof window==='undefined'?null:window,function(){
 'use strict';
 const R=3440.065,D=Math.PI/180,GS=250,RATES=[1,2,4,8,16,32];
 const norm=n=>(n%360+360)%360,valid=p=>!!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&(p.lat!==0||p.lon!==0);
 const fix=p=>valid(p)&&/^[A-Z0-9._-]{1,24}$/.test(p.ident||'')?{ident:p.ident,lat:p.lat,lon:p.lon}:null;
 function arc(a,b){
  const x=a.lat*D,y=b.lat*D,l=(b.lon-a.lon)*D,z=Math.min(1,Math.max(0,Math.sin((y-x)/2)**2+Math.cos(x)*Math.cos(y)*Math.sin(l/2)**2));
  return {nm:2*R*Math.atan2(Math.sqrt(z),Math.sqrt(1-z)),track:norm(Math.atan2(Math.sin(l)*Math.cos(y),Math.cos(x)*Math.sin(y)-Math.sin(x)*Math.cos(y)*Math.cos(l))/D)};
 }
 function advance(a,track,nm){
  const x=a.lat*D,l=a.lon*D,b=track*D,t=nm/R,y=Math.asin(Math.sin(x)*Math.cos(t)+Math.cos(x)*Math.sin(t)*Math.cos(b));
  return {lat:y/D,lon:norm((l+Math.atan2(Math.sin(b)*Math.sin(t)*Math.cos(x),Math.cos(t)-Math.sin(x)*Math.sin(y)))/D+180)-180};
 }
 function route(s,compile,source){
  if(s?.routeActivated!==true||!s.active?.DEST)return null;
  const a=s.active,ev=s.activeNavFixEvidence||{},origin=a.ORIGIN||'',dest=a.DEST;
  let plan=null;try{if(compile&&source?.connected===true)plan=compile(s,source);}catch{return null;}
  let start=null,legs=[];
  if(plan){start=plan.originPoint;legs=plan.legs;}
  else if(!source?.active?.directTo&&!Object.keys(source?.active?.selections||{}).length){
   // Without qualified model data, only existing CDU-verified ACT fix evidence qualifies, and only DCT.
   const match=k=>ev[k]?.ident===a[k]?fix(ev[k]):null;start=match('ORIGIN');
   for(const i of Object.keys(a).map(k=>/^TO(\d+)$/.exec(k)?.[1]).filter(Boolean).map(Number).sort((a,b)=>a-b)){
    const f=match('TO'+i);legs.push(f&&(!a['VIA'+i]||['DIRECT','DCT'].includes(a['VIA'+i]))?{...f,type:'FIX'}:{type:'GAP'});
   }
   if(!legs.length)return null;
   const end=match('DEST');if(end&&legs.at(-1)?.ident!==end.ident)legs.push({...end,type:'FIX'});
  }else return null;
  if(!Array.isArray(legs)||legs.length===0||legs.length>350)return null;
  const rows=[];let previous=valid(start)?{...start,ident:start.ident||origin}:null;
  for(const [index,l] of legs.entries()){
   const target=l.type==='FIX'?fix(l):null;
   if(!target){rows.push({index,gap:true});previous=null;continue;}
   if(l.directTo===true)previous=valid(plan?.executedDirectFrom)?{...plan.executedDirectFrom}:null;
   if(previous&&arc(previous,target).nm<.001&&!l.hold){previous=target;continue;}
   const q=previous?arc(previous,target):null,usable=!!q&&q.nm>.001&&q.nm<Math.PI*R-1;
   rows.push({index,target,from:usable?previous:null,nm:usable?q.nm:null,track:usable?q.track:null,hold:l.hold!=null,terminal:l.terminal===true});
   previous=target;if(l.terminal===true)break;
  }
  if(!rows.some(x=>x.target))return null;
  const revision=s.routeRevision??0;
  return {origin,dest,revision,rows,key:JSON.stringify([origin,dest,revision,rows.map(r=>[r.target?.ident,r.target?.lat,r.target?.lon,r.from?.lat,r.from?.lon,r.hold,r.terminal])])};
 }
 function jump(r,i,n){
  const leg=r?.rows[i];if(![2,5].includes(n)||!leg?.from||leg.nm+1e-8<n)return null;
  return {i,nm:Math.max(0,leg.nm-n),elapsed:0,last:null,status:'PAUSED'};
 }
 function begin(r){
  const first=r?.rows[0],second=r?.rows[1],idx=first?.from?0:!first?.gap&&!first?.hold&&first?.target&&second?.from&&arc(first.target,second.from).nm<.005?1:null;
  return idx===null?null:{i:idx,nm:0,elapsed:0,last:null,status:'RUNNING'};
 }
 function tick(r,c,seconds){
  if(c?.status!=='RUNNING'||!Number.isFinite(seconds)||seconds<=0)return c;
  c={...c};let left=seconds;const rate=GS/3600;
  while(left>0&&c.status==='RUNNING'){
   const leg=r.rows[c.i];if(!leg?.from){c.status='BLOCKED';break;}
   const travel=Math.min(left,Math.max(0,leg.nm-c.nm)/rate);c.nm+=travel*rate;c.elapsed+=travel;left-=travel;
   if(leg.nm-c.nm>1e-8)break;
   c.last=leg.target;c.nm=leg.nm;
   if(leg.hold){c.status='HOLD';break;}
   if(leg.terminal||c.i+1===r.rows.length){c.status='COMPLETE';break;}
   if(!r.rows[c.i+1]?.from){c.status='BLOCKED';break;}
   c.i++;c.nm=0;
  }
  return c;
 }
 function position(r,c){
  const leg=r?.rows[c?.i];if(!leg?.from)return null;
  if(leg.nm-c.nm<1e-8)return {point:leg.target,track:leg.track,left:0};
  const point=advance(leg.from,leg.track,c.nm);return {point,track:arc(point,leg.target).track,left:Math.max(0,leg.nm-c.nm)};
 }
 function mount(w,s,core){
  const d=w.document,host=d.getElementById('standalone-flight-controls'),display=w.B737StandaloneUnifiedDisplayV1;
  if(!host||!s||!core||!display?.ready()||host.dataset.ready==='yes')return null;
  host.dataset.ready='yes';host.setAttribute('aria-label','Standalone flight controls');
  host.innerHTML='<div class="sfr-main"><strong>ROUTE REPLAY</strong><button type="button" data-action="start" disabled>Start Flight</button><button type="button" data-action="pause" disabled>Pause</button><label>Sim Rate <select data-rate aria-label="Simulation rate">'+RATES.map(n=>'<option value="'+n+'">'+n+'×</option>').join('')+'</select></label><button type="button" data-action="jump" aria-expanded="false" disabled>Jump</button></div><div data-picker hidden><label>Executed waypoint <select data-waypoint aria-label="Executed waypoint"></select></label><button type="button" data-offset="2">2 NM Before</button><button type="button" data-offset="5">5 NM Before</button></div><output data-replay-status aria-live="off">Execute a route with verified waypoints.</output>';
  const find=q=>host.querySelector(q),btn=k=>find('[data-action="'+k+'"]'),output=find('[data-replay-status]'),picker=find('[data-picker]'),way=find('[data-waypoint]'),rate=find('[data-rate]');
  let r=null,c=null,oldInputs=null,owned=null,raf=0,stamp=null,lastPaint=0,lastCDU=0,srcToken=null;
  const text=x=>{if(output.textContent!==x)output.textContent=x;};
  const holdMessages={HOLD:'Stopped at published hold. Holding is not simulated.',BLOCKED:'Stopped before an unresolved or unsupported route leg.',COMPLETE:'Route replay complete.'};
  function publish(){
   if(!c||!r)return;
   if(s.fmcPageInputs!==owned)oldInputs=s.fmcPageInputs;
   const leg=r.rows[c.i],active=['RUNNING','PAUSED'].includes(c.status),p=position(r,c),next=r.rows[c.i+1];
   const record=active&&p?{...leg.target,index:leg.index,distanceNm:p.left,courseTrueDeg:p.track}:null;
   const following=record&&next?.from?{...next.target,index:next.index,distanceNm:p.left+next.nm,courseTrueDeg:next.track}:null;
   const toEnd=r.rows.slice(c.i).every(x=>x.from&&!x.hold)&&r.rows.at(-1)?.target.ident===r.dest&&record;
   const destination=toEnd?{ident:r.dest,distanceNm:p.left+r.rows.slice(c.i+1).reduce((a,x)=>a+x.nm,0)}:null;
   const remainingLegs=r.rows.slice(c.i).map(x=>x.target?{...x.target,index:x.index,type:'FIX'}:{index:x.index,type:'GAP',gap:true});
   const sequence={origin:r.origin,dest:r.dest,routeRevision:r.revision,activeIndex:leg.index,activeIdent:record?.ident??null,activePoint:record?leg.target:null,lastPassed:c.last,ended:c.status==='COMPLETE',blocked:['BLOCKED','HOLD'].includes(c.status),remainingLegs};
   owned={...oldInputs,routeMatches:true,sequence,progressEstimate:{active:record,next:following},guidance:{...oldInputs?.guidance,routeProgress:{origin:r.origin,dest:r.dest,routeRevision:r.revision,active:record,next:following,destination,complete:!!toEnd}}};
   s.fmcPageInputs=owned;
  }
  function invalidate(){
   if(raf)w.cancelAnimationFrame(raf);raf=0;stamp=null;c=null;
   if(s.fmcPageInputs===owned&&owned){if(oldInputs===undefined)delete s.fmcPageInputs;else s.fmcPageInputs=oldInputs;}
   display.update(null);
   owned=null;oldInputs=null;
  }
  function controls(){
   const first=begin(r);
   btn('start').disabled=!first||c?.status==='RUNNING';btn('pause').disabled=!['RUNNING','PAUSED'].includes(c?.status);
   btn('pause').textContent=c?.status==='PAUSED'?'Resume':'Pause';btn('jump').disabled=!r?.rows.some(x=>x.target);
   const leg=way.value===''?null:r?.rows[Number(way.value)];
   for(const node of host.querySelectorAll('[data-offset]'))node.disabled=!leg?.from||leg.nm+1e-8<Number(node.dataset.offset);
   if(!r)text('Execute a route with verified waypoints.');
   else if(!c)text(!first?'Select and execute a departure runway, or Jump to a later verified leg.':first.i?'Ready · Start at first verified waypoint · 250 kt simulated.':'Ready · Training route replay at 250 kt simulated.');
   else if(holdMessages[c.status])text(holdMessages[c.status]);
   else {const q=position(r,c);text(c.status+' · '+r.rows[c.i].target.ident+' · '+q.left.toFixed(1)+' NM · '+rate.value+'×');}
  }
  function check(force=false){
   const source=w.B737CduSgRouteV1?.snapshot?.(),token=JSON.stringify([s.routeActivated,s.routeRevision,s.active?.ORIGIN,s.active?.DEST,source?.connected,source?.activeRevision??source?.revision,Object.keys(s.activeNavFixEvidence||{}).length]);
   if(!force&&token===srcToken)return;
   srcToken=token;const q=route(s,w.B737FmcTrainingGuidanceV1?.compile,source);
   if(q?.key!==r?.key){
    invalidate();r=q;picker.hidden=true;btn('jump').setAttribute('aria-expanded','false');
    way.replaceChildren();let ix=-1;r?.rows.forEach((v,i)=>{if(!v.target)return;
     const opt=d.createElement('option');opt.value=String(i);opt.textContent=v.target.ident+' · Leg '+(v.index+1)+(!v.from?' (inbound unavailable)':'');way.appendChild(opt);
     if(ix<0&&v.from&&v.nm>=2)ix=i;
    });if(ix>=0)way.value=String(ix);
   }
   controls();showDisplay();
  }
  function showDisplay(){
   display.update(r?{rows:r.rows,index:c?.i??null,position:c?position(r,c):null}:null);
   if(c&&(c.status==='RUNNING'||c.status==='PAUSED'))host.dataset.replay='active';
   else delete host.dataset.replay;
  }
  function paint(full){publish();controls();showDisplay();if(full)w.updateStage5View?.();}
  function frame(now){
   raf=0;check();if(c?.status!=='RUNNING')return;
   if(stamp===null)stamp=now;
   const dt=Math.max(0,now-stamp);stamp=now;const prior=c.i;
   c=tick(r,c,Math.min(dt,250)*Number(rate.value)/1000);
   if(now-lastPaint>=90||c.status!=='RUNNING'||c.i!==prior){const full=c.i!==prior||c.status!=='RUNNING'||(s.page==='PROG'&&now-lastCDU>=900);if(full)lastCDU=now;paint(full);lastPaint=now;}
   if(c.status==='RUNNING')raf=w.requestAnimationFrame(frame);
  }
  function run(){stamp=null;if(!raf)raf=w.requestAnimationFrame(frame);}
  host.addEventListener('keydown',e=>e.stopPropagation());
  host.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;check(true);
   if(b.dataset.action==='start'){c=begin(r);if(c){run();paint(true);}}
   else if(b.dataset.action==='pause'&&c){if(c.status==='RUNNING'){c.status='PAUSED';if(raf)w.cancelAnimationFrame(raf);raf=0;}else if(c.status==='PAUSED'){c.status='RUNNING';run();}paint(true);}
   else if(b.dataset.action==='jump'){picker.hidden=!picker.hidden;b.setAttribute('aria-expanded',String(!picker.hidden));if(!picker.hidden)way.focus();}
   else if(b.dataset.offset){const q=jump(r,way.value===''?-1:Number(way.value),Number(b.dataset.offset));if(q){if(raf)w.cancelAnimationFrame(raf);raf=0;stamp=null;c=q;picker.hidden=true;btn('jump').setAttribute('aria-expanded','false');btn('jump').focus();paint(true);}}
  });
  way.addEventListener('change',controls);rate.addEventListener('change',()=>{stamp=null;controls();});
  d.addEventListener('visibilitychange',()=>{stamp=null;});
  w.setInterval(()=>{const had=c;check();if(had&&!c)w.updateStage5View?.();},300);check(true);
  return true;
 }
 return Object.freeze({route,arc,advance,jump,begin,tick,position,mount});
});
