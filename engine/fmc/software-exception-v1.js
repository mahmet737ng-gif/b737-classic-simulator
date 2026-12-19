/* SHI B737 Classic FCOM §11.32.8. Simulator instructor fault only. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.B737FmcSoftwareExceptionV1=api;
})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const LEGACY='PRE_U10_8A',MODERN='U10_8A',supported=[LEGACY,MODERN];
 const routeField=k=>/^(?:ORIGIN|DEST|CO_ROUTE|FLIGHT|RUNWAY|DEP_|ARR_|SID|STAR|APP|WPT\d|VIA\d|TO\d|LEG_|LEGS_|HOLD_|RTA_|DIRECT_|OFFSET|QRH_START_LEG|QRH_SID_GAP)/.test(k);
 function discardMod(s){
  for(const k of Object.keys(s.pending??{}))if(routeField(k))delete s.pending[k];
  s.stagedRoute={};s.routeActivationArmed=false;
  s.navFixEvidence={...s.activeNavFixEvidence};
  s.verifiedAirwayEntries={...s.activeVerifiedAirwayEntries};
  s.verifiedToEntries={...s.activeVerifiedToEntries};
  delete s.stage5Pending;s.stage5AwaitingExec=false;
  delete s.navdbPending;delete s.navdbStage;
  delete s.stage6PendingPlan;
  s.stage6AwaitingExec=false;s.stage6Selections={};
 }
 function apply(s,event){
  const firmware=event?.firmware,kind=event?.kind,when=event?.ms,q=s?.softwareException;
  if(!s||event?.confirmed!==true||event.source!=='TRAINING_INSTRUCTOR'||!supported.includes(firmware)||!Number.isFinite(when)||when<0)return false;
  if(q?.firmware!==undefined&&q.firmware!==firmware&&q.status!=='READY')return false;
  if(kind==='CLASSROOM_RESET'){
   s.softwareException={firmware,status:'READY',serial:(q?.serial??0)+1,alert:null,resetTimes:[]};
   return true;
  }
  if(kind==='RESTART_COMPLETE'&&q?.status==='RESTARTING'&&q.firmware===firmware){
   s.softwareException={...q,status:'READY',serial:q.serial+1,alert:null};return true;
  }
  if(q?.status==='SHUTDOWN'||q?.status==='RESTARTING'&&firmware!==LEGACY)return false;
  const next={firmware,status:q?.status==='DEGRADED'?'DEGRADED':'READY',serial:(q?.serial??0)+1,
   alert:q?.status==='DEGRADED'?'VNAV INVALID - PERF':null,resetTimes:[]};
  if(firmware===LEGACY){
   if(kind!=='LEGACY_RESET')return false;
   const earlier=q?.firmware===LEGACY?q.resetTimes??[]:[];
   if(earlier.some(t=>t>when))return false;
   next.resetTimes=[...earlier.filter(t=>when-t<=60000),when];
   next.status=next.resetTimes.length>=3?'SHUTDOWN':'RESTARTING';
  } else if(kind==='ACTIVE'){
   if(s.routeActivated!==true)return false;
   next.status='DEGRADED';next.alert='VNAV INVALID - PERF';next.ciEntered=false;
   if(s.pending)delete s.pending.CI;
  } else if(kind==='MOD'){
   if(s.routeActivated!==true||
    !(Object.keys(s.pending??{}).some(routeField)||Object.keys(s.stagedRoute??{}).length||s.stage5AwaitingExec===true||s.stage6AwaitingExec===true||event.navModification===true))return false;
   discardMod(s);next.alert='INVALID MOD PLAN';
  } else if(kind==='INACTIVE'){
   // An unactivated plan has no guidance authority. This trainer has no
   // independent secondary-route slot, so never delete the live ACT plan.
   if(s.routeActivated===true||
    !(s.active?.DEST||s.stagedRoute?.DEST||s.pending?.DEST))return false;
   discardMod(s);
   for(const k of Object.keys(s.active??{}))if(routeField(k))delete s.active[k];
   s.activeNavFixEvidence={};s.activeVerifiedAirwayEntries={};s.activeVerifiedToEntries={};
   s.navFixEvidence={};s.verifiedAirwayEntries={};s.verifiedToEntries={};
   s.routeRevision=(s.routeRevision??0)+1;next.alert='INVALID INACTIVE PLAN';
  } else if(kind==='INCONSISTENT'){
   next.status='RESTARTING';next.alert=null;
  } else return false;
  s.softwareException=next;
  return true;
 }
 function status(s){
  const q=s?.softwareException;
  return supported.includes(q?.firmware)?q.status:null;
 }
 return Object.freeze({apply,status,LEGACY,MODERN});
});
