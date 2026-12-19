'use strict';
// Apply reviewed, marker-checked flight logic to the actual pinned Pages release.
function once(s,a,b){if(s.split(a).length!==2)throw Error("marker mismatch "+a.slice(0,100));return s.replace(a,()=>b);}

// Scope the V/S change to the actual pinned runtime owners. Replacing the
// complete old flight modules would remove their separate READY presets,
// lab time acceleration and scenario ADC/engine-failure integration.
function patchSelectedVsCore(s){
 s=once(s,"next.target.altitudeFt=selected;next.target.verticalMode='ALT_ACQ';","next.target.altitudeFt=selected;next.target.verticalMode='ALT_ACQ';delete next.target.verticalAuthority;");
 s=once(s,"next.target.verticalMode='ALTITUDE';","next.target.verticalMode='ALTITUDE';delete next.target.verticalAuthority;");
 s=once(s,"next.target.verticalMode='PITCH';next.altitudeCapture=null;","next.target.verticalMode='PITCH';delete next.target.verticalAuthority;next.altitudeCapture=null;");
 s=once(s,"next.target.verticalMode='VS';next.altitudeCapture=null;","next.target.verticalMode='VS';next.altitudeCapture=null;\n    if(action.verticalAuthority==='MCP_VS')next.target.verticalAuthority='MCP_VS';\n    else if(action.source==='FCC_CMD'&&['MCP_LVL_CHG_SPEED','FMC_VNAV_CLIMB_SPEED'].includes(action.verticalAuthority))\n     next.target.verticalAuthority=action.verticalAuthority;\n    else delete next.target.verticalAuthority;");
 s=once(s,"next.target.vsFpm=next.vsFpm;","next.target.vsFpm=next.vsFpm;delete next.target.verticalAuthority;");
 // Use the canonical source energy law, not another stale controller.
 const current=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../engine/flight/flight-scenario-core-v1.js'),'utf8');
 const start=current.indexOf("// Selected V/S is a PITCH demand."),terminal="wantVS=Math.min(wantVS,verticalCapacityFpm);",end=current.indexOf(terminal,start);
 if(start<0||end<0)throw Error('Missing canonical selected V/S law');
 s=once(s,"wantVS=Math.min(wantVS,maxClimbFpm);",current.slice(start,end+terminal.length));
 s=once(s,"s.vsFpm=Math.min(s.vsFpm,maxClimbFpm);","s.vsFpm=Math.min(s.vsFpm,verticalCapacityFpm);");
 s=once(s,"s.flightControl.desiredVsFpm=Math.min(s.flightControl.desiredVsFpm,maxClimbFpm);","s.flightControl.desiredVsFpm=Math.min(s.flightControl.desiredVsFpm,verticalCapacityFpm);");
 return s;
}
function patchSelectedVsPanel(s){
 return once(s,"case 'VS':return t.verticalMode==='VS'&&t.vsFpm===action.value;","case 'VS':return t.verticalMode==='VS'&&t.vsFpm===action.value&&t.verticalAuthority===action.verticalAuthority;");
}

