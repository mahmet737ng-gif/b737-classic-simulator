/* Live scenario FCC coupler, EADI F/D source, and FCOM §4.20 A/P protections.
 * Reads only already-modeled flight/airdata and existing MCP AFDS owners.
 * Never asserts LOC, G/S, LNAV, or VNAV capture without signal evidence.
 */
(function(win){
 'use strict';
 const Guidance=win.B737FccFlightGuidanceV1,Protection=win.B737FcomCh4APProtectionV1;
 if(!Guidance||!Protection){win.console.error('FCC/AFDS guidance dependency missing');return;}
 const doc=win.document,by=id=>doc.getElementById(id);
 const VERSION='B737_UNIFIED_FCC_FLIGHT_RUNTIME_0001';
 let fcc=Guidance.createState(),protect=Protection.initial(),last=null;
 const fmcTrainer=win.B737FmcTrainingGuidanceV1?.create?.();let lastFmc=null,lastFmcSignature='',lastFmcAt=-Infinity;
 let sessionCache=null,sourceCache=null,sessionKey=null,sessionAttached=false,sourceAttached=false;
 function attachFmc(){if(!sessionAttached&&win.B737UnifiedFmc?.subscribe){sessionAttached=true;win.B737UnifiedFmc.subscribe(v=>{sessionCache=v;sessionKey=win.B737AvionicsFmcComputerV1?.planKey?.(v)??null;});}if(!sourceAttached&&win.B737CduSgRouteV1?.subscribe){sourceAttached=true;win.B737CduSgRouteV1.subscribe(v=>{sourceCache=v;});}}
 let directorServo={pitch:null,roll:null,lastMs:null};
 let owner=null,sourceError=null,lastAp=null,lastProtectionMs=0;
 let lastRetardAt=0,retardFeedback='NOT_REQUESTED',liftoffAt=null,wasAirborne=false;
 // Per-seat copy of this FCC's cues for any late avionics-gateway paint.
 let liveDirector={CAPT:null,FO:null},directorAtMs=0;
 const faults={hydA:false,hydB:false,irsL:false,irsR:false,criticalSensor:false,radioAlt:false};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const isActive=()=>win.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.active===true;
 const mcp=()=>win.B737McpAFDSBridgeV1?.getOutput?.()||null;
 const flight=()=>isActive()?win.B737UnifiedFlightScenarioV1?.getState?.():null;
 const finiteNumber=Number.isFinite;
 // The radio/ILS consumer cannot advance the FMC sequencer. Only the FCC
 // flight-evaluation path evaluates it and publishes one expiring record.
 function radioInput(frame,output=mcp()){
  const field=win.B737WMM2025V1?.evaluate?.({lat:frame?.lat,lon:frame?.lon,altitudeFt:frame?.altitudeFt});
  const variation=field?.valid===true?field.declinationDeg:null;
  const net=win.B737UnifiedAvionicsNetworkV1,snap={};
  for(const topic of ['navigation.ils1','navigation.ils2','navigation.vor1','navigation.vor2'])
   snap[topic]=net?.getSignal?.(topic)||null;
  const radio=win.B737ClassicILSApproachCH4V1?.evaluate?.({output,flight:frame,snapshot:snap,declinationDeg:variation})||null;
  return {radio,variation,field};
 }
 // A browser resume or in-progress producer batch can expire a packet
 // before the next simulator observation. Only a previously valid axis of
 // the same still-engaged plan receives this bounded hold of mode selection.
 // Old position/trajectory or speed data never drive the actuators.
 function createFmcContinuity(timeoutMs=650){
  let key=null,state={};
  const empty=()=>({lateral:{healthy:false,since:null},vertical:{healthy:false,since:null}});
  function reset(){key=null;state=empty();}
  reset();
  function check(k,time,axis,engaged,stale){
   if(k!==key){key=k;state=empty();}
   const a=state[axis];
   if(!k||!engaged||!stale||!a.healthy)return false;
   if(a.since===null)a.since=time;
   return time>=a.since&&time-a.since<timeoutMs;
  }
  function record(k,axis,qualified,transient){
   if(k!==key){key=k;state=empty();}
   const a=state[axis];
   if(qualified){a.healthy=true;a.since=null;}
   else if(!transient){a.healthy=false;a.since=null;}
  }
  return {check,record,reset};
 }
 const continuity=createFmcContinuity();
 let fallbackAxes={lateral:false,vertical:false};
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
 const fmcPowerRecovery=(function bridge(win){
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
})(win);
 let sampleKey='',sampleAt=0,sampleCache=null;
 function navInput(frame,output=mcp()){
  const {radio,variation,field}=radioInput(frame,output);
  const t=win.B737UnifiedTOGACh4V1?.getState?.();
  const togaActive=output?.togaActive===true&&(t?.phase==='TO'||t?.phase==='GA');
  const net=win.B737UnifiedAvionicsNetworkV1;
  const raw=k=>net?.getSignalView?.(k)??net?.getSignal?.(k)??null;
  const validRecord=r=>r?.quality==='VALID'?r:null;
  const read=k=>validRecord(raw(k));
  const computed=raw('fmc.computed'),value=validRecord(computed)?.value;

  attachFmc();
  const session=sessionAttached?sessionCache:win.B737UnifiedFmc?.snapshot?.();
  const source=sourceAttached?sourceCache:win.B737CduSgRouteV1?.snapshot?.();
  const software=session?.softwareException,softwareOffline=['RESTARTING','SHUTDOWN'].includes(software?.status);
  const softwareDegraded=software?.status==='DEGRADED';
  const power=!softwareOffline&&value?.operational===true&&value.failed!==true;
  const fix=value?.position,hasFix=fix?.quality==='VALID'&&finiteNumber(fix.latitudeDeg)&&finiteNumber(fix.longitudeDeg);
  const adc=value?.airData,adcValid=adc?.quality==='VALID'&&finiteNumber(adc.pressureAltitudeFt)&&finiteNumber(adc.casKt);
  const ground=read('aircraft.airground')?.value?.onGround;
  const raFrames=['airdata.radioAltitude1','airdata.radioAltitude2'].map(raw);
  const ra=raFrames.map(r=>validRecord(r)?.value?.heightFt).find(finiteNumber);
  const activeScenario=!!frame&&isActive();
  const ap=output?.modes?.autopilot;
  const irsRoute=ap?win.B737UnifiedEfisSources?.getIrsRouting?.():null;
  const irsFcc=ap?.endsWith('_B')?irsRoute?.fccB:irsRoute?.fccA;
  const heading=irsFcc?.roll?.headingDeg??frame?.trueHeadingDeg??read('irs.left')?.value?.headingDeg??read('irs.right')?.value?.headingDeg;
  // Only for the advisory ground profile, verified ECU field elevation may
  // substitute for missing ADC. It must never authorize VNAV or AFDS motion.
  const preflight=ground===true&&frame?.airborne!==true&&frame?.phase!=='LANDING_ROLL'&&value?.flightPhase?.phase!=='LANDING_ROLL';
  const briefingAltitude=value?.trainingFlightContext?.pressureAltitudeFt??adc?.pressureAltitudeFt;
  const preview=!activeScenario&&preflight&&hasFix&&finiteNumber(briefingAltitude);
  const forecastFrame=activeScenario?frame:(finiteNumber(briefingAltitude)?{altitudeFt:briefingAltitude,airborne:false}:null);
  const f=(activeScenario||preview)&&hasFix?{...(frame||{}),lat:fix.latitudeDeg,lon:fix.longitudeDeg,
   altitudeFt:adcValid?adc.pressureAltitudeFt:activeScenario?frame.altitudeFt:(value?.trainingFlightContext?.pressureAltitudeFt??adc?.pressureAltitudeFt),
   iasKt:adcValid?adc.casKt:activeScenario?frame.iasKt:0,radioAltitudeFt:finiteNumber(ra)?ra:null,
   trueHeadingDeg:finiteNumber(heading)?heading:preview?0:null,airborne:activeScenario?frame.airborne:false,
   gsKt:value.motion?.gsKt??frame?.gsKt??0}:forecastFrame;
  const engineValues=win.B737ISNCockpitV1?.getPropulsionSnapshot?.()?.engines;
  const running=Object.values(engineValues||{}).filter(x=>x?.running===true),idle=running.length>0&&running.every(x=>finiteNumber(x.throttle)&&x.throttle<=.06);
  const limit=win.B737ManualN1LiveV1?.getState?.(),n1Ready=[1,2].every(n=>limit?.[n]?.automaticSource==='FMC'&&finiteNumber(limit[n].automaticPct));
  const engineFrames=[1,2].map(n=>raw('propulsion.engine'+n));
  const engineSignals=engineFrames.map(r=>validRecord(r)?.value);
  const engineCount=activeScenario&&frame.airborne===true?engineSignals.every(x=>typeof x?.running==='boolean')?engineSignals.filter(x=>x.running).length:null:2;
  const ai=read('antiice.state')?.value;
  const engineAI=ai&&typeof ai.engineAntiIce?.engine1==='boolean'&&typeof ai.engineAntiIce?.engine2==='boolean'?ai.engineAntiIce.engine1||ai.engineAntiIce.engine2:null;
  const wingAI=typeof ai?.wingAntiIce==='boolean'?ai.wingAntiIce:null;
  const utc=read('clock.utc')?.value?.epochMs??null;
  const fuelKg=value?.fuel?.quality==='VALID'?value.fuel.totalKg:null;
  const observedMotion=value?.motion;
  const forecastAir={
   windFromDeg:observedMotion?.windFromDeg,windKt:observedMotion?.windKt,
   satC:adcValid?adc.satC:null,pressureAltitudeFt:adcValid?adc.pressureAltitudeFt:null,
   // A simulator-configured mass is advisory only, never an inferred CDU entry.
   massKg:activeScenario&&finiteNumber(frame?.massKg)?frame.massKg:null
  };
  const lastPhase=value?.flightPhase?.verticalPhase;
  const forecastPhase=frame?.airborne===true?(['CLIMB','CRUISE','DESCENT'].includes(lastPhase)?lastPhase:
   finiteNumber(frame.vsFpm)&&frame.vsFpm>300?'CLIMB':finiteNumber(frame.vsFpm)&&frame.vsFpm< -300?'DESCENT':null):null;
  const planKey=sessionAttached?sessionKey:win.B737AvionicsFmcComputerV1?.planKey?.(session);
  const posField=win.B737WMM2025V1?.evaluate?.({lat:f?.lat,lon:f?.lon,altitudeFt:f?.altitudeFt});
  const navVariation=posField?.valid===true?posField.declinationDeg:variation;
  const accuracy=win.B737AvionicsFmcComputerV1?.accuracy;
  const conditions={power,preflight,positionValid:hasFix,adcValid,variation:navVariation,variationAt:p=>{const w=win.B737WMM2025V1?.evaluate?.({lat:p.lat,lon:p.lon,altitudeFt:0});return w?.valid===true?w.declinationDeg:null;},
   softwareDegraded,n1Ready,idle,engines:engineCount,engineAI,wingAI,forecastAir,forecastPhase,
   failedSide:win.B737QrhOeiV1?.failedSide({engines:{engine1:engineSignals[0],engine2:engineSignals[1]}},f?.airborne===true)??null,
   utcMs:utc,fuelFlowKgHr:engineSignals.every(x=>finiteNumber(x?.fuelFlowKgHr)&&x.fuelFlowKgHr>=0)?engineSignals.reduce((sum,x)=>sum+x.fuelFlowKgHr,0):null,fuelKg};
  const trainerApi=win.B737FmcTrainingGuidanceV1;
  const stale=rs=>rs.some(r=>r?.quality==='STALE')&&!rs.some(r=>r?.quality==='INVALID');
  const currentRoute=activeScenario&&frame?.airborne===true&&ground!==true&&session?.routeActivated===true&&
   source?.connected===true&&(source.activeContext?.origin??source.origin??'')===(session.active?.ORIGIN??'')&&
   (source.activeContext?.destination??source.destination)===session.active?.DEST;
  const continuityKey=currentRoute&&planKey?JSON.stringify([planKey,session.routeRevision??0,source.activeRevision??null]):null;
  const posTopics=['navigation.gps1','navigation.gps2','irs.left','irs.right'];
  const posFrames=!hasFix?posTopics.map(raw):[];
  const feed=!power?raw('electrical.fmcFeeds'):null,fv=validRecord(feed)?.value;
  const hardFailure=softwareOffline||output?.power!==true||computed?.quality==='INVALID'||computed?.value?.failed===true||
   fv?.failed===true||feed?.quality==='INVALID'||fv?.modeledSupply===false&&fv?.trainingEfisSupply!==true&&
   [fv?.FMC1?.feed,fv?.FMC2?.feed].every(x=>x==='ABSENT');
  const irsFailed=posFrames.some(p=>validRecord(p)?.value?.phase==='FAULT');
  const cachedProjection=stale([computed])&&computed.value?.operational===true;
  // The merged FMC DTO can still describe stale contributors for a frame
  // just after the direct sender recovered. Require the exact live source
  // now to be valid before classifying that projection as transport lag.
  const projectionLag=(topics,records)=>topics.some((t,i)=>value?.sourceQuality?.[t]==='STALE'&&records[i]?.quality==='VALID')&&
   !records.some(r=>r?.quality==='INVALID');
  const positionLag=!irsFailed&&(stale(posFrames)||projectionLag(posTopics,posFrames));
  const commonLag=!hardFailure&&!irsFailed&&(cachedProjection||power&&positionLag);
  const adcTopics=['airdata.adc1','airdata.adc2'];
  const adcFrames=!adcValid?adcTopics.map(raw):[];
  const adcLag=!adcValid&&(stale(adcFrames)||projectionLag(adcTopics,adcFrames));
  const raLag=!finiteNumber(ra)&&stale(raFrames);
  const engineFailed=engineSignals.some(e=>e?.running===false);
  const engineLag=engineCount===null&&stale(engineFrames)&&!engineFailed;
  const adcFailed=!adcValid&&adcFrames.some(r=>r?.quality==='INVALID');
  const raFailed=!finiteNumber(ra)&&raFrames.some(r=>r?.quality==='INVALID');
  const propulsionInvalid=engineCount!==null&&engineCount<2||engineFailed;
  const verticalLag=!softwareDegraded&&!hardFailure&&!irsFailed&&!adcFailed&&!raFailed&&!propulsionInvalid&&
   (commonLag||power&&hasFix&&(adcLag||raLag||engineLag));
  const tick=performance.now(),pendingLateral=continuity.check(continuityKey,tick,'lateral',output?.modes?.lateral==='LNAV',commonLag);
  const pendingVertical=continuity.check(continuityKey,tick,'vertical',output?.modes?.vertical==='VNAV',verticalLag);
  const suspendCommon=commonLag&&(pendingLateral||pendingVertical);
  const hasMod=!!source?.modified||Object.keys(session?.pending??{}).length>0;
  const draftKey=hasMod?trainerApi?.modificationKey?.(session??{},source):null;
  const key=JSON.stringify([planKey,draftKey,software?.serial,software?.status,session?.fmcPowerRecovery,source?.activeRevision??source?.revision,source?.connected,source?.activeContext?.origin??source?.origin,source?.activeContext?.destination??source?.destination,conditions.failedSide,navVariation,
   activeScenario,preview,preflight,power,hasFix,adcValid,commonLag,verticalLag,pendingLateral,pendingVertical,f?.elapsedSec,f?.lat,f?.lon,f?.altitudeFt,f?.iasKt,f?.radioAltitudeFt,f?.trueHeadingDeg,f?.trueTrackDeg,f?.gsKt,f?.windKt,f?.windFromDeg,
   output?.values?.altitude,output?.modes?.vertical,n1Ready,idle,engineCount,engineAI,wingAI,fuelKg,forecastAir,forecastPhase,conditions.fuelFlowKgHr,value?.navigationAccuracy?.anpNm,Math.floor((utc??0)/1000)]);
  let sample;
  if(sampleCache&&key===sampleKey&&Date.now()-sampleAt<500)sample=sampleCache;
  else{
   sample=fmcTrainer&&(activeScenario||preflight)&&!suspendCommon?fmcTrainer.evaluate(session,source,f,output,conditions):
    {fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,reason:'NO_ACTIVE_SCENARIO'};
   // ANP/RNP comes from the qualified position source, never XTK.
   if(!softwareDegraded&&!suspendCommon&&draftKey&&trainerApi?.modifiedProgress){
    const progressMod=trainerApi.modifiedProgress(session,source,f,conditions,sample.sequence);
    if(progressMod)sample={...sample,progressMod};
   }
   const navAcc=accuracy?.(session,sample.sequence,value?.flightPhase?.phase,ground,fix?.source?read(fix.source):null);
   if(engineCount===null)sample={...sample,fmcVerticalValid:false,vnavEngage:false,verticalReason:'ENGINE_STATE_UNAVAILABLE'};
   const hardRouteLoss=sample.sequence?.blocked===true||sample.sequence?.ended===true;
   const navExceeded=navAcc?.status==='EXCEEDED';
   if(navExceeded||!activeScenario){
    const reason=navExceeded?'UNABLE REQD NAV PERF-RNP':'GROUND_ADVISORY_ONLY';
    sample={...sample,fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,reason,
     lateralReason:reason,verticalReason:reason};
   }
   if(!hardRouteLoss&&!navExceeded&&activeScenario){
    const commonReason=hardFailure?'FMC_POWER_OR_EQUIPMENT_LOST':commonLag?'FMC_NAV_PACKET_EXPIRED':!hasFix?'FMC_POSITION_SOURCE_LOST':null;
    const lr=!sample.fmcTrackValid?commonReason:null;
    const explicitVertical=propulsionInvalid?(engineCount===0?'ALL_ENGINES_INOPERATIVE':'ENGINE_OUT_ADVISORY_MANUAL_VERTICAL_MODE'):
     adcFailed?'ADC_SIGNAL_UNAVAILABLE':raFailed?'RADIO_ALTITUDE_SIGNAL_UNAVAILABLE':null;
    const vr=!sample.fmcVerticalValid?explicitVertical??commonReason??(adcLag?'ADC_PACKET_EXPIRED':raLag?'RA_PACKET_EXPIRED':engineLag?'ENGINE_PACKET_EXPIRED':null):null;
    if(lr||vr)sample={...sample,...(lr?{lateralReason:lr}:{}),...(vr?{verticalReason:vr}:{})};
    if(pendingLateral||pendingVertical)sample={...sample,pendingLateral:pendingLateral&&commonLag,pendingVertical:pendingVertical&&verticalLag,
     ...(pendingVertical&&verticalLag?{fmcVerticalValid:false,vnavEngage:false,vnavMode:null,vsFpm:null,targetKt:null,thrust:null,targetAltitudeFt:null}:{})};
   }
   if(softwareOffline)sample={...sample,lateralReason:'FMC_SOFTWARE_UNAVAILABLE',verticalReason:'FMC_SOFTWARE_UNAVAILABLE'};
   if(!fmcPowerRecovery.allowRoute(session,source))sample={...sample,fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,pendingLateral:false,pendingVertical:false,trackDeg:null,steeringHeadingDeg:null,vsFpm:null,vnavMode:null,targetKt:null,thrust:null,lateralReason:'FMC_POWER_RECOVERY',verticalReason:'FMC_POWER_RECOVERY'};
   continuity.record(continuityKey,'lateral',sample.fmcTrackValid===true,sample.pendingLateral===true);
   continuity.record(continuityKey,'vertical',sample.fmcVerticalValid===true&&sample.vnavEngage===true,sample.pendingVertical===true);
   sampleCache=sample;sampleKey=key;sampleAt=Date.now();
   lastFmc={...sample,position:hasFix?{lat:fix.latitudeDeg,lon:fix.longitudeDeg}:null,observedAtMs:sampleAt};
   if(sample.holdExited?.expected)win.B737UnifiedFmc?.completeHold?.(sample.holdExited);
   if(sample.rtaSequenced?.time&&activeScenario)win.B737UnifiedFmc?.completeRta?.(sample.rtaSequenced);
   const p=directorPublisher();
   if(p)try{
    if(suspendCommon)p.publish('fmc.guidance',null,{quality:'UNKNOWN',origin:'TRAINING_SCENARIO',reason:'FMC_TRANSPORT_PENDING'});
    else p.publish('fmc.guidance',lastFmc,{quality:'VALID',origin:'TRAINING_SCENARIO'});
   }catch(e){sourceError=String(e?.message||e);}
  }
  return {...sample,
   courseTrackValid:radio?.courseTrackValid===true,courseDeg:radio?.courseDeg??null,
   glideValid:radio?.glideValid===true,gsVsFpm:radio?.gsVsFpm??null,
   togaActive,togaFdAutoPopUp:togaActive&&t.fdAutoPopUp===true,
   togaPitchDeg:togaActive?t.fdPitchDeg:null,togaTrackDeg:togaActive?t.fdRollTrackDeg:null,
   togaVsFpm:togaActive?(t.singleEngine?1000:1500):null,
   radio,magneticVariationDeg:variation,magneticVariationSource:field?.source??null};
 }
 function publishFmcModeEvidence(g,before){
  const sample={confirmed:true,source:'SIMULATED_FCC',lateral:g.fmcTrackValid===true,vertical:g.fmcVerticalValid===true,
   lnavEngage:g.lnavEngage===true,vnavEngage:g.vnavEngage===true,mode:g.vnavMode||null,targetKt:g.targetKt??null,thrust:g.thrust||null,
   reason:g.verticalReason??g.reason??null,lateralReason:g.lateralReason??g.reason??null,
   verticalReason:g.verticalReason??g.reason??null,pendingLateral:g.pendingLateral?'TRANSPORT_STALE':null,
   pendingVertical:g.pendingVertical?'TRANSPORT_STALE':null};
  const sig=JSON.stringify(sample);
  if(sig===lastFmcSignature&&before?.fmcGuidance)return before;
  lastFmcSignature=sig;win.B737McpAFDSBridgeV1?.observeFmcGuidance?.(sample);
  const after=mcp()??before;
  const droppedLateral=before?.modes?.lateral==='LNAV'&&!after?.modes?.lateral;
  const droppedVertical=before?.modes?.vertical==='VNAV'&&!after?.modes?.vertical;
  if(droppedLateral)fallbackAxes.lateral=true;
  if(droppedVertical)fallbackAxes.vertical=true;
  if((droppedLateral||droppedVertical)&&after?.modes?.autopilot){
   const loss=after.lastFmcModeDisengagement,label=by('flightFccDisconnect');
   if(label&&loss)label.textContent=[loss.lateral,loss.vertical].filter(Boolean).map(a=>a.mode+': '+a.reason).join(' · ');
  }
  return after;
 }
 function refreshFmcGuidance(frame=flight(),force=false){
  if(!fmcTrainer)return;
  const now=performance.now();if(!force&&now-lastFmcAt<150)return;lastFmcAt=now;
  const g=navInput(frame,mcp());
  publishFmcModeEvidence(g,mcp());
 }
 function guidance(frame,output,actuate=false){
  if(!frame||!output)return null;
  const nav=navInput(frame,output);
  if(fmcTrainer)output=publishFmcModeEvidence(nav,output);
  const ap=output?.modes?.autopilot,irsRoute=ap?win.B737UnifiedEfisSources?.getIrsRouting?.():null;
  const irsFcc=ap?.endsWith('_B')?irsRoute?.fccB:irsRoute?.fccA;
  const measured=irsFcc?{...frame,trueHeadingDeg:irsFcc.roll.headingDeg??frame.trueHeadingDeg,
   bankDeg:irsFcc.roll.rollDeg??frame.bankDeg,pitchDeg:irsFcc.pitch.pitchDeg??frame.pitchDeg,
   vsFpm:irsFcc.pitch.verticalSpeedFpm??frame.vsFpm}:frame;
  const res=Guidance.evaluate(fcc,output,measured,nav);
  if(actuate&&output.power===true&&/^CMD_[AB]$/.test(output.modes?.autopilot||'')){
   // No stale LNAV/VNAV or A/T reference during suspension. Stabilize
   // against measured heading/pitch only; new deliberate selections win.
   if((nav.pendingLateral&&output.modes.lateral==='LNAV'||fallbackAxes.lateral&&!output.modes.lateral)&&finiteNumber(frame.trueHeadingDeg)&&!res.actions.some(a=>a.type==='HEADING'))
    res.actions.push({type:'HEADING',value:frame.trueHeadingDeg});
   if((nav.pendingVertical&&output.modes.vertical==='VNAV'||fallbackAxes.vertical&&!output.modes.vertical)&&finiteNumber(frame.pitchDeg)&&!res.actions.some(a=>['ALT_ACQ','ALTITUDE','PITCH','VS'].includes(a.type)))
    res.actions.push({type:'PITCH',value:Math.max(-10,Math.min(15,frame.pitchDeg))});
  }
  if(actuate)fallbackAxes={lateral:false,vertical:false};
  fcc=res.state;last=res;
  return res;
 }
 function directorPublisher(){
  if(owner)return owner;
  try{
   owner=win.B737UnifiedAvionicsNetworkV1?.connectExternal?.('FCC')||null;
   if(owner)sourceError=null;
  }catch(e){sourceError=String(e?.message||e);win.console.warn('FCC publisher',e);}
  // Retry on later frames if avionics initializes after the flight scenario.
  return owner;
 }
 function paintDirector(frame){
  const out=mcp(),view=guidance(frame,out);
  if(!view)return;
  const p=directorPublisher();
  // The same command demand drives FCC director bars and the flight plant.
  // Limit bar motion independently to avoid abrupt mode-change visual jumps.
  const now=performance.now();
  const dt=directorServo.lastMs===null?.1:
   Math.min(.5,Math.max(0,(now-directorServo.lastMs)/1000));
  directorServo.lastMs=now;
  const slew=(from,to,rate)=>Math.abs(to-from)<=dt*rate?to:
   from+Math.sign(to-from)*dt*rate;
  const showPitch=['captain','firstOfficer'].some(side=>view.fdAxes?.[side]?.pitch);
  const showRoll=['captain','firstOfficer'].some(side=>view.fdAxes?.[side]?.roll);
  const toga=win.B737UnifiedTOGACh4V1?.getState?.();
  const togaGuidance=out?.togaActive===true&&(toga?.phase==='TO'||toga?.phase==='GA');
  // TO/GA guidance remains subject to independent director-axis validity.
  // No blank mode may gain an invented cross-axis command.
  const pitchGoal=togaGuidance&&!view.altAcquireConfirmed?toga.fdPitchDeg:view.pitchCommandDeg;
  const rollGoal=togaGuidance&&!out?.modes?.lateral?0:view.rollCommandDeg;
  if(showPitch&&Number.isFinite(pitchGoal))
   // FCOM ground-roll detents must appear immediately at -10/+15.
   // Once airborne speed control starts, pitch command remains rate limited.
   directorServo.pitch=toga?.phase==='TO'&&toga.speedGuidanceActive!==true?
    pitchGoal:directorServo.pitch===null?frame.pitchDeg:
    slew(directorServo.pitch,pitchGoal,2.2);
  else directorServo.pitch=null;
  if(showRoll&&Number.isFinite(rollGoal))
   directorServo.roll=directorServo.roll===null?frame.bankDeg:
    slew(directorServo.roll,rollGoal,5.2);
  else directorServo.roll=null;
  for(const [n,side] of [[1,'captain'],[2,'firstOfficer']]){
   const pitchActive=view.fdAxes?.[side]?.pitch===true;
   const rollActive=view.fdAxes?.[side]?.roll===true;
   const enabled=pitchActive||rollActive;
   const value={enabled,
    pitchDeg:pitchActive?directorServo.pitch:null,
    rollDeg:rollActive?directorServo.roll:null,
    locCaptured:out?.nav?.loc===true,gsCaptured:out?.nav?.gs===true,
    source:'SIMULATED_FCC_FCOM_CH4_TRAINING',seat:side==='captain'?'CAPT':'FO'};
   liveDirector[n===1?'CAPT':'FO']=value;
   if(p)try{
    p.publish('afds.director'+n,value,{quality:'VALID',origin:'TRAINING_SCENARIO'});
   }catch(e){sourceError=String(e?.message||e);owner=null;}
  }
  directorAtMs=now;
  const label=by('flightFccStatus');if(label)label.textContent=
   out?.modes?.autopilot+' · '+view.status+
   (view.reasons.length?' · '+view.reasons.join('; '):'')+
   ' · FD CAPT '+(view.fd.captain?'SHOW':'HIDDEN')+
   ' · FD FO '+(view.fd.firstOfficer?'SHOW':'HIDDEN');
 }
 function releaseDirector(){
  liveDirector={CAPT:null,FO:null};directorAtMs=0;
  if(owner)for(const topic of ['afds.director1','afds.director2'])
   try{owner.publish(topic,{enabled:false,source:'SCENARIO_STOPPED'},
     {quality:'UNKNOWN',origin:'TRAINING_SCENARIO',reason:'SCENARIO_STOPPED'});}catch(_){}
 }
 function follow(frame){
  const out=mcp(),res=guidance(frame,out,true);
  if(!res)return {actions:[],status:'NO_FCC'};
  return {actions:res.actions,altAcquireConfirmed:res.altAcquireConfirmed,
   altitudeHoldConfirmed:res.altitudeHoldConfirmed,status:res.status,
   reasons:res.reasons,fd:res.fd};
 }
 function disconnect(reason,source='SIMULATED_FCC'){
  const current=mcp();
  if(!/^(CMD|CWS)_[AB]$/.test(current?.modes?.autopilot||''))return false;
  const result=win.B737McpAFDSBridgeV1?.disconnectConfirmed?.({
   reason,source,confirmed:true});
  if(result?.lastAutopilotDisengagement?.reason===reason){
   lastAp={reason,source,timeMs:Date.now()};
   win.dispatchEvent(new CustomEvent('b737:autopilot-disengaged',{
    detail:{schema:'B737_AP_DISENGAGEMENT_V1',...lastAp}}));
   const label=by('flightFccDisconnect');if(label)label.textContent=reason;
   return true;
  }
  return false;
 }
 function protectFlight(frame){
  const now=Date.now();if(now-lastProtectionMs<200)return;
  lastProtectionMs=now;
  const a=mcp();if(!/^(CMD|CWS)_[AB]$/.test(a?.modes?.autopilot||''))return;
   // System-specific hydraulic failure is provided only by source-observed
  // hydraulic data. A simulated <500 PSI threshold is not an AFM trip value.
  // Read full ATA29 *system* pressure, including electric backup pumps.
  // ISN18's generic hydraulics.state currently exposes engine-driven pump
  // pressure only, which must NOT falsely trip an operating electric-pump-fed
  // hydraulic system when an engine is stopped.
  const hydraulicLab=win.B737HydraulicLabV1?.getOutput?.();
  const systemA=hydraulicLab?.pressurePsi?.A;
  const systemB=hydraulicLab?.pressurePsi?.B;
  const hydVerified=Number.isFinite(systemA)&&Number.isFinite(systemB);
  const raSignal=win.B737UnifiedAvionicsNetworkV1?.getSignal?.('airdata.radioAltitude1');
  const irs=win.B737IRSTrainerUnified?.getState?.();
  const left=irs?.units?.L,right=irs?.units?.R;
  const actualLeftFault=left?.phase==='FAULT'||left?.faultLight==='ON'||left?.fault===true;
  const actualRightFault=right?.phase==='FAULT'||right?.faultLight==='ON'||right?.fault===true;
  const obs={radioAltitudeFt:frame?.radioAltitudeFt??raSignal?.value?.heightFt??null,
   hydraulicAAvailable:faults.hydA?false:hydVerified?systemA>=500:null,
   hydraulicBAvailable:faults.hydB?false:hydVerified?systemB>=500:null,
   hydraulicsVerified:faults.hydA||faults.hydB||hydVerified,
   leftIrsFault:faults.irsL||actualLeftFault,
   rightIrsFault:faults.irsR||actualRightFault,
   irsVerified:faults.irsL||faults.irsR||actualLeftFault||actualRightFault,
   criticalSensorFailureVerified:faults.criticalSensor,
   criticalSensorFailed:faults.criticalSensor,
   raFailureVerified:faults.radioAlt||
    raSignal?.quality==='INVALID'&&raSignal.reason==='RADIO_ALTIMETER_FAILED',
   radioAltimeterInoperative:faults.radioAlt||
    raSignal?.quality==='INVALID'&&raSignal.reason==='RADIO_ALTIMETER_FAILED'};
  const v=Protection.evaluate(protect,a,obs,now);protect=v.state;
  if(v.disengage)disconnect(v.reason);
 }
 function confirmedHardware(reason,extra={}){
  const frame=flight(),output=mcp();
  if(!output)return false;
  const ra=win.B737UnifiedAvionicsNetworkV1?.getSignal?.('airdata.radioAltitude1');
  const input={...extra,radioAltitudeFt:frame?.radioAltitudeFt??ra?.value?.heightFt??null,
    hardware:{source:'COCKPIT_HARDWARE',reason,confirmed:true}};
  const result=Protection.evaluate(protect,output,input,Date.now());
  protect=result.state;
  return result.disengage&&disconnect(result.reason,'COCKPIT_HARDWARE');
 }
 // After FLARE capture the FCC commands the existing A/T engine servos
 // to IDLE during the last 27 ft. 0.42 is an openly TRAINING-only initial
 // lever fraction, not an AFM thrust schedule.
 function applyRetard(frame){
  const m=mcp(),ra=frame?.radioAltitudeFt;
  if(m?.dualApproach?.retard!==true||m?.dualApproach?.flareEngaged!==true||
      m?.controls?.atArm!==true||!Number.isFinite(ra))return;
  const now=performance.now();if(now-lastRetardAt<150)return;
  lastRetardAt=now;
  const value=Math.max(0,Math.min(.42,(ra/27)*.42));
  const engineOwner=win.B737ISNCockpitV1;
  for(const engine of ['engine1','engine2']){
   try{
    const result=engineOwner?.ilsRetardThrottleCommand?.({
     engine,value,controller:'B737_ILS_FCC_CH4_TRAINING'});
    retardFeedback=result?.accepted===true?'ISN_ECU_RETARD_ACTIVE':
     result?.reason||'ILS_RETARD_OWNER_NOT_READY';
   }catch(error){retardFeedback='ILS_RETARD_ERROR_'+String(error?.message||error);}
  }
 }
 // Hydraulic, IRS and electrical protections apply during any powered A/P
 // session, not only when instructor flight dynamics is actively loaded.
 win.setInterval(()=>protectFlight(flight()),400);
 win.setInterval(()=>{if(!isActive())refreshFmcGuidance(null);},1000);
 // Qualified scene telemetry shares the same MCP state as physical switches.
 // LVL CHG never derives climb/descent from the button alone; aircraft altitude
 // and observed engine idle establish A/T N1 versus RETARD -> ARM.
 function publishFlightObservation(frame){
  const out=mcp(),bridge=win.B737McpAFDSBridgeV1;
  if(!bridge?.observeFlight||out?.power!==true)return;
  const to=win.B737UnifiedTOGACh4V1?.getState?.();
  const radio=radioInput(frame,out).radio;
  const insideTakeoff=to?.phase==='TO';
  if(frame.airborne===true&&wasAirborne===false&&insideTakeoff)liftoffAt=frame.elapsedSec;
  if(frame.airborne===false)liftoffAt=null;
  wasAirborne=frame.airborne===true;
  const sinceLiftoff=frame.airborne&&Number.isFinite(liftoffAt)?
   Math.max(0,frame.elapsedSec-liftoffAt):null;
  const all=win.B737ISNCockpitV1?.getPropulsionSnapshot?.()?.engines;
  const observed=Object.values(all||{}).filter(e=>e?.running===true);
  const idle=observed.length>0&&observed.every(e=>Number.isFinite(e.throttle)&&e.throttle<=.06);
  // Training-only proxy: this simulator has a trim position but no
  // validated elevator/dual FCC trim feedback. Require an operational trim
  // channel, an in-range trim indication and stabilized positive climb.
  const trim=win.B737StabilizerTrim,units=trim?.get?.(),limits=trim?.limits?.('AUTOPILOT');
  const gaSingleChannelTrimReady=Number.isFinite(units)&&Array.isArray(limits)&&units>=limits[0]&&units<=limits[1]&&
   trim?.getCutouts?.().AUTOPILOT==='NORMAL'&&frame.radioAltitudeFt>=400&&frame.vsFpm>500&&
   Number.isFinite(to?.fdPitchDeg)&&Math.abs(frame.pitchDeg-to.fdPitchDeg)<=3;
  bridge.observeFlight({schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',
   confirmed:true,source:'SIMULATED_FCC',altitudeFt:frame.altitudeFt,
   radioAltitudeFt:frame.radioAltitudeFt,verticalSpeedFpm:frame.vsFpm,
   iasKt:frame.iasKt,pressureAltitudeFt:frame.altitudeFt,
   headingDeg:frame.trueHeadingDeg,bankDeg:frame.bankDeg,pitchDeg:frame.pitchDeg,
   secondsSinceLiftoff:sinceLiftoff,
   flightElapsedSec:frame.elapsedSec,onGround:frame.airborne===false,
   establishedEnroute:frame.phase==='AIRBORNE'&&!insideTakeoff,
   thrustIdleConfirmed:idle,gaSingleChannelTrimReady,
   stabTrimAutopilotNormal:win.B737StabilizerTrim?.getCutouts?.().AUTOPILOT!=='CUTOUT',
   navValid:radio?.valid===true,navKind:radio?.kind??'NONE',
   dualIlsValid:radio?.dualIlsValid===true,
   navCaptureConfirmed:radio?.navCaptureConfirmed===true,
   gsCaptureConfirmed:radio?.gsCaptureConfirmed===true,
   locDeviationDots:radio?.locDeviationDots??null,
   gsDeviationDots:radio?.gsDeviationDots??null,
   gsBelowDots:radio?.gsBelowDots??null});
 }
 win.addEventListener('b737:flight-scenario-state',e=>{
  const frame=e.detail;
  if(frame?.schema!=='B737_FLIGHT_SCENARIO_STATE_V1'||!isActive())return;
  refreshFmcGuidance(frame);publishFlightObservation(frame);
  applyRetard(frame);paintDirector(frame);protectFlight(frame);
 });
 win.addEventListener('b737:mcp-afds-state',()=>{
  const frame=flight();if(frame)paintDirector(frame);
 });
 win.addEventListener('b737:flight-scenario-loaded',()=>{continuity.reset();fallbackAxes={lateral:false,vertical:false};liftoffAt=null;wasAirborne=false;win.B737McpAFDSBridgeV1?.resetFlightEvidence?.();});
 win.addEventListener('b737:flight-scenario-stopped',()=>{
  continuity.reset();fallbackAxes={lateral:false,vertical:false};releaseDirector();win.B737McpAFDSBridgeV1?.resetFlightEvidence?.();fcc=Guidance.createState();protect=Protection.initial();last=null;liftoffAt=null;wasAirborne=false;fmcTrainer?.reset();sampleCache=null;sampleKey='';lastFmcSignature='';refreshFmcGuidance(null,true);
  directorServo={pitch:null,roll:null,lastMs:null};
 });
 win.addEventListener('b737:afds-hardware-disconnect',e=>{
  if(e.detail?.source==='MCP_HARDWARE'&&e.detail?.reason==='AP_DISENGAGE_BAR_DOWN')
   confirmedHardware('AP_DISENGAGE_BAR_DOWN');
 });
 win.addEventListener('b737:pilot-ap-disconnect',e=>{
  if(e.detail?.confirmed===true&&e.detail?.source==='COCKPIT_HARDWARE')
   confirmedHardware('CONTROL_WHEEL_AP_DISCONNECT');
 });
 win.addEventListener('b737:pilot-trim-command',e=>{
  if(e.detail?.confirmed===true&&e.detail?.source==='COCKPIT_HARDWARE')
   confirmedHardware('CONTROL_WHEEL_TRIM');
 });
 win.addEventListener('b737:stab-trim-autopilot-cutout',e=>{
  if(e.detail?.confirmed!==true||!['NORMAL','CUTOUT'].includes(e.detail.position))return;
  const cutout=e.detail.position==='CUTOUT';
  if(cutout)confirmedHardware('STAB_TRIM_AUTOPILOT_CUTOUT');
  win.B737McpAFDSBridgeV1?.observeFlight?.({
   schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',source:'SIMULATED_FCC',
   confirmed:true,stabTrimAutopilotNormal:!cutout
  });
 });
 win.addEventListener('b737:toga-pressed',e=>{
  if(e.detail?.confirmed===true&&e.detail?.source==='COCKPIT_HARDWARE')
   confirmedHardware('TOGA_BELOW_2000_RA',{touchdown:e.detail?.touchdown===true});
 });
 win.B737UnifiedFccFlightV1=Object.freeze({
  VERSION,follow,refreshFmcGuidance:()=>refreshFmcGuidance(flight(),true),getFmcGuidance:()=>{
   attachFmc();
   const n=win.B737UnifiedAvionicsNetworkV1,view=t=>n?.getSignalView?.(t)??n?.getSignal?.(t);
   const raw=view('fmc.guidance'),f=view('fmc.computed');
   const k=sessionAttached?sessionKey:win.B737AvionicsFmcComputerV1?.planKey?.(win.B737UnifiedFmc?.snapshot?.());
   return !lastFmc?.pendingLateral&&raw?.quality==='VALID'&&f?.quality==='VALID'&&f.value?.operational===true&&k&&raw.value?.sequence?.planKey===k&&f.value?.guidance?.sequence?.planKey===k?clone(raw.value):null;
  },
  getDirector:seat=>{
   const key=String(seat).toUpperCase()==='FO'?'FO':'CAPT';
   if(!isActive()||!directorAtMs||performance.now()-directorAtMs>1500)return null;
   return liveDirector[key]?{...liveDirector[key]}:null;
  },
  getILS:()=>radioInput(flight(),mcp()).radio,
  getRetardFeedback:()=>retardFeedback,
  getState:()=>({fcc:clone(fcc),protection:clone(protect),last:clone(last),
   lastDisengagement:mcp()?.lastAutopilotDisengagement??(lastAp?{...lastAp}:null),lastFmcModeDisengagement:mcp()?.lastFmcModeDisengagement??null,
   fmcContinuity:lastFmc?{lateralPending:lastFmc.pendingLateral===true,verticalPending:lastFmc.pendingVertical===true,lateralReason:lastFmc.lateralReason??null,verticalReason:lastFmc.verticalReason??null}:null,sourceError,faults:{...faults}}),
  disconnectConfirmed:confirmedHardware,protectionSample:sample=>{
   const result=Protection.evaluate(protect,mcp(),sample,Date.now());
   protect=result.state;
   return result.disengage?disconnect(result.reason):false;
  }});
})(window);

