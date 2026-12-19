/* FMC consumer/projection for the independent avionics topic network.
 * FCOM 11.20/11.30–32 evidence model. Does NOT move aircraft or fabricate radio fixes.
 */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737AvionicsFmcComputerV1=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const INPUTS=Object.freeze(['electrical.buses','electrical.fmcFeeds','irs.left','irs.right','airdata.adc1','airdata.adc2',
  'navigation.gps1','navigation.gps2','navigation.vor1','navigation.vor2','navigation.dme1','navigation.dme2','navigation.ils1','navigation.ils2',
  'fuel.quantity','fuel.pumps','flightcontext.state','apu.state','hydraulics.state',
  'propulsion.engine1','propulsion.engine2','pneumatics.state','antiice.state',
  'aircraft.airground','environment.tat','clock.utc','crew.flightplan','aircraft.profile',
  'mcp.state','afds.state','autothrottle.state','fmc.guidance','navigation.database','performance.database','datalink.acars','cb.observations']);
 const copy=x=>JSON.parse(JSON.stringify(x));
 const valid=x=>x?.quality==='VALID';
 const FUEL_CHECK='CHECK FMC FUEL QUANTITY',FUEL_CHECK_DROP_KG=675,FUEL_CHECK_DELAY_MS=120000;
 // SHI Classic FCOM 11.32.4–5: the trainer uses the documented kg effectivity.
 // Ignore the ECU fallback explicitly identified as not a summation source.
 const verifiedFuelKg=record=>valid(record)&&record.value?.source!=='ISN09_12_SIMULATED_TANKS_NOT_A_VERIFIED_FUEL_SUMMATION_UNIT'&&
  Number.isFinite(record.value?.totalKg)&&record.value.totalKg>=0?record.value.totalKg:null;
 function monitorFuel(previous,{fuelKg,onGround,powered,nowMs,flightElapsedSec}){
  if(powered!==true||onGround!==false||!Number.isFinite(nowMs))return null;
  const simulationClock=Number.isFinite(flightElapsedSec),time=simulationClock?flightElapsedSec*1000:nowMs;
  // Do not carry comparisons across an instructor scenario restart or a
  // switched clock. A confirmed discrepancy stays latched for the flight.
  const baseline=previous?.simulationClock===simulationClock&&time>=previous.time?previous:null;
  if(baseline?.alert)return {...baseline,time};
  if(!Number.isFinite(fuelKg))return null;
  let next={fuelKg,simulationClock,time,baselineKg:null,detectedAtMs:null,alert:false};
  if(!baseline)return next;
  if(Number.isFinite(baseline.detectedAtMs)&&baseline.baselineKg-fuelKg>FUEL_CHECK_DROP_KG){
   return {...next,baselineKg:baseline.baselineKg,detectedAtMs:baseline.detectedAtMs,
    alert:time-baseline.detectedAtMs>=FUEL_CHECK_DELAY_MS};
  }
  // Compare established consecutive samples; do not turn accumulated normal
  // fuel consumption over the whole flight into a single discrepancy.
  if(baseline.fuelKg-fuelKg>FUEL_CHECK_DROP_KG)next={...next,baselineKg:baseline.fuelKg,detectedAtMs:time};
  return next;
 }
 // Canonical identity is for the executed plan AND PERF entries; pending edits
 // intentionally do not invalidate ACT guidance. Deterministic across seats.
 function planKey(s){
  if(s?.routeActivated!==true)return null;
  return JSON.stringify([s.routeRevision??0,s.originResetRevision??0,Object.entries(s.active||{}).sort(([a],[b])=>a.localeCompare(b))]);
 }
 function accuracy(session,seq,phase,onGround,fix){
  const manual=Number(session?.active?.RNP_MANUAL_NM);
  const automatic=(onGround===true?1:({APP:.5,SID:1,STAR:1,RTE:2})[seq?.remainingLegs?.[0]?.kind]??
    ({TAKEOFF:1,CLIMB:2,CRUISE:2,DESCENT:2,APPROACH:.5})[phase])??null;
  const rnp=Number.isFinite(manual)&&manual>0?manual:automatic;
  const a=fix?.value?.anpNm,anp=Number.isFinite(a)&&a>0?a:null;
  return {rnpNm:rnp,anpNm:anp,rnpSource:Number.isFinite(manual)&&manual>0?'MANUAL':'TRAINING_PHASE_DEFAULT',
   anpSource:anp!==null?fix.topic:null,status:rnp===null||anp===null?'UNKNOWN':anp>rnp?'EXCEEDED':'WITHIN_RNP'};
 }
 // A projection, not a second FMC: both CDU seats receive the same source
 // snapshot but verify that calculated values belong to their executed plan.
 function pageInputs(record,state){
  const value=valid(record)?record.value:null;
  if(!value||value.operational!==true||value.failed===true)return null;
  const route=value.route,matching=state?.routeActivated===true&&route?.active===true&&
   route.origin===(state.active?.ORIGIN||'')&&route.dest===state.active?.DEST&&
   route.routeRevision===(state.routeRevision??0)&&route.planKey===planKey(state);
  return {position:value.position?.quality==='VALID'?value.position:null,airData:value.airData,
   positionShift:value.positionShift??null,motion:value.motion,fuel:value.fuel,flightPhase:value.flightPhase,clockUtcMs:value.clockUtcMs??null,irsReference:value.irsReference??null,radioUpdate:value.radioUpdate??null,navigationAccuracy:value.navigationAccuracy,anpSampleEligible:value.anpSampleEligible===true,
   fmcFeeds:value.fmcFeeds,approachReference:value.approachReference??null,approachNavigation:matching?value.approachNavigation??null:null,takeoffReference:value.takeoffReference??null,normalLimits:value.normalLimits??null,turbulenceReference:value.turbulenceReference??null,climbReference:value.climbReference??null,sourceQuality:value.sourceQuality,alerts:matching?value.alerts??[]:(value.alerts??[]).filter(x=>x===FUEL_CHECK||x===value.softwareException?.alert),
   route,routeMatches:matching,predictions:matching?value.predictions:null,progressMod:matching?value.progressMod??null:null,
   trainingPerformance:matching?value.trainingPerformance:null,engineOut:value.engineOut??null,
   guidance:matching?value.guidance:null,sequence:matching?value.guidance?.sequence??null:null,progressEstimate:matching?value.progressEstimate??null:null,
   rta:matching?value.rta:null};
 }
 const coord=v=>v&&Number.isFinite(v.lat)&&v.lat>=-90&&v.lat<=90&&Number.isFinite(v.lon)&&v.lon>=-180&&v.lon<=180;
 // Classic FCOM §11.42 POS SHIFT: relative measurements from qualified
 // sources. A crew correction changes the FMC estimate, never the sensor.
 const posShiftRadians=Math.PI/180, nmRadius=3440.065;
 const norm360=x=>((x%360)+360)%360;
 function posShiftVector(from,to){
  if(!coord(from)||!coord(to))return null;
  const a=from.lat*posShiftRadians,b=to.lat*posShiftRadians,d=(to.lon-from.lon)*posShiftRadians;
  const rad=2*Math.asin(Math.min(1,Math.sqrt(Math.sin((b-a)/2)**2+Math.cos(a)*Math.cos(b)*Math.sin(d/2)**2)));
  const bearing=norm360(Math.atan2(Math.sin(d)*Math.cos(b),Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d))/posShiftRadians);
  return {trueDeg:bearing,distanceNm:nmRadius*rad};
 }
 function posShiftDestination(from,vector){
  const a=from.lat*posShiftRadians,b=from.lon*posShiftRadians,dir=vector.trueDeg*posShiftRadians,d=vector.distanceNm/nmRadius;
  const lat=Math.asin(Math.min(1,Math.max(-1,Math.sin(a)*Math.cos(d)+Math.cos(a)*Math.sin(d)*Math.cos(dir))));
  const lon=b+Math.atan2(Math.sin(dir)*Math.sin(d)*Math.cos(a),Math.cos(d)-Math.sin(a)*Math.sin(lat));
  return {lat:lat/posShiftRadians,lon:norm360(lon/posShiftRadians+180)-180};
 }
 function projectPositionShift({position,irs,radioUpdate,inputs,session,operational,onGround,elapsedSec,altitudeFt}){
  if(!operational||onGround!==false||position?.quality!=='VALID')return {position,status:null};
  const original={lat:position.latitudeDeg,lon:position.longitudeDeg};
  if(!coord(original))return {position,status:null};
  const selectedIrs=irs?.topic==='irs.left'?'L':irs?.topic==='irs.right'?'R':null;
  const active=session?.posShiftApplied;
  const hasElapsed=Number.isFinite(elapsedSec),frameTime=hasElapsed?elapsedSec:null;
  const sameFlight=x=>x?.elapsedSec===null||hasElapsed&&Number.isFinite(x?.elapsedSec)&&x.elapsedSec<=elapsedSec;
  const sameOrigin=x=>(x?.originResetRevision??0)===(session?.originResetRevision??0);
  const correction=active?.referenceSource===position.source&&sameOrigin(active)&&sameFlight(active)&&
   Number.isFinite(active.trueDeg)&&active.trueDeg>=0&&active.trueDeg<360&&Number.isFinite(active.distanceNm)&&
   active.distanceNm>=0&&active.distanceNm<=Math.PI*nmRadius&&typeof active.id==='string';
  const base=correction?posShiftDestination(original,active):original;
  const shifted=correction?{...position,latitudeDeg:base.lat,longitudeDeg:base.lon,method:'CREW_POS_SHIFT',posShiftSource:active.key}:position;
  const sensor=key=>{
   const rec=inputs['irs.'+key],v=rec?.value;
   return valid(rec)&&v?.mode==='NAV'&&v.phase==='NAV_READY'&&v.powered===true&&v.positionValid===true&&coord(v)?v:null;
  };
  const L=sensor('left'),R=sensor('right');
  const currentIrs=(selectedIrs==='R'?R:L)??L??R;
  // Current Classic trainer mode is MAG. TRUE is only used when the
  // selected reference explicitly reports a TRUE mode.
  const refMode=currentIrs?.magneticVariationMode==='TRUE'||currentIrs?.headingReference==='TRUE'?'TRUE':'MAG';
  const wmm=refMode==='MAG'&&!Number.isFinite(currentIrs?.magneticVariationDeg)?
   globalThis.B737WMM2025V1?.evaluate?.({lat:base.lat,lon:base.lon,altitudeFt:Number.isFinite(altitudeFt)?altitudeFt:0}):null;
  const variation=refMode==='TRUE'?0:Number.isFinite(currentIrs?.magneticVariationDeg)?currentIrs.magneticVariationDeg:wmm?.valid===true?wmm.declinationDeg:null;
  const radio=radioUpdate?.fixComputed===true&&coord(radioUpdate.fix)?radioUpdate.fix:null;
  const shifts={};
  for(const [key,source] of Object.entries({IRS_L:L,IRS_R:R,RADIO:radio})){
   const shown=posShiftVector(base,source),offset=posShiftVector(original,source);
   if(shown&&offset&&Number.isFinite(variation)){
    shifts[key]={bearingDeg:norm360(shown.trueDeg-variation),distanceNm:shown.distanceNm,
     offset,source:{lat:source.lat,lon:source.lon}};
   }
  }
  return {position:shifted,status:{selectedIrs,referenceMode:refMode,referenceSource:position.source,shifts,
   elapsedSec:frameTime,originResetRevision:session?.originResetRevision??0,appliedId:correction?active.id:null}};
 }
 // FCOM 11.31.1–2 (PDF 1490–91), approach/go-around 1533–35.
 // This state machine observes the trainer's actual owners; does not drive the FCC.
 const initialPhase=()=>({phase:null,revision:0,reason:'NO_CONFIRMED_PHASE_HISTORY'});
 function advancePhase(previous,e={}){
  const s=previous||initialPhase();
  if(e.power!==true)return {phase:null,revision:s.revision+(s.phase!==null?1:0),reason:'FMC_POWER_UNAVAILABLE'};
  if(e.onGround!==true&&e.onGround!==false)return s;
  const set=(phase,reason)=>phase===s.phase?s:{phase,revision:s.revision+1,reason};
  if(e.reset===true||s.phase===null){
   if(e.onGround===true&&e.scenarioPhase!=='LANDING_ROLL')return set('PREFLIGHT','POWERED_ON_GROUND');
   return set(null,'AIRBORNE_INITIALIZATION_REQUIRES_PHASE_EVIDENCE');
  }
  if(s.phase==='FLIGHT_COMPLETE')return e.onGround&&e.newFlight===true?set('PREFLIGHT','NEW_FLIGHT'):s;
  if(s.phase==='PREFLIGHT'&&e.togaTakeoff===true)return set('TAKEOFF','TOGA_SELECTED');
  if(s.phase==='TAKEOFF'&&e.climbThrustSelected===true&&e.onGround===false)return set('CLIMB','CLIMB_THRUST_SELECTED');
  if(s.phase==='CLIMB'&&e.topOfClimb===true&&e.onGround===false)return set('CRUISE','TOP_OF_CLIMB');
  if(s.phase==='CRUISE'&&e.descentStarted===true&&e.onGround===false)return set('DESCENT','DESCENT_INITIATED');
  if((s.phase==='APPROACH'||s.phase==='DESCENT')&&e.goAround===true&&e.onGround===false)return set('CLIMB','GO_AROUND_ACTIVE_CLIMB');
  if(s.phase==='DESCENT'&&e.approachEntry===true&&e.onGround===false)return set('APPROACH','SELECTED_APPROACH_ENTRY');
  if(['CLIMB','CRUISE','DESCENT','APPROACH','TAKEOFF'].includes(s.phase)&&e.landed===true&&e.onGround===true)return set('FLIGHT_COMPLETE','LANDING_CONFIRMED');
  return s;
 }
 function project(network,phaseState=null,observations=null){
  const read=t=>typeof network.readView==='function'?network.readView(t):network.read(t),inputs=Object.fromEntries(INPUTS.map(t=>[t,read(t)]));
  const issues=[],data={};
  const pick=(arr)=>{
   const found=arr.map(t=>inputs[t]).find(x=>valid(x));
   return found||null;
  };
  const gps=['navigation.gps1','navigation.gps2'].map(t=>inputs[t]).find(x=>valid(x)&&coord(x.value)&&x.value.fixValid===true)||null;
  const irs=['irs.left','irs.right'].map(t=>inputs[t]).find(x=>valid(x)&&coord(x.value)&&x.value.positionValid===true&&
   (x.value.mode===undefined||x.value.mode==='NAV')&&(x.value.phase===undefined||x.value.phase==='NAV_READY')&&x.value.powered!==false)||null;
  const adc=pick(['airdata.adc1','airdata.adc2']);
  const fuel=inputs['fuel.quantity'],plan=inputs['crew.flightplan'],feeds=inputs['electrical.fmcFeeds'];
  const radioCandidates=['navigation.dme1','navigation.dme2','navigation.vor1','navigation.vor2','navigation.ils1','navigation.ils2'].filter(t=>valid(inputs[t]));
  const gpsFix=gps&&coord(gps.value)&&gps.value.fixValid===true;
  const irsFix=irs&&coord(irs.value)&&irs.value.positionValid===true;
  const fix=gpsFix?gps:irsFix?irs:null;
  data.position=fix?{latitudeDeg:fix.value.lat,longitudeDeg:fix.value.lon,source:fix.topic,
    origin:fix.origin,quality:'VALID',method:gpsFix?'GPS_UPDATE':'IRS_REFERENCE'}:
    {latitudeDeg:null,longitudeDeg:null,source:null,quality:'UNKNOWN',method:'NO_VALID_POSITION'};
  const tuned=channel=>{
   const record=inputs['navigation.dme'+channel];if(!valid(record))return null;
   const v=record.value,seat=channel===1?'CAPT':'FO',selected=globalThis.B737UnifiedVHFNavControlsV1?.getState?.(seat);
   if(!/^[A-Z0-9]{1,5}$/.test(v?.stationIdent??'')||!Number.isFinite(v?.tunedFrequencyMHz)||selected?.activeFrequencyKhz!==Math.round(v.tunedFrequencyMHz*1000))return null;
   return {quality:'VALID',ident:v.stationIdent,frequencyMHz:v.tunedFrequencyMHz,tuning:selected?.mode==='auto'?'A':'M',usedForPosition:false};
  };
  data.radioUpdate={left:tuned(1),right:tuned(2),availableCandidates:radioCandidates,fixComputed:false,positionApplied:false,
    reason:'RADIO_FIX_REQUIRES_VALIDATED_NAVAID_GEOMETRY_AND_TUNING'};
  if(!fix)issues.push('POSITION_SOURCE_MISSING');
  data.airData=adc?{source:adc.topic,pressureAltitudeFt:adc.value.pressureAltitudeFt??null,
    casKt:adc.value.casKt??null,tasKt:adc.value.tasKt??null,mach:adc.value.mach??null,
    satC:adc.value.satC??null,origin:adc.origin,quality:'VALID'}:
    {source:null,quality:'UNKNOWN'};
  if(!adc)issues.push('ADC_SIGNAL_MISSING');
  data.trainingFlightContext=valid(inputs['flightcontext.state'])?{
   pressureAltitudeFt:inputs['flightcontext.state'].value.pressureAltitudeFt??null,
   iasKt:inputs['flightcontext.state'].value.iasKt??null,
   oatC:inputs['flightcontext.state'].value.oatC??null,
   origin:inputs['flightcontext.state'].origin,
   note:'TRAINING_REFERENCE_NOT_AN_ADC_INPUT'}:{quality:'UNKNOWN'};

  const fuelKg=verifiedFuelKg(fuel);
  data.fuel=fuelKg!==null?{totalKg:fuelKg,totalLb:fuel.value.totalLb??null,
    source:fuel.topic,origin:fuel.origin,quality:'VALID'}: {totalKg:null,totalLb:null,source:null,quality:'UNKNOWN'};
  if(fuelKg===null)issues.push('FUEL_SUMMATION_MISSING');
  const fmcFeed=valid(feeds)?feeds.value:null;
  const primary=fmcFeed?.FMC1?.feed??'UNKNOWN',secondary=fmcFeed?.FMC2?.feed??'UNKNOWN';
  data.fmcFeeds={FMC1:primary,FMC2:secondary,provenance:feeds?.origin||'UNVERIFIED'};
  const provenPower=[primary,secondary].includes('PRESENT');
  const session=globalThis.B737UnifiedFmc?.snapshot?.();
  const softwareException=session?.softwareException??null;
  const softwareOffline=['RESTARTING','SHUTDOWN'].includes(softwareException?.status);
  const softwareDegraded=softwareException?.status==='DEGRADED';
  const operational=!softwareOffline&&fmcFeed?.failed!==true&&(provenPower||fmcFeed?.trainingEfisSupply===true||
   (fmcFeed?.modeledSupply===true&&[primary,secondary].includes('UNKNOWN')));
  const powerReady=!softwareOffline&&provenPower&&fmcFeed?.failed!==true;
  if(!powerReady)issues.push('FMC_EQUIPMENT_FEED_NOT_PROVEN_PRESENT');
  const radioSolver=globalThis.B737TrainingRadioPositionV1,stations=globalThis.B737IranRadioNavaidsV1?.STATIONS;
  if(operational&&radioSolver?.canUseFmcRadioPower(fmcFeed)&&stations){
   const controls=['CAPT','FO'].map(s=>globalThis.B737UnifiedVHFNavControlsV1?.getState?.(s));
   const radio=radioSolver.solve({records:inputs,controls,stations,anchor:irsFix?irs.value:gpsFix?gps.value:null,
    altitudeFt:adc?.value?.pressureAltitudeFt??null,now:Date.now()});
   const applied=radio.fixComputed&&!gpsFix&&!!irsFix;
   data.radioUpdate={...radio,availableCandidates:radioCandidates,positionApplied:applied,
    ...(radio.fixComputed?{reason:applied?'TRAINING_RADIO_POSITION_UPDATE':'GPS_POSITION_PREFERRED'}:{})};
   for(const [i,side] of ['left','right'].entries()){
    const recv=data.radioUpdate[side]??tuned(i+1);
    data.radioUpdate[side]=recv?{...recv,usedForPosition:!!(applied&&radio.channels.includes(i))}:null;
   }
   const loc=!gpsFix&&irsFix?radioSolver.locCorrection({records:inputs,controls,anchor:irs.value,now:Date.now()}):null;
   if(loc){
    const side=loc.channel===0?'left':'right';
    data.radioUpdate={...data.radioUpdate,positionApplied:true,fixComputed:false,method:'LOC_CROSS_COURSE',
     fix:null,channels:[loc.channel],localizer:loc,reason:'TRAINING_LOC_CROSS_COURSE_ONLY'};
    for(const s of ['left','right'])if(data.radioUpdate[s])data.radioUpdate[s].usedForPosition=false;
    data.radioUpdate[side]={quality:'VALID',ident:loc.ident,frequencyMHz:loc.frequencyMHz,
     tuning:'M',mode:'LOC',usedForPosition:true};
    data.position={latitudeDeg:loc.position.lat,longitudeDeg:loc.position.lon,source:'TRAINING_IRS_LOC',
     origin:'TRAINING_SCENARIO',quality:'VALID',method:'LOC_CROSS_COURSE'};
   }else if(applied)data.position={latitudeDeg:radio.fix.lat,longitudeDeg:radio.fix.lon,source:'TRAINING_RADIO',
    origin:'TRAINING_SCENARIO',quality:'VALID',method:radio.method};
  }
  const route=valid(plan)?plan.value:{};
  const active=route?.active===true&&(!route.origin||/^[A-Z]{4}$/.test(route.origin))&&
   /^[A-Z]{4}$/.test(route.dest||'')&&route.origin!==route.dest;
  data.route={origin:route?.origin||'',dest:route?.dest||'',active,legsVerified:route?.legsVerified===true,
   displayRoute:operational&&active?route?.displayRoute??null:null,
   discontinuitiesUnknown:route?.discontinuitiesUnknown!==false,routeRevision:route?.routeRevision??null,planKey:route?.planKey??null,source:valid(plan)?plan.origin:'UNVERIFIED'};
  if(!active||!data.route.legsVerified||data.route.discontinuitiesUnknown)issues.push('ROUTE_LEGS_NOT_AUDITED');
  const velocity=operational&&fix&&Number.isFinite(fix.value.trackDeg)&&Number.isFinite(fix.value.gsKt)?fix.value:null;
  const motion=velocity?{trueTrackDeg:velocity.trackDeg,gsKt:velocity.gsKt,
   verticalSpeedFpm:Number.isFinite(fix.value.verticalSpeedFpm)?fix.value.verticalSpeedFpm:null,
   windFromDeg:velocity.windFromDeg??null,windKt:velocity.windKt??null,source:fix.topic}:null;
  const mcp=inputs['mcp.state'];data.mcp=valid(mcp)?{altitudeFt:mcp.value.altitudeFt??null,
    selectedSpeedKt:mcp.value.selectedSpeedKt??null,source:mcp.origin}:{quality:'UNKNOWN'};
  data.autoflight={mcp:valid(mcp),afds:valid(inputs['afds.state']),
   autothrottle:valid(inputs['autothrottle.state']),
   autothrottleActive:valid(inputs['autothrottle.state'])?inputs['autothrottle.state'].value.active??null:null,
   semantics:'MCP_AFDS_AT_FLAGS_ARE_SOURCE_AVAILABILITY_NOT_SYSTEM_ACTIVITY',commandsIssued:false};
  if(!valid(inputs['navigation.database']))issues.push('NAV_DATABASE_SOURCE_NOT_VERIFIED');
  if(!valid(inputs['performance.database']))issues.push('PERFORMANCE_DATABASE_SOURCE_NOT_VERIFIED');
  data.predictions={fuelAtDestinationKg:null,topOfDescentNm:null,optimumAltitudeFt:null,
   n1TargetPercent:null,quality:'UNKNOWN',reason:'NO_VALIDATED_PERFORMANCE_AND_FLIGHT_MODEL'};
  const ready=powerReady&&!!fix&&active&&data.route.legsVerified&&!data.route.discontinuitiesUnknown;
  // One simulation owner (FCC runtime) computes the trajectory; FMC only projects
  // a fresh result for the currently EXECuted route. Never reuse a previous route.
  const host=typeof globalThis==='object'?globalThis:null;
  const live=valid(inputs['fmc.guidance'])?inputs['fmc.guidance'].value:null;
  const seq=live?.sequence, age=Date.now()-live?.observedAtMs;
  const current=!!(operational&&active&&data.route.planKey&&
   seq?.origin===data.route.origin&&seq?.dest===data.route.dest&&
   seq?.planKey===data.route.planKey&&seq?.routeRevision===data.route.routeRevision&&Number.isFinite(age)&&age>=0&&age<2000);
  const projection=current&&!!fix;
  const training=projection&&!!route.origin&&live.fmcTrackValid===true;
  const sequence=current?seq:null;
  if(sequence){const rows=[...(sequence.flownLegs??[]),...(sequence.remainingLegs??[])];data.route.hasDiscontinuity=rows.some(x=>x.type==='GAP');data.route.legsVerified=rows.length>0&&rows.every(x=>['FIX','ALTITUDE','DME','RADIAL'].includes(x.type));data.route.discontinuitiesUnknown=false;data.route.verification='SIMULATOR_TYPED_EXECUTED_LEGS';}
  const navActive=training?{ident:live.activeIdent,index:live.activeIndex,distanceNm:live.distanceNm,
   courseTrueDeg:live.courseTrueDeg,bearingTrueDeg:live.bearingTrueDeg,crossTrackNm:live.crossTrackNm,position:live.position}:null;
  const vertical=!softwareDegraded&&current&&!!fix&&live.fmcVerticalValid===true&&mcp?.value?.verticalMode==='VNAV';
  const forecast=live?.performance;
  const performance=!softwareDegraded&&current&&forecast&&forecast.origin===data.route.origin&&forecast.dest===data.route.dest&&
   forecast.routeRevision===data.route.routeRevision?forecast:null;
  const ground=inputs['aircraft.airground'];
  const systems=Object.fromEntries(['antiice.state','environment.tat','pneumatics.state','cb.observations','navigation.database','performance.database','propulsion.engine1','propulsion.engine2','apu.state','hydraulics.state','fuel.pumps','autothrottle.state','afds.state'].map(t=>[t,inputs[t]]));
  const scenario=host?.B737UnifiedFlightScenarioV1;
  const frame=scenario?.getDiagnostics?.()?.active===true?scenario.getState?.():null;
  const scenarioPhase=frame?.phase??null;
  const anpSampleEligible=operational&&!!frame&&fix?.quality==='VALID'&&fix.value.anpNm===undefined&&fix.value.anpQuality===undefined;
  const onGround=valid(ground)&&typeof ground.value?.onGround==='boolean'?ground.value.onGround:null;
  const positionShift=projectPositionShift({position:data.position,irs,radioUpdate:data.radioUpdate,inputs,session,operational,
   onGround,elapsedSec:frame?.elapsedSec,altitudeFt:data.airData.pressureAltitudeFt});
  data.position=positionShift.position;
  const verticalPhase=!softwareDegraded&&current&&live.fmcVerticalValid===true?live.vertical?.phase??null:null;
  // Do not infer an FMC approach/go-around phase from altitude or a generic
  // AIRBORNE label. The source state and planned vertical phase stay distinct.
  const toga=host?.B737UnifiedTOGACh4V1?.getState?.();
  const crz=String(session?.active?.CRZ_ALT??'');
  const match=/^(FL)?(\d{2,5})$/.exec(crz);
  const cruiseFt=match?Number(match[2])*(match[1]?100:1):null;
  const altitude=frame?.altitudeFt??data.airData?.pressureAltitudeFt??data.trainingFlightContext?.pressureAltitudeFt,vs=frame?.vsFpm??frame?.verticalSpeedFpm;
  // ENGINE OUT predictions are independent from a route; no real failure is manufactured by CDU selection.
  const eo=host?.B737QrhOeiV1,prop={engines:Object.fromEntries([1,2].map(n=>['engine'+n,valid(inputs['propulsion.engine'+n])?inputs['propulsion.engine'+n].value:null]))},actualSide=eo?.failedSide(prop,onGround===false)??null;
  const eoInput=eo?.flightInputs(session,frame,network);
  const approachVariant=eo?.runtimeContext?.('LT',{},network)?.variant;
  const a=session?.active??{},manualLandingWeight=String(a.LANDING_WEIGHT??'').trim();
  const zfw=/^\d{2,3}(?:\.\d+)?$/.test(String(a.ZFW??''))?Number(a.ZFW)*1000:null;
  const destFuel=performance?.quality==='TRAINING_ESTIMATE'&&performance.complete===true?performance.fuelAtDestinationKg:null;
  const predictedMass=Number.isFinite(zfw)&&Number.isFinite(destFuel)&&destFuel>=0?zfw+destFuel:null;
  const landingMass=eoInput?.massKg;
  const massSource='CURRENT_WEIGHT';
  const qr=host?.B737QrhNormalV1;
  const left=eo?.runtimeContext?.('RT',{},network),right=eo?.runtimeContext?.('LT',{},network);
  const engines=Object.values(prop.engines).every(p=>typeof p?.running==='boolean')?Object.values(prop.engines).filter(p=>p.running).length:null;
  const n1Input={alt_ft:eoInput?.altitudeFt,tat_c:eoInput?.tatC,engines,packs:left?.packs===right?.packs?left?.packs:null,engine_ai:left?.engineAI===right?.engineAI?left?.engineAI:null,wing_ai:left?.wingAI===right?.wingAI?left?.wingAI:null};
  const normalLimits=operational&&qr&&approachVariant?{GA:qr.n1(approachVariant,'GA',n1Input),CLB:qr.n1(approachVariant,'CLB',n1Input)}:null;
  const approachNavigation=operational?host?.B737CduSgBridgeV1?.approachReference?.(host?.B737CduSgRouteV1?.snapshot?.(),session)??null:null;
  const approachReference=operational&&qr&&approachVariant&&Number.isFinite(landingMass)?{variant:approachVariant,massKg:landingMass,massSource,predictedLandingMassKg:predictedMass,source:'QRH_REV06_CALCULATOR',gaN1:normalLimits?.GA??null,speeds:Object.fromEntries([15,30,40].map(f=>[f,qr.vref(approachVariant,landingMass,f)]))}:null;
  const oat=/^([+-]?\d+)(?:°?C)?$/i.exec(String(a.OAT??'').trim()),departure=onGround===true?host?.B737PerformanceEngineV07?.takeoffContext?.(a.ORIGIN,oat?{oatC:Number(oat[1])}:{}):null;
  const climbReference=operational?host?.B737FmcTrainingGuidanceV1?.climbReference?.(a,eoInput?.massKg,eoInput?.altitudeFt,null)??null:null;
  const takeoffReference=operational&&departure?.departureMatched!==false&&departure?.onGround===true&&qr&&approachVariant&&Number.isFinite(eoInput?.massKg)?qr.takeoff(approachVariant,{massKg:eoInput.massKg,flaps:Number(a.FLAPS||5),altFt:departure.altFt,oatC:departure.oatC}):null;
  const engineOut=operational&&eo?{actualSide,options:Object.fromEntries(['LT','RT'].map(side=>[side,(()=>{const context=eo.runtimeContext(side,eoInput,network),r=eo.evaluate(context);const profile=host?.B737AircraftProfileStore?.get?.(),model=profile?.aircraftModel,rating=host?.B737PerformanceEngineV07?.selectedRating?.(model)??profile?.ratingLbf;
    const provider=model==='737-400'&&Number.isFinite(context.massKg)&&Number.isFinite(context.isa)&&typeof context.engineAI==='boolean'&&typeof context.wingAI==='boolean'&&context.packs==='AUTO'?host?.B737TrajectoryPerformanceV2?.make({model,rating,weightKg:context.massKg,isa:context.isa,engines:1,engineAI:context.engineAI,wingAI:context.wingAI}):null;
    const lim=provider?.altitudeLimits?.(),ceiling=lim?.native===true&&Number.isFinite(lim.engineOutCeilingFt)?{altitudeFt:lim.engineOutCeilingFt,source:lim.source,simulationOnly:true}:null;return {...r,continuousPoint:eo.point(context),alternateCeiling:ceiling};})()])),routePrediction:current&&actualSide&&forecast?.actualFailedSide===actualSide&&forecast?.engineOut?.failedSide===actualSide?forecast.engineOut:null,livePerformance:actualSide?frame?.propulsion?.oeiPerformance??null:null}:null;
  const descentMode=mcp?.value?.verticalMode;
  const evidence={power:operational,onGround,scenarioPhase,
   togaTakeoff:toga?.phase==='TO'&&toga.presses>0,
   climbThrustSelected:toga?.n1SelectedAfterArm===true||toga?.thrustDemand==='CLIMB_LIMIT',
   topOfClimb:current&&Number.isFinite(altitude)&&Number.isFinite(cruiseFt)&&Math.abs(altitude-cruiseFt)<=50,
   descentStarted:current&&((verticalPhase==='DESCENT'&&Number.isFinite(vs)&&vs<0)||
    (['LVL CHG','V/S','VS'].includes(descentMode)&&Number.isFinite(vs)&&vs<0&&Number.isFinite(mcp?.value?.altitudeFt)&&mcp.value.altitudeFt<altitude)),
   approachEntry:current&&!!live.approachEntry&&Number.isFinite(live.approachEntry.distanceNm)&&live.approachEntry.distanceNm<=2,
   goAround:toga?.phase==='GA'&&toga.presses>0&&Number.isFinite(frame?.radioAltitudeFt)&&frame.radioAltitudeFt<2000,
   landed:scenarioPhase==='LANDING_ROLL'&&onGround===true,
   newFlight:scenarioPhase==='GROUND_READY'&&onGround===true&&session?.routeActivated===true};
  const phase=advancePhase(phaseState,evidence);
  const flightPhase={...phase,quality:phase.phase!==null?'TRAINING_OBSERVATION':'UNKNOWN',
   onGround:operational?onGround:null,scenarioPhase:operational?scenarioPhase:null,
   verticalPhase:operational?verticalPhase:null,source:'AIRGROUND_SCENARIO_AND_FCC'};
  // FCOM SHI 11.31.15: terminal, en-route and approach requirements.
  // ANP is independent of route cross-track error or a healthy fix flag.
  const navigationAccuracy=operational?accuracy(session??{active:{RNP_MANUAL_NM:route.rnpManualNm}},sequence,phase.phase,onGround,fix):
   {rnpNm:null,anpNm:null,status:'UNKNOWN'};
  const turbAltitude=Number.isFinite(eoInput?.altitudeFt)?Math.round(eoInput.altitudeFt/100)*100:null;
  const turbulenceReference=operational&&onGround===false&&engines===2&&Number.isFinite(frame?.flapActual)&&frame.flapActual<=.05&&approachVariant?
   qr?.turbulence?.(approachVariant,{massKg:eoInput?.massKg,altFt:turbAltitude})??null:null;
  const alerts=operational&&softwareException?.alert?[softwareException.alert]:[];
  if(observations){
   observations.fuel=monitorFuel(observations.fuel,{fuelKg,onGround,powered:operational,
    nowMs:observations.nowMs,flightElapsedSec:frame?.elapsedSec});
   if(observations.fuel?.alert)alerts.push(FUEL_CHECK);
  }
  if(navigationAccuracy.status==='EXCEEDED')alerts.push('UNABLE REQD NAV PERF-RNP');
  const reserve=['TRAINING_ESTIMATE','QRH_OEI_ADVISORY'].includes(performance?.quality)?performance.reserveWarnings??[]:[];
  for(const warning of reserve)if(typeof warning==='string'&&!alerts.includes(warning))alerts.push(warning);
  if(!softwareDegraded&&current&&live.rta?.status==='UNABLE RTA')alerts.push('UNABLE RTA');
  // Forecast comes from the same FCC trajectory, even on partial routes;
  // never display a destination/fuel estimate beyond a discontinuity.
  if(performance?.quality==='TRAINING_ESTIMATE'){
   data.predictions={quality:'VALID',modelQuality:'TRAINING_ESTIMATE',source:performance.source,origin:performance.origin,dest:performance.dest,routeRevision:performance.routeRevision,from:sequence?.lastPassed??null,
    waypoints:performance.waypoints??[],active:performance.active??null,next:performance.next??null,altitudeChange:performance.altitudeChange??null,transitionAltitudeFt:performance.transitionAltitudeFt??null,guidance:performance.guidance??null,optimumAltitudeFt:performance.optimumAltitudeFt??null,topOfDescentNm:performance.topOfDescentNm??null,
    destination:performance.complete===true?performance.destination??null:null,
    fuelAtDestinationKg:performance.complete===true?performance.fuelAtDestinationKg??null:null,
    tripFuelKg:performance.complete===true&&Number.isFinite(performance.requiredFuelKg)?performance.requiredFuelKg:null};
  }
  if(performance?.quality==='QRH_OEI_ADVISORY'&&performance.complete===true&&actualSide===performance.actualFailedSide){data.predictions={quality:'VALID',modelQuality:'QRH_OEI_ADVISORY',source:performance.source??'QRH_EXISTING_ROUTE_OEI',origin:performance.origin,dest:performance.dest,routeRevision:performance.routeRevision,from:sequence?.lastPassed??null,waypoints:[],destination:performance.destination??null,fuelAtDestinationKg:performance.fuelAtDestinationKg??null};}
  data.guidance={routeEvidenceReady:ready||training,canCommandAircraft:false,authority:training?'SIMULATOR_FCC_ONLY':'ADVISORY_ONLY',
   simulatorCoupled:training,sequence,activeLeg:navActive,routeProgress:projection?live.routeProgress??null:null,hold:training?live.hold??null:null,
   holdMetrics:training?live.holdMetrics??null:null,holdExited:current?live.holdExited??null:null,
   lnavActive:training&&mcp?.value?.lateralMode==='LNAV',vnavActive:vertical,
   descent:vertical&&live.vertical?.phase==='DESCENT',commandCasKt:vertical?live.targetKt:null,
   vnavDeviationFt:vertical&&Number.isFinite(live.vertical?.verticalDeviationFt)?live.vertical.verticalDeviationFt:null,
   targetAltitudeFt:vertical?live.targetAltitudeFt??null:null,verticalSpeedFpm:vertical?live.vsFpm??null:null,
   lateralReason:current?live.lateralReason??live.reason??null:null,
   vnavMode:vertical?live.vnavMode:null,effectiveTargetKt:!softwareDegraded&&training&&live.fmcVerticalValid===true?live.targetKt:null,
   effectiveTargetMach:!softwareDegraded&&training&&live.fmcVerticalValid===true&&live.targetKt===live.vertical?.targetMachIasKt?live.vertical?.targetMach??null:null,
   effectiveSpeedPhase:verticalPhase,verticalReason:training?live.verticalReason??null:null,
   reason:training?'EXECUTED_TRAINING_GUIDANCE':ready?'INPUT_EVIDENCE_READY_NO_ACTUATOR_AUTHORITY':'SOURCE_OR_ROUTE_NOT_VERIFIED'};
  return {schema:'B737_FMC_COMPUTED_V1',softwareException,inputs:INPUTS.length,position:data.position,motion,operational,failed:fmcFeed?.failed===true,
   positionShift:positionShift.status,radioUpdate:data.radioUpdate,irsReference:irsFix?(irs.topic==='irs.left'?'L':'R'):null,clockUtcMs:valid(inputs['clock.utc'])&&Number.isFinite(inputs['clock.utc'].value?.epochMs)?inputs['clock.utc'].value.epochMs:null,airData:data.airData,trainingFlightContext:data.trainingFlightContext,fuel:data.fuel,fmcFeeds:data.fmcFeeds,
   route:data.route,mcp:data.mcp,autoflight:data.autoflight,predictions:data.predictions,systems,progressEstimate:!softwareDegraded&&projection?live.progressEstimate??null:null,progressMod:!softwareDegraded&&current?live.progressMod??null:null,
   guidance:data.guidance,trainingPerformance:performance,engineOut,approachReference,approachNavigation,takeoffReference,normalLimits,turbulenceReference,climbReference,flightPhase,navigationAccuracy,anpSampleEligible,alerts,rta:!softwareDegraded&&current&&(training||onGround===true)?live.rta??null:null,issues,sourceQuality:Object.fromEntries(INPUTS.map(t=>[t,inputs[t].quality]))};
 }
 function connect(network,{minimumProjectionMs=0,monotonicNow=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}={}){
  if(!network?.producer||!network?.read||!network?.subscribe)throw Error('AVIONICS_NETWORK_REQUIRED');
  const out=network.producer('FMC');let previous='',updating=false,batchDepth=0,dirty=false,urgent=false,phaseState=initialPhase(),lastValue=null,at=-Infinity,timer=null;
  const priority=new Set(['electrical.fmcFeeds','crew.flightplan','aircraft.profile']);
  const interval=Number.isFinite(minimumProjectionMs)?Math.max(0,minimumProjectionMs):0;
  let stopped=false;const observations={fuel:null,nowMs:null};
  function refresh(){
   if(stopped)return lastValue;
   if(batchDepth||updating){dirty=true;return lastValue;}
   if(timer!==null){cancel(timer);timer=null;}
   updating=true;dirty=false;urgent=false;at=monotonicNow();
   try{observations.nowMs=at;const value=project(network,phaseState,observations),fingerprint=JSON.stringify(value);phaseState={phase:value.flightPhase.phase,revision:value.flightPhase.revision,reason:value.flightPhase.reason};lastValue=value;
    if(previous!==fingerprint||(network.readView?.('fmc.computed')??network.read('fmc.computed')).quality!=='VALID'){previous=fingerprint;out.publish('fmc.computed',value,{origin:'TRAINING_SCENARIO'});}
    return value;
   }finally{updating=false;if(dirty)queue();}
  }
  function queue(immediate=false){
   if(stopped)return;
   dirty=true;urgent=urgent||immediate;
   if(batchDepth||updating)return;
   const wait=interval-(monotonicNow()-at);
   if(urgent||wait<=0)return refresh();
   if(timer===null)timer=schedule(()=>{timer=null;if(dirty)queue();},Math.max(1,Math.ceil(wait)));
  }
  function batch(apply){
   batchDepth++;
   try{return apply();}
   finally{batchDepth--;if(!batchDepth&&dirty)queue();}
  }
  // Derived trajectory/alert snapshots follow simulator cadence; low-level
  // ADC, engine and control data still publish directly at their own rates.
  // Route commits and proven power/config changes bypass the cadence gate.
  const unsubs=INPUTS.map(topic=>network.subscribe(topic,()=>queue(priority.has(topic)),{replay:false}));
  function disconnect(){stopped=true;if(timer!==null){cancel(timer);timer=null;}for(const release of unsubs)release();}
  refresh();
  // Legacy direct readers recheck TTL immediately. The opted-in browser
  // runtime already evaluates freshness via its bounded periodic adapter pass.
  const getState=()=>copy((interval===0?refresh():lastValue)??lastValue??project(network,phaseState));
  return Object.freeze({refresh,invalidate:()=>queue(),batch,getState,disconnect});
 }
 return Object.freeze({INPUTS,project,connect,initialPhase,advancePhase,planKey,accuracy,pageInputs});
});