function patchLnavBankEnvelope(s){
 const marker='   // Gravity coordinated-turn relation, using the RATE-LIMITED bank angle.';
 return once(s,marker,"   if(target.lateralAuthority==='FMC_LNAV')s.bankDeg=clamp(s.bankDeg,-25,25);\n"+marker);
}
function patchRotationPolicy(s){
 // Read the one speed setting from the canonical owner; the archived
 // cockpit bundle owns scenario timing, so do not replace the whole module.
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.resolve(__dirname,'../../engine/flight/flight-scenario-core-v1.js'),'utf8');
 const speed=source.match(/const TRAINER_ROTATION_KT=(\d+);/)?.[1];
 if(!speed)throw Error('Missing canonical trainer rotation speed');
 s=once(s," const PRESETS=", " const TRAINER_ROTATION_KT="+speed+";\n const PRESETS=");
 const prior=s.match(/takeoffAutoMode:(?:kind==='RUNWAY_READY'|\['RUNWAY_READY','READY_FOR_TAKEOFF'\]\.includes\(kind\)),/)?.[0];
 if(!prior)throw Error('Pinned preset rotation gate drift');
 s=once(s,prior,'takeoffAutoMode:false,');
 s=once(s,'rotationSpeedKt:145,','rotationSpeedKt:TRAINER_ROTATION_KT,');
 s=once(s,"next.phase='TAKEOFF_ROLL';next.groundRoll=true;break;",
  "next.phase='TAKEOFF_ROLL';next.groundRoll=true;next.takeoffAutoMode=true;next.rotationStarted=false;next.rotationSpeedKt=TRAINER_ROTATION_KT;break;");
 s=once(s,"next.phase='GROUND_READY';next.groundRoll=false;next.iasKt=0;next.gsKt=0;next.vsFpm=0;break;",
  "next.phase='GROUND_READY';next.groundRoll=false;next.iasKt=0;next.tasKt=0;next.gsKt=0;next.vsFpm=0;next.pitchDeg=0;next.takeoffAutoMode=false;next.rotationStarted=false;break;");
 return s.replace('VR=145 kt in this classroom scenario. No pre-rotation at 128 kt.','140 KIAS is this simulator’s takeoff-roll trigger, not a computed VR.');
}
function patchCore(s){
 s=once(s,"targetAltitudeFt:selected,vsFpm:state.vsFpm});",
  "targetAltitudeFt:selected,vsFpm:state.vsFpm,predictive:action.predictive===true});");
 s=once(s,"wantVS=Math.abs(diff)<30?0:clamp(diff*2,-2500,2500);",
  "wantVS=Laws?.altitudeVs(s.altitudeFt,target.altitudeFt)??clamp(diff*2,-2500,2500);");
 s=patchLnavBankEnvelope(s);
 s=patchRotationPolicy(s);
 s=once(s,"next.target.lateralMode='HEADING';break;","next.target.lateralMode='HEADING';\n    if(action.source==='FCC_CMD'&&action.lateralAuthority==='FMC_LNAV')next.target.lateralAuthority='FMC_LNAV';\n    else delete next.target.lateralAuthority;break;");
 s=s.replaceAll("next.target.lateralMode='BANK';","next.target.lateralMode='BANK';delete next.target.lateralAuthority;");
 s=s.replace("lateralMode:'HEADING',headingDeg:headingHold.referenceDeg","lateralMode:'HEADING',lateralAuthority:null,headingDeg:headingHold.referenceDeg");
 s=once(s,"  const singleEngine=",`  // Live telemetry loss must not silently switch to target-speed acceleration.
  const live=propulsion!==null||state.engineObservationSeen===true;
  s.engineObservationSeen=live;
  const age=observed?0:(state.engineObservationAgeSec??0)+dt;
  s.engineObservationAgeSec=age;
  const last=observed?propulsion.engines:state.lastObservedEngines;
  if(observed)s.lastObservedEngines=propulsion.engines.map(e=>({...e}));
  const effective=observed?propulsion.engines:(age<=1.5&&last?last:null);
  const count=effective?effective.filter(e=>e.running).length:null;
  const gear=Number.isFinite(propulsion?.gearExtension)?clamp(propulsion.gearExtension,0,1):(state.gearExtension??(s.airborne?0:1));
  s.gearExtension=gear;
  const mass=Number.isFinite(s.massKg)?s.massKg:54000;
  const densityRatio=Math.max(.20,Math.pow(Math.max(.25,1-6.87535e-6*Math.max(0,s.altitudeFt)),4.2561));
  const v=Math.max(s.iasKt*KT_TO_MPS/Math.sqrt(densityRatio),35);
  const q=.5*1.225*Math.pow(Math.max(s.iasKt*KT_TO_MPS,30),2);
  const weight=mass*9.80665;
  const cl=weight/(q*91.04*Math.max(.5,Math.cos(s.bankDeg*RAD)));
  const drag=q*91.04*(.024+.036*cl*cl+.0015*s.flapActual+.012*gear)+(count===1?6500:0);
  const rating=Number.isFinite(propulsion?.ratedThrustLbf)?clamp(propulsion.ratedThrustLbf,18000,24000):20000;
  const normalized=effective?effective.reduce((sum,e)=>sum+(e.running?Math.pow(clamp((e.n1Percent-22)/78,0,1),1.25):0),0):0;
  const thrust=normalized*rating*4.44822*Math.pow(densityRatio,.72)*clamp(1-v/480,.50,1);
  const excess=thrust-drag;
  const availableClimbFpm=clamp(excess*v/weight*60/.3048,0,5000);
  const singleEngine=`);
 s=s.replace(/const maxClimbFpm=singleEngine\?(?:OEI_MAX_CLIMB_FPM|400):5000;/,"const maxClimbFpm=live?availableClimbFpm:(singleEngine?400:5000);");
 if(!s.includes("const maxClimbFpm=live?"))throw Error("max climb marker");
 const a=s.indexOf("  if(groundRoll&&observed){"),b=s.indexOf("  // One instructor-only Auto Slat response",a);
 if(a<0||b<a)throw Error("plant markers");
 s=s.slice(0,a)+`  const brake=propulsion?.parkingBrake===true;
  if(groundRoll){
   const resistanceKtSec=.12+.000025*s.iasKt*s.iasKt+.003*s.flapActual;
   const accelerationKtSec=brake?-Math.max(3,normalized*2.1):
    (effective?4.1*normalized/2*(54000/mass)*Math.pow(densityRatio,.65):0)-resistanceKtSec;
   s.iasKt=clamp(s.iasKt+accelerationKtSec*dt,0,450);
   s.propulsion={source:effective?'ISN18_OBSERVED_N1_GROUND_TRAINING_PLANT':'NO_ENGINE_OBSERVATION_NO_SYNTHETIC_THRUST',
    normalizedThrust:normalized/2,resistanceKtSec,accelerationKtSec,parkingBrake:brake};
  }else if(s.airborne&&!landingRoll&&live){
   // Energy balance: climb uses excess power; descent releases potential energy.
   const accelerationKtSec=clamp((excess/mass-9.80665*(s.vsFpm*.3048/60)/v)/KT_TO_MPS,-6,5);
   s.iasKt=clamp(s.iasKt+accelerationKtSec*Math.sqrt(densityRatio)*dt,0,450);
   s.propulsion={source:observed?'ISN18_OBSERVED_N1_TRAINING_PLANT':effective?'ISN18_SHORT_TELEMETRY_HOLD':'TELEMETRY_LOST_NO_SYNTHETIC_THRUST',
    accelerationKtSec,n1Equivalent:count>0?effective.filter(e=>e.running).reduce((sum,e)=>sum+e.n1Percent,0)/count:0,
    engineCount:count,thrustN:thrust,dragN:drag,excessThrustN:excess,availableClimbFpm,
    gearExtension:gear,massKg:mass,telemetryAgeSec:age,calibrated:false};
  }else{
   s.iasKt=Math.max(0,s.iasKt+clamp(commandedSpeed-s.iasKt,-rate*dt,rate*dt));
   s.propulsion={source:'KINEMATIC_TRAINING_FALLBACK'};
   if(s.airborne){const aero=assessAero();s.iasKt=Math.max(0,s.iasKt-(aero?.flapDragKtSec??0)*Math.pow(s.iasKt/180,2)*dt);}
  }
  if(s.propulsion){s.propulsion.engineCount=count;s.propulsion.n1Equivalent=count>0?effective.filter(e=>e.running).reduce((sum,e)=>sum+e.n1Percent,0)/count:0;}
  s.tasKt=live&&s.airborne?s.iasKt/Math.sqrt(densityRatio):s.iasKt;
`+s.slice(b);
 s=once(s,"if(s.takeoffAutoMode===true&&s.iasKt>=s.rotationSpeedKt){","if(!brake&&s.takeoffAutoMode===true&&s.iasKt>=s.rotationSpeedKt){");
 s=once(s,"if(s.iasKt>=s.rotationSpeedKt&&s.pitchDeg>=8){","if(!brake&&s.iasKt>=s.rotationSpeedKt&&s.pitchDeg>=8){");
 // Capture cannot teleport above available vertical power. Replan only where positive climb exists.
 s=s.replace("if(singleEngine&&target.verticalMode==='ALT_ACQ'","if(live&&maxClimbFpm>0&&target.verticalMode==='ALT_ACQ'");
 s=s.replace("if(remainingRate>maxClimbFpm+1e-6)","if(remainingRate>maxClimbFpm+1e-6)");
 s=s.replace("if(rate>400+1e-6){const gap=plan.targetAltitudeFt-s.altitudeFt;const revised=AltCapture.begin({altitudeFt:s.altitudeFt,targetAltitudeFt:plan.targetAltitudeFt,vsFpm:400});const durationSec=Math.max(revised.durationSec,120*gap/400);","if(rate>maxClimbFpm+1e-6){const gap=plan.targetAltitudeFt-s.altitudeFt;const revised=AltCapture.begin({altitudeFt:s.altitudeFt,targetAltitudeFt:plan.targetAltitudeFt,vsFpm:maxClimbFpm});const durationSec=Math.max(revised.durationSec,120*gap/maxClimbFpm);");
 s=once(s,"s.altitudeCapture?.phase==='ACQUIRE'?\n    AltCapture?.advance", "s.altitudeCapture?.phase==='ACQUIRE'&&(!live||s.altitudeCapture.targetAltitudeFt<=s.altitudeFt||maxClimbFpm>0)?\n    AltCapture?.advance");
 s=s.replace("if(singleEngine){\n    s.vsFpm=Math.min(s.vsFpm,maxClimbFpm);","if(live||singleEngine){\n    s.vsFpm=Math.min(s.vsFpm,maxClimbFpm);");
 s=s.replace("if(singleEngine){s.vsFpm=Math.min(s.vsFpm,400);if(s.flightControl&&Number.isFinite(s.flightControl.desiredVsFpm))s.flightControl.desiredVsFpm=Math.min(s.flightControl.desiredVsFpm,400);}","if(live||singleEngine){s.vsFpm=Math.min(s.vsFpm,maxClimbFpm);if(s.flightControl&&Number.isFinite(s.flightControl.desiredVsFpm))s.flightControl.desiredVsFpm=Math.min(s.flightControl.desiredVsFpm,maxClimbFpm);}");
 if(!s.includes("if(live||singleEngine)"))throw Error("actual climb marker");
 // Don't bypass limited V/S using precomputed capture altitude.
 s=once(s,"s.altitudeFt=Math.max(s.elevationFt,captureStep?","s.altitudeFt=Math.max(s.elevationFt,captureStep&&(!live||captureStep.vsFpm<=maxClimbFpm)?");
 s=once(s,"if(captureStep?.phase==='HELD'){","if(captureStep?.phase==='HELD'&&(!live||Math.abs(captureStep.targetAltitudeFt-s.altitudeFt)<1)){");
 s=once(s,"s.target.altitudeFt=captureStep.targetAltitudeFt;\n   }","s.target.altitudeFt=captureStep.targetAltitudeFt;\n   }else if(captureStep?.predictive===true&&captureStep.phase==='HELD'){s.altitudeCapture=null;}");
 s=once(s,"s.altitudeCapture={...revised,durationSec,","s.altitudeCapture={...revised,durationSec,...(plan.predictive===true?{predictive:true}:{}),");
 // No negative runway ground speed from wind alone while stopped.
 s=once(s,"  if(s.gsKt>0&&s.phase!=='GROUND_READY'){","  if(!s.airborne&&s.iasKt===0){s.gsKt=0;s.trueTrackDeg=s.trueHeadingDeg;}\n  if(s.gsKt>0&&s.phase!=='GROUND_READY'){");
 s=once(s,"  const thrust=normalized*rating*4.44822*Math.pow(densityRatio,.72)*clamp(1-v/480,.50,1);","  // QRH 100 fpm clean OEI reference anchors the existing thrust/drag plant.\n  // Never command flight controls, set MCP altitude or manufacture an engine failure.\n  let qrhScale=null,qrhReference=null;\n  const ref=propulsion?.oeiCalibration;\n  if(observed&&count===1&&s.airborne&&gear<.05&&s.flapActual<.1&&ref?.quality==='QRH_ANCHORED_TRAINING'&&\n   ref.failedSide===(effective[0].running?'RT':'LT')&&[ref.altitudeFt,ref.massKg,ref.kias,ref.n1Pct].every(Number.isFinite)&&\n   ref.massKg>0&&ref.n1Pct>22&&ref.n1Pct<=120&&ref.criterionFpm===100){\n   const dr=Math.max(.20,Math.pow(Math.max(.25,1-6.87535e-6*Math.max(0,ref.altitudeFt)),4.2561));\n   const rv=Math.max(ref.kias*KT_TO_MPS/Math.sqrt(dr),35),rq=.5*1.225*Math.pow(Math.max(ref.kias*KT_TO_MPS,30),2),rw=ref.massKg*9.80665;\n   const rcl=rw/(rq*91.04),rd=rq*91.04*(.024+.036*rcl*rcl)+6500;\n   const rt=Math.pow(clamp((ref.n1Pct-22)/78,0,1),1.25)*rating*4.44822*Math.pow(dr,.72)*clamp(1-rv/480,.50,1);\n   const scale=(rd+rw*(ref.criterionFpm*.3048/60)/rv)/rt;\n   if(Number.isFinite(scale)&&scale>.25&&scale<4){qrhScale=scale;qrhReference=ref;}\n  }\n  const thrust=normalized*rating*4.44822*Math.pow(densityRatio,.72)*clamp(1-v/480,.50,1)*(qrhScale??1);");
 s=once(s,"telemetryAgeSec:age,calibrated:false","telemetryAgeSec:age,calibrated:qrhScale!==null,qrhCalibration:qrhReference,qrhThrustScale:qrhScale");
 for(const [a,b] of [["  const densityRatio=Math.max(.20,","  let densityRatio=Math.max(.20,"],["  const v=Math.max(s.iasKt*KT_TO_MPS/Math.sqrt(densityRatio),35);","  let v=Math.max(s.iasKt*KT_TO_MPS/Math.sqrt(densityRatio),35);"],["  const drag=q*91.04*","  let drag=q*91.04*"],["  const thrust=normalized*rating*4.44822*Math.pow(densityRatio,.72)*clamp(1-v/480,.50,1)*(qrhScale??1);","  let thrust=normalized*rating*4.44822*Math.pow(densityRatio,.72)*clamp(1-v/480,.50,1)*(qrhScale??1);\n  // Use one continuous signed-energy surface for live OEI dynamics. The old\n  // reference path remains solely for older test/isolated fixtures.\n  const context=propulsion?.oeiContext,side=effective?.[0]?.running?'RT':'LT';\n  const oeiPoint=observed&&count===1&&s.airborne&&context?.side===side?globalThis.B737QrhOeiV1?.point({...context,massKg:mass,altitudeFt:s.altitudeFt,iasKt:s.iasKt,n1Pct:effective.find(e=>e.running)?.n1Percent,flapActual:s.flapActual,gearExtension:gear,bankDeg:s.bankDeg}):null;\n  if(oeiPoint){thrust=oeiPoint.thrustN;drag=oeiPoint.dragN;v=oeiPoint.velocityMps;densityRatio=oeiPoint.densityRatio;}"],["telemetryAgeSec:age,calibrated:qrhScale!==null,qrhCalibration:qrhReference,qrhThrustScale:qrhScale","telemetryAgeSec:age,calibrated:!!oeiPoint||qrhScale!==null,qrhCalibration:qrhReference,qrhThrustScale:qrhScale,oeiPerformance:oeiPoint??null,signedExcessFpm:excess*v/weight*60/.3048"],["s.tasKt=live&&s.airborne?s.iasKt/Math.sqrt(densityRatio):s.iasKt;","s.tasKt=oeiPoint?oeiPoint.tasKt*(s.iasKt/Math.max(1,oeiPoint.iasKt)):live&&s.airborne?s.iasKt/Math.sqrt(densityRatio):s.iasKt;"]])s=once(s,a,b);
 s=once(s,"  const mass=Number.isFinite(s.massKg)?s.massKg:54000;","  const enteredMass=propulsion?.oeiContext?.massKg;\n  const mass=count===1&&Number.isFinite(enteredMass)&&enteredMass>=30000&&enteredMass<=75000?enteredMass:Number.isFinite(s.massKg)?s.massKg:54000;\n  if(count===1&&Number.isFinite(enteredMass)&&enteredMass>=30000&&enteredMass<=75000)s.massKg=mass;");
 return patchSelectedVsCore(s);
}
function patchScenarioGpsPacket(s){
 // Keep observed wind and V/S on the pinned simulator position packet; its
 // preferred GPS fix previously displaced the IRS packet's wind with null.
 return once(s,"  const pos={lat:state.lat,lon:state.lon,gsKt:state.gsKt,trackDeg:state.trueTrackDeg,\n   fixValid:Number.isFinite(state.lat)&&Number.isFinite(state.lon),source:'FLIGHT_SCENARIO_V1_TRAINING'};",
  "  const pos={lat:state.lat,lon:state.lon,gsKt:state.gsKt,trackDeg:state.trueTrackDeg,\n   fixValid:Number.isFinite(state.lat)&&Number.isFinite(state.lon)&&Math.abs(state.lat)<=90&&Math.abs(state.lon)<=180,\n   verticalSpeedFpm:state.vsFpm,windFromDeg:state.windFromDeg,windKt:state.windKt,source:'FLIGHT_SCENARIO_V1_TRAINING'};");
}
function patchPanel(s){
 s=patchScenarioGpsPacket(s);
 s=once(s,"Math.abs(Core.angle(t.headingDeg,action.value))<.01;","Math.abs(Core.angle(t.headingDeg,action.value))<.01&&t.lateralAuthority===action.lateralAuthority;");
 s=once(s,"  if(!fast&&!chain?.phase){lastPropulsion=null;return null;}","  const gear=win.B737LandingGearUnifiedV1?.getState?.();\n  const positions=Object.values(gear?.progress??{}).filter(Number.isFinite);\n  const gearExtension=positions.length===3?positions.reduce((a,b)=>a+b,0)/3:undefined;\n  const parkingBrake=win.B737UnifiedParkingBrakeV1?.getState?.()?.engaged===true;\n  const config={gearExtension,parkingBrake};\n  if(!fast&&!chain?.phase){lastPropulsion={valid:false,...config};return lastPropulsion;}");
 s=once(s,"running:fast?.engines?.[id]?.running??(chain?.phase?.[id]==='RUNNING'),","running:fast?.engines?.[id]?.running??(typeof chain?.phase?.[id]==='string'?chain.phase[id]==='RUNNING':null),");
 s=once(s,"lastPropulsion=engines.every(e=>Number.isFinite(e.n1Percent))?\n   {valid:true,engines,fuelImbalanceKg:owner.getFuelImbalanceKg?.()}:null;","lastPropulsion={valid:engines.every(e=>typeof e.running==='boolean'&&Number.isFinite(e.n1Percent)&&e.n1Percent>=0&&e.n1Percent<=120),engines,...config,fuelImbalanceKg:owner?.getFuelImbalanceKg?.()};");
 // Preserve explicitly entered instructor mass if avionics context is missing.
 s=once(s,"observed>=30000&&observed<=75000?observed:null;","observed>=30000&&observed<=75000?observed:state.massKg;");
 s=once(s,"  lastPropulsion={valid:engines.every(e=>typeof e.running==='boolean'&&Number.isFinite(e.n1Percent)&&e.n1Percent>=0&&e.n1Percent<=120),engines,...config,fuelImbalanceKg:owner?.getFuelImbalanceKg?.()};","  lastPropulsion={valid:engines.every(e=>typeof e.running==='boolean'&&Number.isFinite(e.n1Percent)&&e.n1Percent>=0&&e.n1Percent<=120),engines,...config,fuelImbalanceKg:owner?.getFuelImbalanceKg?.()};\n  const eo=win.B737QrhOeiV1,side=eo?.failedSide({engines:{engine1:engines[0],engine2:engines[1]}},state?.airborne===true);\n  if(lastPropulsion.valid&&side&&Number.isFinite(state?.massKg)){\n   const input=eo.flightInputs(win.B737UnifiedFmc?.snapshot?.(),state,win.B737UnifiedAvionicsNetworkV1);\n   const r=eo.calibration(eo.runtimeContext(side,{...input,massKg:state.massKg}));\n   if(r){lastPropulsion.oeiCalibration=r;const rating=Number(r.variant.split('@')[1]);if(Number.isFinite(rating))lastPropulsion.ratedThrustLbf=rating;}\n  }");
 s=once(s,"   const r=eo.calibration(eo.runtimeContext(side,{...input,massKg:state.massKg}));\n   if(r){lastPropulsion.oeiCalibration=r;const rating=Number(r.variant.split('@')[1]);if(Number.isFinite(rating))lastPropulsion.ratedThrustLbf=rating;}","   const ctx=eo.runtimeContext(side,{...input,massKg:state.massKg});\n   lastPropulsion.oeiContext=ctx;\n   const rating=Number(String(ctx.variant||'').split('@')[1]);if(Number.isFinite(rating))lastPropulsion.ratedThrustLbf=rating;");
 s=once(s,"const ctx=eo.runtimeContext(side,{...input,massKg:state.massKg});","const ctx=eo.runtimeContext(side,{...input,massKg:Number.isFinite(input.massKg)?input.massKg:state.massKg});");
 return patchSelectedVsPanel(s);
}
function patchToga(s){
 // A repeated TO push must not restart the rotation/THR HLD/400 RA state machine.
 s=once(s,"  if(previous.phase!=='GA'||previous.presses<1)return engage(previous,ctx);","  if(previous.phase==='TO'&&previous.presses>=1&&previous.atMode)return {...previous,reason:'TAKEOFF_ALREADY_ACTIVE'};\n  if(previous.phase!=='GA'||previous.presses<1)return engage(previous,ctx);");
 // Never announce N1 or THR HLD if the physical A/T is disarmed.
 s=once(s,"  if(previous.phase==='TO'){\n   // Fixed ground-roll cue","  if(ctx.atArmed===false||observedEngines===0){next.atMode='';next.thrustDemand='NONE';next.throttleFraction=0;}\n  if(previous.phase==='TO'){\n   // Fixed ground-roll cue");
 return s;
}
function extract(s,name){const re=new RegExp("^/\\* [^\\n]*?/"+name.replaceAll(".","\\.")+"\\?[^\\n]* \\*/\\ntry\\{\\n","m");const m=s.match(re);if(!m)throw Error("missing "+name);const start=m.index+m[0].length,end=s.indexOf("\n\n}catch(error){queueMicrotask(()=>{throw error});}",start);if(end<0)throw Error("end "+name);return {start,end,source:s.slice(start,end)};}

