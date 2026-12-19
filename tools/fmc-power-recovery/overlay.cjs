'use strict';
// FCOM SHI 11.32.5-6; main FMC loss only, not single-side transfer.
const owners={
 session:'engine/fmc/desktop-bundle-5633b67f183051c5.js',
 app:'panel-mosaic-lab/cockpit/desktop-bundle-a7262b13b5fc72a5.js',
 cdu:'panel-mosaic-lab/cockpit/cdu-fmc-telemetry-v1.js',
 route:'cdu-standalone-v6/engine/ch11-route-pages-v1.js'
};
function evidence(record){
 if(record?.quality!=='VALID')return 'UNKNOWN';
 const f=record.value;
 if(!f)return 'UNKNOWN';
 const p=[f.FMC1?.feed,f.FMC2?.feed];
 if(p.includes('PRESENT'))return 'PRESENT';
 if(p.every(x=>x==='ABSENT'))return 'ABSENT';
 if(f.trainingEfisSupply===true||f.modeledSupply===true&&p.includes('UNKNOWN'))return 'PRESENT';
 return 'UNKNOWN';
}
function createRecovery(){
 let previous='UNKNOWN',lost=null,restoredDuration=null;
 const observe=(record,ground,now)=>{
  const mode=evidence(record);
  if(!Number.isFinite(now)||mode==='UNKNOWN')return null;
  if(mode==='ABSENT'&&previous==='PRESENT'){lost=now;restoredDuration=null;}
  previous=mode;
  if(mode==='PRESENT'&&lost!==null){
   restoredDuration=Math.max(0,now-lost);lost=null;
   if(restoredDuration<10000)restoredDuration=null;
  }
  if(mode==='PRESENT'&&restoredDuration!==null&&ground?.quality==='VALID'&&typeof ground.value?.onGround==='boolean'){
   const elapsed=restoredDuration;restoredDuration=null;
   if(ground?.quality==='VALID'&&ground.value?.onGround===true&&elapsed>=10000)return 'GROUND_RESET';
   if(ground?.quality==='VALID'&&ground.value?.onGround===false&&elapsed>10000)return 'REJOIN_REQUIRED';
  }
  return null;
 };
 observe.awaitingPhase=()=>restoredDuration!==null;return observe;
}
function bridge(win){
 const detect=createRecovery();
 let bound=null,lastFailure=null,revision=null,serial=null,needRejoin=false,ownedAlert=false;
 const direct=()=>win.B737CduSgRouteV1?.snapshot?.()?.active?.directTo;
 let net=null;
 function observe(record){
  // Defer runtime subscribers to avoid re-entering the FMC publisher batch.
  const data=win.B737UnifiedFmc;
  const ground=net?.getSignalView?.('aircraft.airground')??net?.getSignal?.('aircraft.airground');
  const action=detect(record,ground,win.performance.now());
  const before=data?.snapshot?.();
  if(action&&before?.active){
   revision=before.routeRevision??0;serial=direct()?.serial??null;needRejoin=action==='REJOIN_REQUIRED';
   data.applyFmcPowerRecovery?.(action);
  }
  if(record?.quality==='VALID'){
   const failed=record.value?.failed===true;
   const lamp=win.B737AFDSAnnunciatorUnifiedV1;
   if(lamp&&failed!==lastFailure){
    lastFailure=failed;
    if(failed){ownedAlert=lamp.getState?.('CAPT')?.alerts?.FMC==='OFF';lamp.setAlert?.('FMC','STEADY_AMBER');}
    else if(ownedAlert){lamp.setAlert?.('FMC','OFF');ownedAlert=false;}
   }
  }
 }
 function bind(){
  const target=win.B737UnifiedAvionicsNetworkV1;
  if(target&&target!==net){bound?.();net=target;bound=net.subscribe?.('electrical.fmcFeeds',r=>win.queueMicrotask(()=>observe(r)));}
  const feed=net?.getSignalView?.('electrical.fmcFeeds');if(feed)observe(feed);
 }
 win.addEventListener('b737:cockpit-mounted',bind);
 win.addEventListener('DOMContentLoaded',bind);
 win.setInterval(bind,800);bind();
 return {allowRoute(session,source){
  const feed=net?.getSignalView?.('electrical.fmcFeeds');if(feed)observe(feed);
  if(evidence(feed)==='ABSENT'||detect.awaitingPhase())return false;
  if(!needRejoin&&session?.fmcPowerRecovery!=='REJOIN_REQUIRED')return true;
  const next=source?.active?.directTo;
  if(session.routeActivated===true&&(session.routeRevision??0)>revision&&Number.isInteger(next?.serial)&&next.serial!==serial&&
     next.origin===(session.active?.ORIGIN??'')&&next.destination===session.active?.DEST&&next.target?.ident&&Number.isFinite(next.target.lat)&&Number.isFinite(next.target.lon)){
   needRejoin=false;win.queueMicrotask(()=>win.B737UnifiedFmc?.applyFmcPowerRecovery?.('REJOIN_EXECUTED'));
   return true;
  }
  return false;
 }};
}
function patchFcc(s){
 function edit(a,b){if(s.split(a).length!==2)throw Error('FMC_POWER_FCC_MARKER: '+a);s=s.replace(a,()=>b);}
 const marker=' let sampleKey=';
 edit(marker,' '+evidence.toString()+'\n '+createRecovery.toString()+'\n const fmcPowerRecovery=('+bridge.toString()+')(win);\n'+marker);
 edit('  const key=JSON.stringify([planKey,draftKey,','  const key=JSON.stringify([planKey,draftKey,session?.fmcPowerRecovery,');
 const gate='   continuity.record(continuityKey,\'lateral\',';
 edit(gate,"   if(!fmcPowerRecovery.allowRoute(session,source))sample={...sample,fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,pendingLateral:false,pendingVertical:false,trackDeg:null,steeringHeadingDeg:null,vsFpm:null,vnavMode:null,targetKt:null,thrust:null,lateralReason:'FMC_POWER_RECOVERY',verticalReason:'FMC_POWER_RECOVERY'};\n"+gate);
 return s;
}
function install(bytes){
 function patch(file,from,to){
  const s=bytes.get(file)?.toString();
  if(!s||s.split(from).length!==2)throw Error('FMC_POWER_MARKER: '+file+' / '+from);
  const out=s.replace(from,()=>to);new Function(out);bytes.set(file,Buffer.from(out));
 }
 const S=owners.session;
 patch(S,"let shared=null,revision=0,delivering=false;","let shared=null,revision=0,delivering=false,initial=null;");
 patch(S,"if(shared===null)shared=extract(peer.read());","if(shared===null){shared=extract(peer.read());initial=copy(shared);}");
 const method=`
 function applyFmcPowerRecovery(action){
  if(delivering||!shared||!['GROUND_RESET','REJOIN_REQUIRED','REJOIN_EXECUTED'].includes(action))return false;
  if(action==='REJOIN_EXECUTED'&&shared.fmcPowerRecovery!=='REJOIN_REQUIRED')return false;
  if(action==='GROUND_RESET'){
   const old=shared;
   shared=copy(initial||{});
   shared.active={...shared.active,ORIGIN:'',DEST:'',CO_ROUTE:'',FLIGHT:'',RUNWAY:'',CRZ_ALT:'',CRZ_SPEED:'',CI:''};
   shared.pending={};shared.stagedRoute={};shared.routeActivated=false;shared.routeActivationArmed=false;
   for(const k of ['navdbActive','navdbPending','navdbStage','stage5Pending','stage5Committed','stage5AwaitingExec','stage6BasePlanId','stage6Selections','stage6PendingPlan','stage6AwaitingExec','navFixEvidence','activeNavFixEvidence','verifiedAirwayEntries','verifiedToEntries','activeVerifiedAirwayEntries','activeVerifiedToEntries','fixInfo','lastHoldExit'])delete shared[k];
   if(old.fmcNavDataBanks)shared.fmcNavDataBanks=copy(old.fmcNavDataBanks);
   shared.routeRevision=(old.routeRevision??0)+1;shared.originResetRevision=(old.originResetRevision??0)+1;
  }
  shared.fmcPowerRecovery=action==='REJOIN_EXECUTED'?null:action;
  shared.fmcPowerRecoveryRevision=revision+1;
  revision++;
  delivering=true;try{for(const peer of peers.values())deliver(peer);}finally{delivering=false;}notify();return true;
 }
 `;
 patch(S,' function completeHold(event){',method+' function completeHold(event){');
 patch(S,'return Object.freeze({attach,completeHold,','return Object.freeze({attach,applyFmcPowerRecovery,completeHold,');
 patch(owners.app,'completeHold:event=>fmcSession.completeHold(event),','applyFmcPowerRecovery:a=>fmcSession.applyFmcPowerRecovery(a),completeHold:event=>fmcSession.completeHold(event),');
 const refresh="  const seq=next.sequence,seqKey=";
 patch(owners.cdu,refresh,`  const rec=parent.B737UnifiedFmc?.snapshot?.();
  const failed=data?.quality==='VALID'&&data.value?.failed===true;
  const sameFailure=data?.quality!=='VALID'?state.fmcHardwareFailure===true:failed;
  let modeChanged=(state.fmcHardwareFailure===true)!==sameFailure;
  if(modeChanged){state.fmcHardwareFailure=sameFailure;state.fail=sameFailure;}
  if(rec?.fmcPowerRecoveryRevision!==undefined&&rec.fmcPowerRecoveryRevision!==state.fmcPowerRecoveryRevision){
   state.fmcPowerRecoveryRevision=rec.fmcPowerRecoveryRevision;
   state.fmcPowerRecoveryPending=rec.fmcPowerRecovery==='REJOIN_REQUIRED';
   if(state.fmcPowerRecoveryPending){core.choose(state,pages,'LEGS');state.message='SELECT ACTIVE WPT/LEG';state.scratch='';}
   else if(rec.fmcPowerRecovery==='GROUND_RESET'){core.choose(state,pages,'IDENT');state.scratch='';}
   modeChanged=true;
  }
  if(modeChanged){original();send();}
`+refresh);
 patch(owners.cdu,"const next=feed==='ABSENT'?{}:","const next=feed==='ABSENT'||data?.quality==='VALID'&&data.value?.failed===true?{}:");
 patch(owners.route,"const routeStatus=s=>modified(s)?'MOD '","const routeStatus=s=>s.page==='LEGS'&&s.fmcPowerRecoveryPending===true||modified(s)?'MOD '");
}
module.exports={install,patchFcc,owners,evidence,createRecovery,bridge};
