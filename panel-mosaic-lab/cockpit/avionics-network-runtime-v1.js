/* Unified read-only avionics source adapters + FMC consumer.
 * Each subsystem owns its topic. Readings are published to any subscribers in
 * the same cockpit session; never sent to unrelated Internet users.
 * Protected IRS/CDU/MCP frontends and CB photos are not modified.
 */
(function(root){
 'use strict';
 const Network=root.B737AvionicsDataNetworkV1,Computer=root.B737AvionicsFmcComputerV1;
 if(!Network||!Computer){root.console?.error('AVIONICS NETWORK DEPENDENCIES MISSING');return;}
 const SensorIngress=root.B737AvionicsSensorIngressV2;
 const network=Network.createNetwork({onError:e=>root.console?.warn('AVIONICS SUBSCRIBER ERROR',e)});
 const owners=new Map(),faults=[];
 let irsMotion=null;
 root.addEventListener('b737:simulator-telemetry',({detail:f})=>{
  const age=Date.now()-f?.sourceTimestampMs;
  if(f?.valid!==true||!Number.isFinite(f.gsKt)||f.gsKt<0||f.gsKt>750||
   !Number.isFinite(f.trueTrackDeg)||!Number.isFinite(age)||age< -1000||age>3000||
   f.sourceTimestampMs<=(irsMotion?.sourceTimestampMs??-Infinity))return;
  irsMotion=structuredClone(f);
  scheduleRefresh();
 });
 let refreshPending=false,refreshing=false;
 const enqueue=root.queueMicrotask?fn=>root.queueMicrotask(fn):fn=>Promise.resolve().then(fn);
 // Legacy observation listeners can arrive in clusters from independent
 // producers. A non-critical read must not trigger a full adapter sweep.
 let lastRefreshAt=-Infinity,pendingTimer=null,urgentRefresh=false,refreshMicrotask=false;
 const browserCadence=typeof root.performance?.now==='function'&&typeof root.setTimeout==='function'&&typeof root.clearTimeout==='function';
 const monotonicNow=()=>browserCadence?root.performance.now():Date.now();
 const adapterWindowMs=browserCadence?60:0;
 function drainRefresh(){
  if(!refreshPending||refreshing)return;
  const wait=adapterWindowMs-(monotonicNow()-lastRefreshAt);
  if(urgentRefresh||wait<=0)return refresh();
  if(pendingTimer===null)pendingTimer=root.setTimeout(()=>{pendingTimer=null;drainRefresh();},Math.max(1,Math.ceil(wait)));
 }
 function scheduleRefresh(urgent=false){
  if(urgent===true)urgentRefresh=true;
  refreshPending=true;
  if(refreshMicrotask||(pendingTimer!==null&&!urgentRefresh))return;
  refreshMicrotask=true;enqueue(()=>{refreshMicrotask=false;drainRefresh();});
 }
 function flushRefresh(){drainRefresh();}
 const clone=x=>JSON.parse(JSON.stringify(x));
 const bool=v=>typeof v==='boolean'?v:null;
 const getOwner=id=>{if(!owners.has(id))owners.set(id,network.producer(id));return owners.get(id)};
 const sensorIngress=SensorIngress?.create({getPublisher:getOwner})||null;
 const send=(owner,topic,value,origin='TRAINING_SCENARIO')=>{
  try{return getOwner(owner).publish(topic,value,{origin});}
  catch(e){faults.push({owner,topic,error:String(e.message||e)});if(faults.length>32)faults.shift();return null;}
 };
 const snapshotFns=Object.freeze({
  electrical:()=>root.B737ISNCockpitV1?.getLiveElectrical?.()??root.B737ISNCockpitV1?.getState?.()?.state?.electrical,
  irs:()=>root.B737IRSTrainerUnified?.getState?.(),
  mcp:()=>root.B737McpAFDSBridgeV1?.getOutput?.(),
  fmc:()=>root.B737FmcSystemsBridgeV1?.getState?.(),
  ecu:()=>root.B737ISNCockpitV1?.getECUState?.(),
  profile:()=>root.B737AircraftProfileStore?.get?.()
 });
 function electrical(){
  const e=snapshotFns.electrical();
  if(e?.schema==='B737_ELECTRICAL_V7_RESULT'&&e.bus&&typeof e.bus==='object'){
   send('ELECTRICAL','electrical.buses',{bus:e.bus,revision:e.revision??null,
    evidence:'BUS_LEVEL_ONLY_NO_VERIFIED_EQUIPMENT_FEED'},'LIVE_SYSTEM');
  }
 }
 function irs(){
  const state=snapshotFns.irs();
  if(!state?.units)return;
  const bench=state.motionSource==='BENCH_SIM';
  const frame=state.motionSource==='EXTERNAL_TELEMETRY'&&irsMotion&&
   Date.now()-irsMotion.sourceTimestampMs<=3000?irsMotion:null;
  const number=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max?v:null;
  for(const [side,topic] of [['L','irs.left'],['R','irs.right']]){
   const u=state.units[side];if(!u)continue;
   // ALIGN / NAV-in-alignment does not export navigation coordinates,
   // even when an inertial sample or a crew reference is already present.
   const nav=u.powered===true&&u.mode==='NAV'&&u.phase==='NAV_READY'&&u.positionValid===true;
   const position=nav?u.position:null;
   const sample=frame?.iru?.[side]??frame;
   const att=nav||u.powered===true&&u.phase==='ATT'&&sample?.attRecoveryValid===true;
   const pitchDeg=att?number(sample?.pitchDeg??(bench?0:null),-90,90):null;
   const rollDeg=att?number(sample?.rollDeg??(bench?0:null),-180,180):null;
   const heading=nav?number(sample?.trueHeadingDeg??((frame||bench)?u.trueHeadingDeg:null),0,360):
    att&&sample?.attHeadingValid===true?number(sample.trueHeadingDeg,0,360):null;
   const suppliedVariation=att?number(sample?.magneticVariationDeg,-180,180):null;
   const lat=nav?number(sample?.lat??position?.lat,-90,90):null;
   const lon=nav?number(sample?.lon??position?.lon,-180,180):null;
   const altitudeFt=number(sample?.altitudeFt,-1000,65000)??0;
   const model=att&&lat!==null&&lon!==null&&suppliedVariation===null?
    root.B737WMM2025V1?.evaluate?.({lat,lon,altitudeFt}):null;
   const variation=suppliedVariation??(model?.valid===true?model.declinationDeg:null);
   const variationSource=suppliedVariation!==null?'EXTERNAL_IRS_TELEMETRY':
    model?.valid===true?'NOAA_NCEI_BGS_WMM2025':
    'NO_VALID_MAGNETIC_VARIATION';
   send('IRS',topic,{mode:u.mode,phase:u.phase,powered:u.powered===true,
    positionValid:nav,lat:lat??null,lon:lon??null,
    gsKt:nav&&!!(frame||bench)?number(sample?.gsKt??u.gsKt,0,750):null,
    trackDeg:nav&&!!(frame||bench)?number(sample?.trueTrackDeg??u.trueTrackDeg,0,360):null,
    headingDeg:heading,pitchDeg,rollDeg,verticalSpeedFpm:nav?number(sample?.verticalSpeedFpm??sample?.vsFpm,-12000,12000):null,attitudeValid:pitchDeg!==null&&rollDeg!==null,
    magneticVariationDeg:att?variation:null,
    magneticVariationSource:variationSource,
    magneticVariationMode:'MAGNETIC_REFERENCE_ALWAYS',
    windFromDeg:nav?number(sample?.windFromDeg,0,360):null,windKt:nav?number(sample?.windKt,0,250):null,
    source:state.motionSource,trainerOnly:state.trainerOnly===true},
    state.motionSource==='EXTERNAL_TELEMETRY'?'SIMULATOR_TELEMETRY':'TRAINING_SCENARIO');
  }
 }
 function mcp(){
  const s=snapshotFns.mcp();if(s?.schema!=='B737_MCP_AFDS_OUTPUT_V1')return;
  const c=s.controls||{},m=s.modes||{},v=s.values||{};
  // MCP is the authoritative selected-value and AFDS mode owner; the
  // COURSE 2 window has its own battery-bus feed and must not be treated
  // as powered simply because MCP's main feed is present.
  send('MCP','mcp.state',{powered:s.power,course2Powered:s.course2Power,
   feedEvidence:s.powerEvidence,altitudeFt:v.altitude??null,
   selectedSpeedKt:v.speed??null,selectedMachHundredths:v.machHundredths??null,
   speedDisplayMode:s.speedDisplayMode??null,speedBlank:s.displayBlank?.speed===true,
   headingDeg:v.heading??null,verticalSpeedFpm:v.verticalSpeed??null,
   courseL:v.courseL??null,courseR:v.courseR??null,
   lateralMode:m.lateral??null,verticalMode:m.vertical??null,
   thrustMode:m.thrust??null,autopilotMode:m.autopilot??null,
   controlSemantics:'CREW_SELECTION_NOT_OPERATIONAL_STATE',
   fdLeft:c.fd?.left===true,fdRight:c.fd?.right===true,
   atArm:c.atArm===true,axisControl:s.axisControl||null,
   armed:s.armed||{},capture:s.capture||{},pending:s.pending||{}},'TRAINING_SCENARIO');
  send('AFDS','afds.state',{lateralMode:m.lateral??null,verticalMode:m.vertical??null,autopilotMode:m.autopilot??null,
   director1:network.read('afds.director1').quality==='VALID'?network.read('afds.director1').value:null,
   director2:network.read('afds.director2').quality==='VALID'?network.read('afds.director2').value:null,power:s.power},'TRAINING_SCENARIO');
  const servo=root.B737UnifiedAutothrottleV1?.getState?.();
  const servoOwns=!s.togaActive&&!s.dualApproach?.retard&&!(m.vertical==='LVL_CHG'&&s.capture?.pitch!=='ALT_ACQ');
  const servoActive=servoOwns?bool(servo?.active):null;
  // ARM is crew intent; retain selected values only on the MCP topic.
  publishEvidence('AUTOTHROTTLE','autothrottle.state',{active:servoActive,mode:m.thrust??null,
   power:bool(s.power),reason:servo?.reason??null,actuatorFeedback:servoOwns&&servo?{commands:servo.commands??[],active:servoActive}:null,
   source:'EXISTING_AT_SERVO'},servoActive!==null?'VALID':'UNKNOWN','TRAINING_SCENARIO',
   servo?null:'AT_SERVO_OUTPUT_UNAVAILABLE');
 }
 function fmcFeedsAndRoute(){
  const s=snapshotFns.fmc();if(!s)return;
  const mode=window.B737UnifiedBusConsumerLiveV1?.getDevice?.('FMC')?.state;
  const efisSupply=root.B737UnifiedEfisSources?.trainingSupply;
  const trainingEfisSupply=['electronic1','electronic2','standby'].some(bus=>efisSupply?.(bus,'115VAC'))&&
   ['FMC1','FMC2'].some(unit=>root.B737UnifiedCB?.available('fmc.'+unit)!==false);
  if(s.power)send('FMC_FEEDS','electrical.fmcFeeds',{FMC1:s.power.FMC1, FMC2:s.power.FMC2,
   CDU_CAPT:s.power.CDU_CAPT,CDU_FO:s.power.CDU_FO,
   modeledSupply:mode==='NORMAL'?true:mode==='OFF'?false:null,trainingEfisSupply,failed:s.fmcFailure===true,
   verification:'INDIVIDUAL_FEEDS_AND_MRG_AGGREGATE'},'LIVE_SYSTEM');
  const r=s.route,session=root.B737UnifiedFmc?.snapshot?.();
  if(session?.active){
   const a=session.active,matching=r?.origin===a.ORIGIN&&r?.dest===a.DEST;
   send('CDU','crew.flightplan',{origin:a.ORIGIN||'',dest:a.DEST||'',active:session.routeActivated===true,
    routeRevision:session.routeRevision??0,planKey:Computer.planKey(session),rnpManualNm:a.RNP_MANUAL_NM??null,
    softwareExceptionSerial:session.softwareException?.serial??null,
    displayRoute:matching?r.displayRoute??null:null,legsVerified:matching&&r.legsVerified===true,
    discontinuitiesUnknown:!matching||r.discontinuitiesUnknown!==false,routeSource:'DUAL_CDU_SHARED_SESSION',transactional:true},'CREW_ENTRY');
  }else if(r)send('CDU','crew.flightplan',{origin:r.origin||'',dest:r.dest||'',active:r.active===true,
   displayRoute:r.displayRoute??null,legsVerified:r.legsVerified===true,discontinuitiesUnknown:r.discontinuitiesUnknown!==false,
   routeSource:'LEGACY_CDU_BRIDGE_OBSERVATION',transactional:true},'CREW_ENTRY');
 }
 function engine(sample){
  const e=sample.ecu();
  if(!e?.engines)return;
  for(const n of [1,2]){
   const v=e.engines['engine'+n];if(!v||typeof v!=='object')continue;
   const observed=sample.propulsion()?.engines?.['engine'+n];
   const phase=observed?.phase??v.phase??null;
   const running=typeof observed?.running==='boolean'?observed.running:typeof phase==='string'?phase==='RUNNING':null;
   publishEvidence('ENGINE','propulsion.engine'+n,{phase,running,flightFailure:observed?.flightFailure??null,n1Percent:observed?.n1Percent??v.n1Percent??null,
    n2Percent:v.n2Percent??null,egtC:v.egtC??null,fuelFlowKgHr:v.actualFuelFlowKgHr??null,
    indicatedFuelFlowKgHr:v.fuelFlowKgHr??null,fuelPathAvailable:bool(v.fuelPath?.available),
    startValveOpen:bool(v.startValveOpen),oilPressurePsi:v.oil?.pressurePsi??null,
    trainingModel:true},running===null?'UNKNOWN':'VALID','TRAINING_SCENARIO',running===null?'ENGINE_PHASE_UNAVAILABLE':null);
  }
  // An ECU fuel-flow indication is NOT a fuel-quantity summation signal.
  // Fuel quantity stays UNKNOWN until an authoritative summation adapter is attached.
 }
 function auxiliarySystems(sample){
  const ecu=sample.ecu();
  if(!ecu)return;
  const aircraft=ecu.aircraft;
  const scenario=sample.scenario();
  if(scenario||(aircraft&&typeof aircraft==='object'))
   send('FLIGHT_CONTEXT','flightcontext.state',{
    pressureAltitudeFt:scenario?.altitudeFt??aircraft?.pressureAltitudeFt??null,
    iasKt:scenario?.iasKt??aircraft?.iasKt??null,
    oatC:aircraft?.oatC??null,massKg:aircraft?.massKg??null,
    onGround:scenario?!scenario.airborne:aircraft?.onGround??null,
    source:scenario?'FLIGHT_SCENARIO_INSTRUCTOR_OVERRIDE':'ISN13_18_TRAINING_FLIGHT_CONDITIONS_NOT_ADC'},'TRAINING_SCENARIO');
  if(ecu.apu&&typeof ecu.apu==='object'){
   const a=ecu.apu,running=typeof a.phase==='string'?a.phase==='READY':null;
   publishEvidence('APU','apu.state',{phase:a.phase??null,running,rpmPct:a.rpmPct??null,egtC:a.egtC??null,
    bleedValveOpen:bool(a.bleedValveOpen),generator:a.generator??null,faults:a.faults??null,oil:a.oil??null,
    fuelFlowEstimatedKgHr:a.fuelFlowEstimatedKgHr??null,load:a.load??null,fuelPath:a.fuelPath??null,
    source:'ISN13_18_APU_TRAINING_MODEL'},running===null?'UNKNOWN':'VALID','TRAINING_SCENARIO');
  }
  const pumps=sample.pack()?.state?.pumps;
  const actualPumps=items=>Object.fromEntries(Object.entries(items??{}).map(([id,p])=>[id,{
   operating:bool(p.operating),failed:bool(p.failed),powered:bool(p.powered),lowPressure:bool(p.lowPressure),
   powerEvidence:p.powerEvidence??null,autoStopped:bool(p.autoStopped)}]));
  // The isolated OH17 test lab is NOT an authoritative live aircraft model.
  if(ecu.hydraulics){
   send('HYDRAULICS','hydraulics.state',{...ecu.hydraulics,engineDrivenPressure:ecu.hydraulics,
    pumps:actualPumps(Object.fromEntries(Object.entries(pumps??{}).filter(([id])=>id.startsWith('hyd.')))),
    source:'ISN13_18_ENGINE_DRIVEN_PRESSURE_AND_EVALUATED_PUMPS',totalSystemPressureVerified:false},'TRAINING_SCENARIO');
  }
  const fuel=ecu.fuel?.system;
  const fuelPumps=fuel?.pumps??Object.fromEntries(Object.entries(pumps??{}).filter(([id])=>id.startsWith('fuel.')));
  if(Object.keys(fuelPumps).length)
   send('FUEL','fuel.pumps',{observations:actualPumps(fuelPumps),valves:fuel?.valves??null,
    source:fuel?'ATA28_FUEL_SYSTEM_OWNER':'ISN_EVALUATED_PUMP_OUTPUT'},'TRAINING_SCENARIO');
 }
 function fuelQuantity(sample){
  const reading=root.B737ISNCockpitV1?.getFuelQuantityIndications?.();
  if(reading){
   const ids=['main1','main2','center'],cb=root.B737UnifiedCB;
   const available=reading.standbyAc===true&&cb?.available?.('fuel.quantityCommon')!==false&&
    ids.every(k=>cb?.available?.('fuel.quantity.'+k)!==false&&Number.isFinite(reading.tanksKg?.[k])&&reading.tanksKg[k]>=0);
   if(!available){publishEvidence('FUEL','fuel.quantity',{totalKg:null,source:'ATA28_QUANTITY_INDICATION_OWNER'},'INVALID','TRAINING_SCENARIO','QUANTITY_FEED_OR_CHANNEL_UNAVAILABLE');return;}
   const tanksKg=Object.fromEntries(ids.map(k=>[k,reading.tanksKg[k]]));
   send('FUEL','fuel.quantity',{totalKg:ids.reduce((sum,k)=>sum+tanksKg[k],0),tanksKg,source:'ATA28_QUANTITY_INDICATION_OWNER',trainingModel:true},'TRAINING_SCENARIO');return;
  }
  const fuel=sample.ecu()?.fuel;
  const t=fuel?.tanksKg;
  if(!t||!['main1','main2','center'].every(k=>typeof t[k]==='number'&&Number.isFinite(t[k])&&t[k]>=0))return;
  const totalKg=t.main1+t.main2+t.center;
  send('FUEL','fuel.quantity',{totalKg,tanksKg:{main1:t.main1,main2:t.main2,center:t.center},
   source:'ISN09_12_SIMULATED_TANKS_NOT_A_VERIFIED_FUEL_SUMMATION_UNIT',
   trainingModel:true},'TRAINING_SCENARIO');
 }
 function airGround(sample){
  const scenario=sample.scenario();
  const a=sample.ecu()?.aircraft;
  if(scenario||typeof a?.onGround==='boolean'){
   send('AIRGROUND','aircraft.airground',{onGround:scenario?!scenario.airborne:a.onGround,
    source:scenario?'FLIGHT_SCENARIO_INSTRUCTOR_OVERRIDE':'ISN13_18_TRAINING_FLIGHT_CONTEXT'},'TRAINING_SCENARIO');
  }
 }
 function pneumatics(sample){
  const out=sample.pneumatic(),duct=root.B737UnifiedDuctPressureNeedles?.getState?.()?.lastLive;
  const pressure=out&&Number.isFinite(duct?.L)&&Number.isFinite(duct?.R)?{L:duct.L,R:duct.R}:null;
  const packs=out?.pack?Object.fromEntries(['L','R'].map(side=>{const p=out.pack[side];return [side,{
   operational:bool(p?.operational),flow:p?.flow??null,tripOff:bool(p?.tripOff),failed:bool(p?.failed)}]})):null;
  const bleed=out?.bleed??null;
  publishEvidence('PNEUMATICS','pneumatics.state',{
   bleedValveObservations:bleed,pack:packs,recircFanRunning:bool(out?.recircFanRunning),
   ductPressurePsi:pressure,ductPressureQuality:duct?.quality??null,unknownLoads:duct?.unknownLoads??null,
   ductPressureVerified:false,
   source:'EXISTING_PNEUMATICS_V6_AND_DUCT_MODEL'},out?'VALID':'UNKNOWN','TRAINING_SCENARIO',
   out?null:'PNEUMATIC_OWNER_UNAVAILABLE');
 }
 function publishEvidence(owner,topic,value,quality,origin,reason=null){
  // Do not steal ownership from an explicitly connected external source.
  if(connectedExternal.has(owner))return;
  try{return getOwner(owner).publish(topic,value,{quality,origin,reason});}
  catch(e){faults.push({owner,topic,error:String(e.message||e)});if(faults.length>32)faults.shift();return null;}
 }
 function antiice(sample){
  const heat=root.B737WindowHeatUnifiedV1?.getOutput?.();
  const tat=root.B737TATProbeUnifiedV1?.getOutput?.();
  const alpha=root.B737UnifiedAlphaVaneHeatLiveV1?.get?.();
  const tai=sample.pneumatic()?.antiIce;
  const feedback=tai?.schema==='B737_PNEUMATIC_TAI_TRAINING_V1'?tai:null;
  const summary=c=>({active:bool(c?.active),valveOpen:bool(c?.valveOpen),
   failed:bool(c?.failed),airAvailable:bool(c?.airAvailable),controlPower:bool(c?.controlPower),reason:c?.reason??null});
  const engineAntiIce={engine1:bool(feedback?.engine1?.active),engine2:bool(feedback?.engine2?.active)};
  const wingAntiIce=bool(feedback?.wing?.active);
  const known=[...Object.values(engineAntiIce),wingAntiIce].every(v=>v!==null);
  const windowHeat=heat?.channels?{channels:Object.fromEntries(Object.entries(heat.channels).map(([id,c])=>[id,{
   heaterPower:bool(c.heaterPower),controllerPower:bool(c.controllerPower),heaterFeed:bool(c.heaterFeed),
   temperatureC:c.temperatureC??null,warningReason:c.warningReason??null,powerInterrupted:bool(c.powerInterrupted),overheat:bool(c.overheatOn)}])),
   aux:heat.aux?Object.fromEntries(Object.entries(heat.aux).map(([id,c])=>[id,{heaterPower:bool(c.heaterPower),temperatureC:c.temperatureC??null}])):null}:null;
  const tatProbeHeater=tat?{heaterPower:bool(tat.heaterPower),heatVerified:bool(tat.heatVerified),
   faults:tat.faults??null,trainingPower:bool(tat.trainingPower)}:null;
  const alphaVaneHeat=alpha?.channels?Object.fromEntries(Object.entries(alpha.channels).map(([id,c])=>[id,{
   heaterPower:bool(c.heaterPower),heaterCurrentDetected:bool(c.heaterCurrentDetected),failure:c.failure??null}])):null;
  publishEvidence('ANTIICE','antiice.state',{windowHeat,tatProbeHeater,alphaVaneHeat,
   engineAntiIce,wingAntiIce,thermalFeedback:{engine1:summary(feedback?.engine1),engine2:summary(feedback?.engine2),
   wing:{L:summary(feedback?.wing?.L),R:summary(feedback?.wing?.R)}},
   feedbackVerified:false,modeledFeedbackAvailable:known,semantics:'EVALUATED_SIMULATOR_SYSTEM_OUTPUT_NOT_SWITCH_POSITION',
   source:feedback?.schema??null,limitations:feedback?.limitations??null,
   completeness:known&&windowHeat&&tatProbeHeater?'CONNECTED_MODELED_OUTPUTS':'PARTIAL_SOURCE_EVIDENCE'},
   feedback||windowHeat||tatProbeHeater||alphaVaneHeat?'VALID':'UNKNOWN','TRAINING_SCENARIO');
 }
 function tatTemperature(sample){
  const adc=['airdata.adc1','airdata.adc2'].map(t=>network.read(t)).find(r=>r.quality==='VALID'&&Number.isFinite(r.value?.tatC));
  if(adc){publishEvidence('TAT','environment.tat',{tatC:adc.value.tatC,source:adc.topic,heater:root.B737TATProbeUnifiedV1?.getOutput?.()??null},'VALID',adc.origin);return;}
  const a=sample.ecu()?.aircraft,scenario=sample.scenario();
  const heater=root.B737TATProbeUnifiedV1?.getOutput?.()??null;
  // A stationary ground SAT is a valid training TAT approximation. In flight
  // use the modeled ADC Mach and current ECU OAT as SAT, never heater state.
  const air=['airdata.adc1','airdata.adc2'].map(t=>network.read(t)).find(r=>r.quality==='VALID'&&Number.isFinite(r.value?.mach));
  const ground=typeof scenario?.airborne==='boolean'?!scenario.airborne:a?.onGround;
  const mach=air?.value?.mach??(ground===true&&a?.iasKt===0?0:null);
  const sat=air?.value?.satC??a?.oatC;
  if(Number.isFinite(sat)&&Number.isFinite(mach)){
   const tatC=(sat+273.15)*(1+0.2*mach*mach)-273.15;
   if(tatC>=-100&&tatC<=100){publishEvidence('TAT','environment.tat',{tatC,satC:sat,mach,heater,source:'IDEAL_RAM_RISE_TRAINING_MODEL',measured:false},'VALID','TRAINING_SCENARIO');return;}
  }
  if(heater||a)publishEvidence('TAT','environment.tat',{tatC:null,heater},'UNKNOWN','TRAINING_SCENARIO','TEMPERATURE_SOURCE_UNAVAILABLE');
 }
 function circuitBreakers(){
  const report=root.B737UnifiedCB?.report?.();
  if(!report)return;
  // Only compact state; the full catalogue remains with its existing owner.
  const value={revision:report.revision,variant:report.variant,total:report.total,mappedBreakers:report.mappedBreakers,
   open:report.open,unmappedCount:report.unmapped?.length??null,model:report.model};
  publishEvidence('CB','cb.observations',value,report.error?'INVALID':'VALID','LIVE_SYSTEM',report.error??null);
 }
 let perfCache=null;
 function databases(){
  const status=root.B737CDUAiracStatusBridgeV1?.status?.();
  if(status){
   const value={active:status.ACTIVE??null,inactive:status.INACTIVE??null,currentCycle:status.currentCalendarCycle,
    currentCycleInstalled:status.currentCycleInstalled===true,calendarOnly:status.importRequired===true};
   publishEvidence('NAVDB','navigation.database',value,status.ACTIVE?.quality==='VALID'?'VALID':'UNKNOWN','REFERENCE_DATABASE',status.ACTIVE?.quality==='VALID'?null:'NO_VERIFIED_ACTIVE_BANK');
  }
  const api=root.B737TrajectoryPerformanceV2,profile=snapshotFns.profile();
  if(api?.make&&profile?.aircraftModel){
   const model=profile.aircraftModel,rating=root.B737PerformanceEngineV07?.selectedRating?.(model)??null,key=JSON.stringify([model,rating]);
   if(perfCache?.api!==api||perfCache?.key!==key){
    const p=api.make({model,...(rating===null?{}:{rating})});
    perfCache={api,key,value:{model:p.model,rating:p.rating,source:p.source,native:p.native===true,provenance:p.provenance,
     coverage:'TRAJECTORY_SUBSET_ONLY',qrhOeiAvailable:!!root.B737QrhOeiV1,complete:false}};
   }
   publishEvidence('PERFDB','performance.database',perfCache.value,'UNKNOWN','REFERENCE_DATABASE','FULL_VARIANT_COVERAGE_NOT_VERIFIED');
  }
 }
 function profile(){
  const s=snapshotFns.profile();
  if(s&&typeof s==='object')send('PROFILE','aircraft.profile',{aircraftFamily:s.aircraftFamily??null,
   pressurization:s.pressurization??null,engineInstruments:s.engineInstruments??null},'CREW_ENTRY');
 }
 let lastClockSecond=null;
 function clock(){
  const second=Math.floor(Date.now()/1000);
  // GMT, RTA and ETA use seconds or minutes; electronic refreshes are not
  // new clock ticks. One publisher heartbeat per second stays under TTL.
  if(second===lastClockSecond)return;
  lastClockSecond=second;
  const time=new Date(second*1000);
  send('CLOCK','clock.utc',{isoUtc:time.toISOString(),epochMs:time.valueOf()},'LIVE_SYSTEM');
 }
 const adapters=[electrical,irs,mcp,fmcFeedsAndRoute,engine,auxiliarySystems,fuelQuantity,airGround,pneumatics,antiice,tatTemperature,circuitBreakers,databases,profile,clock];
 // One consistent set of observed values per poll; each getter copies a
 // large simulation snapshot, so avoid refetching it for each topic.
 function once(get){
  let called=false,value;
  return ()=>{
   if(!called){called=true;value=get();}
   return value;
  };
 }
 function refresh(){
  if(refreshing)return;
  if(pendingTimer!==null){root.clearTimeout(pendingTimer);pendingTimer=null;}
  refreshPending=false;urgentRefresh=false;refreshing=true;lastRefreshAt=monotonicNow();
  const sample={
   ecu:once(snapshotFns.ecu),
   propulsion:once(()=>root.B737ISNCockpitV1?.getPropulsionSnapshot?.()),
   pack:once(()=>root.B737ISNCockpitV1?.getState?.()),
   pneumatic:once(()=>root.B737ISNCockpitV1?.getPneumaticOutput?.()),
   scenario:once(()=>{
    const api=root.B737UnifiedFlightScenarioV1;
    return api?.getDiagnostics?.()?.active===true?api.getState?.():null;
   })
  };
  try{computer.batch(()=>{
   for(const f of adapters)try{f(sample)}catch(e){
    faults.push({source:f.name,error:String(e.message||e)});if(faults.length>32)faults.shift();
   }
   computer.invalidate(); // Recheck TTL even when no sensor value changed.
  });}finally{refreshing=false;}
 }
 const computer=Computer.connect(network,{minimumProjectionMs:browserCadence?80:0,monotonicNow,schedule:(fn,ms)=>root.setTimeout(fn,ms),cancel:id=>root.clearTimeout(id)});
 network.subscribe('*',record=>{
  if(record.revision>0)root.dispatchEvent(new CustomEvent('b737:avionics-data',{detail:record}));
 },{replay:false});
 // Every future adapter is attached to its own fixed owner. It cannot write a
 // topic owned by another avionics system, or override existing live adapters.
 const connectedExternal=new Set();
 function connectExternal(owner){
  if(typeof owner!=='string'||!Object.values(Network.CATALOG).some(x=>x.owner===owner))throw Error('UNKNOWN_AVIONICS_OWNER');
  if(owners.has(owner)||connectedExternal.has(owner)||owner==='FMC')throw Error('OWNER_ALREADY_CONNECTED');
  const publisher=getOwner(owner);
  connectedExternal.add(owner);
  return Object.freeze({owner,topics:[...publisher.topics],
   publish(topic,value,{quality='VALID',origin='SIMULATOR_TELEMETRY',reason=null}={}){
    if(!['SIMULATOR_TELEMETRY','TRAINING_SCENARIO','REFERENCE_DATABASE','CREW_ENTRY'].includes(origin))
     throw Error('EXTERNAL_SOURCE_ORIGIN_UNVERIFIED');
    return publisher.publish(topic,value,{quality,origin,reason});
   }});
 }
 // Non-mutating registration, readable by all authorized same-context consumers.
 root.B737UnifiedAvionicsNetworkV1=Object.freeze({
  getSignal:topic=>{flushRefresh();return network.read(topic)},
  getSignalView:topic=>{flushRefresh();return network.readView(topic)},
  // One observation produces ADC L/R, radio altitude L/R, GPS L/R and
  // its linked events. Project the FMC only after that complete packet.
  batchFlightTelemetry:fn=>{if(typeof fn!=='function')throw TypeError('TELEMETRY_BATCH_CALLBACK_REQUIRED');return computer.batch(fn);},
  getSnapshot:()=>{flushRefresh();return network.snapshot()},
  getDisplaySnapshot:()=>{flushRefresh();return network.displaySnapshot()},
  getDiagnostics:()=>{flushRefresh();return {...network.audit(),adapterErrors:clone(faults)}},
  getFmcInputs:()=>{flushRefresh();return computer.getState()},subscribe:(...args)=>{flushRefresh();return network.subscribe(...args)},
  connectExternal,batchRadioObservations:apply=>computer.batch(apply),refresh:()=>{refresh();return network.audit();},topics:network.topics,
  configureSensorIngress(options){
   if(!sensorIngress)throw Error('SENSOR_INGRESS_MODULE_NOT_LOADED');
   if(options?.equipment)for(const [kind,nums] of Object.entries(options.equipment)){
    if(!['adc','gps','vor','dme'].includes(kind))throw Error('INVALID_SENSOR_KIND');
    if(Array.isArray(nums)&&nums.length){
     const owner={adc:'ADC',gps:'GPS',vor:'VHF_NAV',dme:'DME'}[kind];
     if(owners.has(owner))throw Error('SENSOR_OWNER_ALREADY_REGISTERED_'+owner);
    }
   }
   const info=sensorIngress.configure(options);
   for(const kind of Object.keys(options.equipment))
    if(options.equipment[kind].length)getOwner({adc:'ADC',gps:'GPS',vor:'VHF_NAV',dme:'DME'}[kind]);
   return info;
  },
  ingestSensorFrame(packet){if(!sensorIngress)throw Error('SENSOR_INGRESS_MODULE_NOT_LOADED');
   return sensorIngress.ingest(packet);},
  getSensorIngressDiagnostics:()=>sensorIngress?.diagnostics()||{configured:false,error:'MODULE_MISSING'},
  supportedSources:Object.freeze({LIVE:['ELECTRICAL','IRS','MCP','AFDS','AUTOTHROTTLE','FMC_FEEDS','CDU','ENGINE','FUEL','FLIGHT_CONTEXT','APU','HYDRAULICS','PNEUMATICS','ANTIICE','AIRGROUND','PROFILE','CLOCK','TAT','CB'],
   CONDITIONAL:['ADC','GPS','VHF_NAV','DME','ILS','RADIO_ALTIMETER','NAVDB','PERFDB'],
   AWAITING_SIGNAL:['ACARS','ADF'],
   SENSOR_INGRESS_READY:['ADC','GPS','VHF_NAV','DME']})
 });
 // Old FMC/IRS frontend and driver remain the authoritative writers.
 // Consume existing change events, with a 250ms health poll for non-event sources.
 for(const event of ['b737:irs-trainer-state','b737:mcp-afds-state','b737:isn-start-indications',
  'b737:cb-state-change','b737:autothrottle-speed-state','b737:tat-probe-output','b737:fmc-systems-state','b737:aircraft-profile-change','b737:bus-consumer-snapshot','b737:efis-preset-change']){
  const urgent=['b737:cb-state-change','b737:fmc-systems-state','b737:aircraft-profile-change','b737:efis-preset-change'].includes(event);
  root.addEventListener(event,()=>scheduleRefresh(urgent));
 }
 root.addEventListener('b737:cockpit-mounted',refresh);
 // Shared state changes settle immediately even when a CDU is on a different
 // page or its iframe messages have not arrived yet.
 const bindSession=()=>{if(!bindSession.bound&&root.B737UnifiedFmc?.subscribe){bindSession.bound=true;root.B737UnifiedFmc.subscribe(()=>scheduleRefresh(true));}};
 bindSession();root.addEventListener('b737:cockpit-mounted',bindSession);
 if(root.document?.readyState==='loading')root.document.addEventListener('DOMContentLoaded',refresh,{once:true});
 refresh();
 root.setInterval(refresh,250);
})(window);