// Instrument and scenario reset: preserve pinned owners and apply only checked edits.
const powerBlock="      const supply=window.B737UnifiedBusConsumerLiveV1;\n      let derived;\n      const busPowered=(id,voltage='115VAC')=>{\n        const reported=supply?.getBus?.(id,voltage)?.powered;\n        if(typeof reported==='boolean')return reported;\n        if(!derived){const input=window.B737ISNCockpitV1?.getElectricalState?.();const evaluated=input&&window.B737ElectricalV7?.evaluate?.(input);derived=evaluated?window.B737ClassicBusConsumersV1?.defineBuses?.(evaluated,{electricalState:input})||{}:{};}\n        return derived[id+'@'+voltage]?.powered===true;\n      };\n      const devicePowered=(name,bus)=>busPowered(bus)&&supply?.getDevice?.(name)?.state!=='OFF';\n";
const flagsBlock="        const isCapt=station==='captain',electronic=isCapt?'electronic1':'electronic2';\n        const altPowered=devicePowered(isCapt?'Altimeter Captain':'Altimeter FO',electronic);\n        const asiPowered=devicePowered(isCapt?'Mach ASI Captain':'MachASI FO',electronic);\n        const vsiPowered=devicePowered(isCapt?'VSI Captain':'VSI FO',electronic);\n        const peer=window.B737UnifiedEfisSources?.project(isCapt?'FO':'CAPT',snapshot);\n        const captainRdmiPower=devicePowered('RDMI Captain','electronic2')||(nav?.irs===1&&peer?.irs===1&&busPowered('standby'));\n        const rdmiNoPower=isCapt&&!captainRdmiPower;\n        const chosen1=settings[station].adf1?adf(1):bearing(1),chosen2=settings[station].adf2?adf(2):bearing(2);\n        const state={...base,...settings[station],\n          altFlag:!altPowered,airDataOff:!asiPowered,ivsiOff:!vsiPowered,\n          headingFlag:rdmiNoPower||!Number.isFinite(nav?.heading),\n          bearingFlag:rdmiNoPower||(!Number.isFinite(chosen1)&&!Number.isFinite(chosen2)),\n          adfInop:rdmiNoPower,\n";
function panelReset(s){
 s=once(s," function load(beforeStart){",` function resetScenarioPresentation(){
  lastPropulsionAt=-Infinity;lastPropulsion=null;lastEngineContextAt=0;
  lastPublish=0;lastUI=0;tickErrorCount=0;lastTickError=null;previouslyCoupled=false;
  win.dispatchEvent(new CustomEvent('b737:flight-scenario-loaded',{detail:{version:VERSION,revision:state.revision,preset:state.preset}}));
 }
 function load(beforeStart){`);
 s=once(s,"   state=next;","   state=next;\n   resetScenarioPresentation();");
 // API load must validate before stopping previous owners.
 if(s.includes("state=prepareScenario(config);"))s=once(s,"state=prepareScenario(config);","state=prepareScenario(config);resetScenarioPresentation();");
 else s=once(s,"state=Core.newScenario(config,approachThresholds(config));","state=Core.newScenario(config,approachThresholds(config));resetScenarioPresentation();");
 s=once(s,"const select=by('flightPreset'),grid=select.closest('.flight-grid');","const select=by('flightPreset'),grid=select?.closest?.('.flight-grid');");
 return s;
}
function motionReset(s){
 s=once(s,"   if(!frame)frame=Model.stepFrame(null,raw,0);",`   // A paused reload must publish its initial frame immediately, not the old scenario.
   if(!frame){frame=Model.stepFrame(null,raw,0);active=true;paints++;
    win.dispatchEvent(new CustomEvent('b737:flight-presentation-frame',{detail:{schema:'B737_FLIGHT_PRESENTATION_FRAME_V1',source:VERSION,originalRevision:raw.revision,frame}}));}`);
 return s;
}
function needleReset(s){
 s=once(s," win.addEventListener('b737:flight-scenario-stopped',stopped);"," win.addEventListener('b737:flight-scenario-stopped',stopped);\n win.addEventListener('b737:flight-scenario-loaded',()=>{latest=null;last=null;active=false;accumulatedAltitudeAngle=null;});");
 return s;
}
function togaReset(s){return once(s," win.addEventListener('b737:flight-scenario-stopped',releaseToga);"," win.addEventListener('b737:flight-scenario-stopped',releaseToga);\n win.addEventListener('b737:flight-scenario-loaded',releaseToga);");}
function powerFix(s){
 // Main had lost the instrument power projection present in the released version.
 if(!s.includes("const supply=window.B737UnifiedBusConsumerLiveV1;"))s=once(s,"      const base={",powerBlock+"      const base={");
 if(!s.includes("altFlag:!altPowered"))s=once(s,"        const state={...base,...settings[station],\n",flagsBlock);
 // An unavailable or failed ADC is not valid merely because the scenario is active.
 s=once(s,"        const altitude=live?.altitudeFt??adc?.pressureAltitudeFt??0;","        const adcRecord=snapshot?.['airdata.adc'+(station==='captain'?1:2)];\n        const adcInvalid=!!adcRecord&&(adcRecord.quality!=='VALID'||adc?.powered===false||adc?.failed===true);\n        const altitude=adc?.pressureAltitudeFt??live?.altitudeFt??0;");
 s=once(s,"altFlag:!altPowered,airDataOff:!asiPowered,ivsiOff:!vsiPowered,","altFlag:!altPowered||adcInvalid,airDataOff:!asiPowered||adcInvalid,ivsiOff:!vsiPowered||adcInvalid,");
 s=once(s,"ias:live?.indicatedSpeedKt??adc?.casKt??speedsForStation?.airspeedKts??0,","ias:adc?.casKt??live?.indicatedSpeedKt??speedsForStation?.airspeedKts??0,");
 if(!s.includes("'b737:bus-consumer-snapshot'"))s=once(s,"'b737:avionics-data'])","'b737:avionics-data','b737:bus-consumer-snapshot','b737:electrical-distribution-changed','b737:cb-state-change'])");
 s=once(s,"'b737:flight-scenario-stopped',","'b737:flight-scenario-stopped','b737:flight-scenario-loaded',");
 return s;
}

