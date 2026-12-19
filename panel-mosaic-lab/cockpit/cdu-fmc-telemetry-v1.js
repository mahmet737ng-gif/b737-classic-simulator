/* Additive read-only Chapter 11 network export from existing locked v6 CDU.
 * No changes to key map, panel bitmap, owner fonts, IRS logic or FMC transactions.
 */
(function(){
 'use strict';
 const seat=new URLSearchParams(location.search).get('seat');
 if(!['CAPT','FO'].includes(seat)||parent===window||typeof state==='undefined'||typeof update!=='function')return;
 const original=update;let queued=false,feed='UNKNOWN',pendingPowerEvidence=true;
 let avionicsFrame=0,lastInputs='',lastSequenceKey='',lastRouteKey='',lastRenderAt=0,renderTimer=0;
 // The one FMC projection owns all predictions, position, system-derived
 // values, route sequence, fuel and alerts. No second CDU-local solver.
 const performancePages=new Set(['IDENT','POS_INIT','POS_REF','POS_SHIFT','RTE','FLIGHT_PLAN','ACTIVATE','LEGS','DEP_ARR','DEPARR','PROG','PROG2','PERF_INIT','PERF_LIMITS','N1_LIMIT','TAKEOFF','CLB','CRZ','CRZ_LRC','ENG_OUT','DES','DES_FORECAST','APP_REF','RTE_DATA','FIX','HOLD','MENU','MAINT','ACARS']);
 let warningSignature='',announced=new Set();
 const managedWarnings=new Set(['CHECK FMC FUEL QUANTITY','INSUFFICIENT FUEL','USING RSV FUEL','UNABLE RTA','UNABLE REQD NAV PERF-RNP','VNAV INVALID - PERF','INVALID MOD PLAN','INVALID INACTIVE PLAN']);
 function displayWarnings(warnings){
  warnings=warnings.filter(x=>managedWarnings.has(x));
  const signature=warnings.join('|');let changed=false;
  if(signature!==warningSignature){
   if(managedWarnings.has(state.message)&&!warnings.includes(state.message)){state.message='';changed=true;}
   announced=new Set([...announced].filter(w=>warnings.includes(w)));warningSignature=signature;
  }
  const warning=warnings.find(w=>!announced.has(w));
  if(warning&&!state.message&&!state.scratch){state.message=warning;announced.add(warning);changed=true;}
  return changed;
 }
 function receiveAvionics(){
  avionicsFrame=0;
  const network=parent.B737UnifiedAvionicsNetworkV1;
  const ground=network?.getSignal('aircraft.airground');
  state.fmcOnGroundVerified=ground?.quality==='VALID'&&typeof ground.value?.onGround==='boolean'?ground.value.onGround:null;
  const refCleared=core.onAirGround?.(state,state.fmcOnGroundVerified)===true;
  const data=network?.getSignalView?.('fmc.computed')??network?.getSignal('fmc.computed');
  const next=feed==='ABSENT'?{}:parent.B737AvionicsFmcComputerV1?.pageInputs?.(data,state)??{};
  const crewNavCleared=window.B737FmcUserNavV1?.finish(state,next.flightPhase,state.fmcOnGroundVerified)===true;
  const shiftCleared=state.fmcOnGroundVerified===true&&!!(state.posShiftDraft||state.posShiftApplied);
  if(shiftCleared){delete state.posShiftDraft;delete state.posShiftApplied;}
  if(crewNavCleared||shiftCleared)update();
  const seq=next.sequence,seqKey=JSON.stringify([seq?.planKey,seq?.activeIndex,seq?.lastPassed?.ataMs]);
  const sequenced=seqKey!==lastSequenceKey;lastSequenceKey=seqKey;
  // Only advancement of ACT LEGS scrolls that CDU; never change the other
  // seat's current page, scratchpad, or any of its pending entries.
  if(sequenced&&seq&&state.page==='LEGS'&&state.routeActivated&&!window.CDU_CH11_ROUTE_PAGES?.modified?.(state))state.subpage=1;
  if(next.guidance?.holdExited&&state.page==='HOLD'){core.choose(state,pages,'LEGS');state.subpage=1;}
  const warningChanged=displayWarnings(next.alerts??[]);
  const signature=JSON.stringify([state.fmcOnGroundVerified,next]);
  if(signature===lastInputs){if(refCleared||warningChanged)update();return;}
  lastInputs=signature;state.fmcPageInputs=next;
  const weightSettled=next.fuel?.quality==='VALID'&&core.settlePerfWeight?.(state)===true;
  // The EHSI preview consumes precisely the central forecast, not an
  // estimate made separately by each CDU.
  const session=parent.B737UnifiedFmc?.snapshot?.();
  if(state.fmcOnGroundVerified===true&&next.routeMatches&&session?.routeActivated&&!window.CDU_CH11_ROUTE_PAGES?.modified?.(state))
   parent.B737TrajectoryPredictorV1?.publishPreview(next.trainingPerformance,session);
  document.documentElement.dataset.trajectoryStatus=next.trainingPerformance?.reason??'NO_PROFILE';
  document.documentElement.dataset.trajectoryPoints=String(next.trainingPerformance?.waypoints?.length??0);
  if(refCleared||weightSettled||warningChanged||sequenced){lastRenderAt=performance.now();original();send();}
  else if(performancePages.has(state.page)){const now=performance.now(),delay=250-(now-lastRenderAt);
   if(delay<=0){lastRenderAt=now;original();send();}
   else if(!renderTimer)renderTimer=setTimeout(()=>{renderTimer=0;if(performancePages.has(state.page)){lastRenderAt=performance.now();original();send();}},delay);
  }
 }
 function queueAvionics(){if(!avionicsFrame)avionicsFrame=requestAnimationFrame(receiveAvionics);}
 const paintFeed=()=>{
  // Embedded CDU must never flash live CRZ/IDENT text before a real ECU
  // snapshot arrives. Once the aircraft feeder is evaluated, proven loss
  // suppresses the screen; UNKNOWN retains trainer-mode behavior only when
  // an authoritative snapshot has actually been received.
  const off=pendingPowerEvidence||feed==='ABSENT';
  for(const id of ['fmc-screen','fmc-lines','annunciators']){
   const el=document.getElementById(id);if(el)el.style.visibility=off?'hidden':'visible';
  }
  document.documentElement.dataset.cduElectricalFeed=feed;
  document.documentElement.dataset.cduAwaitingPower=String(pendingPowerEvidence);
 };
 // Block all keyboard and physical key activation only for proven CDU loss.
 for(const evt of ['pointerdown','click']){
  document.addEventListener(evt,e=>{
   if((!pendingPowerEvidence&&feed!=='ABSENT')||!e.target?.closest?.('#clickmap .hotspot'))return;
   e.preventDefault();e.stopImmediatePropagation();
  },true);
 }
 document.addEventListener('keydown',e=>{
  if(!pendingPowerEvidence&&feed!=='ABSENT')return;
  if(e.key==='Escape'||e.key==='Tab')return;
  e.stopImmediatePropagation();e.preventDefault();
 },true);
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin)return;
  if(e.data?.type==='b737:fmc-cdu-power'&&e.data.seat===seat&&['PRESENT','ABSENT','UNKNOWN'].includes(e.data.feed)){
   feed=e.data.feed;pendingPowerEvidence=false;paintFeed();queueAvionics();
  }
 });
 function snapshot(){
  const a=state.active||{},p=state.pending||{},staged=state.stagedRoute||{};
  const nav=state.navdbActive;
  const importedRoute=window.CDU_NAV_MAP?.acceptedRoute(nav)&&nav.origin===a.ORIGIN&&nav.destination===a.DEST?
   {source:nav.sourceId,points:[{name:nav.origin,...nav.originPosition},
    ...nav.legs.map(l=>({name:l.to,lat:l.lat,lon:l.lon,leg:l.discontinuity?'DISCONTINUITY':'ACTIVE'}))]}:null;
  return {type:'b737:fmc-cdu-snapshot',seat,version:1,page:state.page,
   active:{ORIGIN:String(a.ORIGIN||''),DEST:String(a.DEST||''),IRS_POS:String(a.IRS_POS||''),CRZ_ALT:String(a.CRZ_ALT||''),RUNWAY:String(a.RUNWAY||'')},
   routeTransactionPending:Object.keys(p).length>0||Object.keys(staged).length>0,
   routeActivated:state.chapter11RoutePages?state.routeActivated===true:null,
   routeRevision:state.routeRevision||0,
   hasNavDb:Boolean(state.navdbActive),hasVerifiedLegs:false,
   displayRoute:importedRoute??window.CDU_CH11_ROUTE_PAGES?.activeReferenceRoute(state)??null,
   scratchpadMessage:state.message||null,failLight:core.lights(state).FAIL===true&&feed!=="ABSENT",
   alertingMessage:feed!=="ABSENT"&&["CHECK FMC FUEL QUANTITY","INSUFFICIENT FUEL","USING RSV FUEL","UNABLE RTA","UNABLE REQD NAV PERF-RNP","VERIFY POSITION","FMC DISAGREE","VNAV INVALID - PERF","INVALID MOD PLAN","INVALID INACTIVE PLAN"].includes(state.message)?state.message:null};
 }
 function send(){
  if(queued)return;queued=true;
  requestAnimationFrame(()=>{queued=false;parent.postMessage(snapshot(),location.origin);});
 }
 update=function(){original();send();const k=JSON.stringify([state.routeRevision,state.routeActivated,state.active,state.pending,state.stagedRoute]);if(k!==lastRouteKey){lastRouteKey=k;queueAvionics();}};
 window.updateStage5View=update;
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)send()});
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin)return;
  if(e.data?.type==='b737:fmc-request-snapshot'&&e.data.seat===seat)send();
 });
 // Iframes can mount before the parent avionics network. Rebind on
 // delayed initialization and poll only for TTL/lost-source invalidation.
 let bound=null,unsubscribes=[];
 function bindNetwork(){
  const network=parent.B737UnifiedAvionicsNetworkV1;
  if(network!==bound){unsubscribes.forEach(fn=>fn());unsubscribes=[];bound=network;
   if(network?.subscribe)unsubscribes=['aircraft.airground','fmc.computed'].map(topic=>network.subscribe(topic,queueAvionics));
  }
  queueAvionics();
 }
 const poll=setInterval(bindNetwork,1000);
 window.addEventListener('pagehide',()=>{clearInterval(poll);clearTimeout(renderTimer);unsubscribes.forEach(fn=>fn());},{once:true});
 bindNetwork();
 paintFeed();send();parent.postMessage({type:'b737:fmc-cdu-power-ready',seat},location.origin);
 window.B737CduFmcTelemetryV1=Object.freeze({snapshot,getFeed:()=>feed,
  awaitingPower:()=>pendingPowerEvidence,trajectory:()=>state.fmcPageInputs?.trainingPerformance??null});
})();