function servoFix(s){return once(s,"  const feedforward=holdN1(out.iasKt,flight.vsFpm??0);",`  let feedforward=holdN1(out.iasKt,flight.vsFpm??0);
  // Invert the live training energy model, not the obsolete speed polynomial.
  const plant=flight.propulsion;
  if(plant?.calibrated===false&&finite(plant.dragN,0,1e7)&&finite(plant.thrustN,1,1e7)&&
     finite(plant.massKg,30000,75000)){
   const n1=running.map(id=>engines[id].n1Percent);
   const normalized=n1.reduce((sum,n)=>sum+Math.pow(clamp((n-22)/78,0,1),1.25),0);
   const velocity=Math.max((flight.tasKt??flight.iasKt)*.514444,35);
   const required=Math.max(0,plant.dragN+plant.massKg*9.80665*(flight.vsFpm??0)*.3048/60/velocity);
   if(normalized>.01)feedforward=clamp(22+78*Math.pow(required/(plant.thrustN/normalized*running.length),.8),IDLE_N1,92);
  }`);}
function install({bytes}){
 const patches=[['panel-mosaic-lab/cockpit/desktop-bundle-e4da0a11b25f3c4b.js','flight-scenario-core-v1.js',patchCore],['engine/afds/desktop-bundle-041e2850eaa0172a.js','flight-scenario-panel-v1.js',patchPanel],['engine/afds/desktop-bundle-041e2850eaa0172a.js','classic-toga-ch4-v1.js',patchToga]];
 for(const [file,name,patch] of patches){const s=bytes.get(file)?.toString('utf8');if(!s)throw Error('Missing pinned flight bundle '+file);const m=extract(s,name);const next=patch(m.source);new Function(next);bytes.set(file,Buffer.from(s.slice(0,m.start)+next+s.slice(m.end)));}
 const instrumentPatches=[["engine/afds/desktop-bundle-041e2850eaa0172a.js","flight-scenario-panel-v1.js",panelReset],["engine/instruments/desktop-bundle-1bebb492be3f2ce6.js","flight-display-motion-unified-v1.js",motionReset],["engine/instruments/desktop-bundle-1bebb492be3f2ce6.js","autothrottle-speed-servo-v1.js",servoFix],["engine/instruments/desktop-bundle-1bebb492be3f2ce6.js","flight-instrument-dynamics-v1.js",needleReset],["engine/instruments/desktop-bundle-3c2a43159f0a9d87.js","unified.js",powerFix],["engine/systems/desktop-bundle-1c26f618d23f066a.js","toga-unified-ch4-v1.js",togaReset]];
 for(const [file,name,patch] of instrumentPatches){const s=bytes.get(file)?.toString('utf8');if(!s)throw Error('Missing instrument bundle '+file);const m=extract(s,name);const next=patch(m.source);new Function(next);bytes.set(file,Buffer.from(s.slice(0,m.start)+next+s.slice(m.end)));}
 const entry='panel-mosaic-lab/cockpit/index.html';let h=bytes.get(entry).toString('utf8');for(const file of new Set([...patches,...instrumentPatches].map(p=>p[0]))){const basename=file.split('/').pop();const old=basename+'?';if(!h.includes(old))throw Error('Flight bundle not referenced '+basename);h=h.replaceAll(old,old+'flight=PERF-AFDS-INSTR-20261215&amp;');}bytes.set(entry,Buffer.from(h));
}
module.exports={install,patchCore,patchPanel,patchToga,patchScenarioGpsPacket,patchRotationPolicy};
