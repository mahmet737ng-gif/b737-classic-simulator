'use strict';
// Apply reviewed, marker-checked flight logic to the actual pinned Pages release.
function once(s,a,b){if(s.split(a).length!==2)throw Error("marker mismatch "+a.slice(0,100));return s.replace(a,()=>b);}
function patchCore(s){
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
 // No negative runway ground speed from wind alone while stopped.
 s=once(s,"  if(s.gsKt>0&&s.phase!=='GROUND_READY'){","  if(!s.airborne&&s.iasKt===0){s.gsKt=0;s.trueTrackDeg=s.trueHeadingDeg;}\n  if(s.gsKt>0&&s.phase!=='GROUND_READY'){");
 return s;
}
function patchPanel(s){
 s=once(s,"  if(!fast&&!chain?.phase){lastPropulsion=null;return null;}","  const gear=win.B737LandingGearUnifiedV1?.getState?.();\n  const positions=Object.values(gear?.progress??{}).filter(Number.isFinite);\n  const gearExtension=positions.length===3?positions.reduce((a,b)=>a+b,0)/3:undefined;\n  const parkingBrake=win.B737UnifiedParkingBrakeV1?.getState?.()?.engaged===true;\n  const config={gearExtension,parkingBrake};\n  if(!fast&&!chain?.phase){lastPropulsion={valid:false,...config};return lastPropulsion;}");
 s=once(s,"running:fast?.engines?.[id]?.running??(chain?.phase?.[id]==='RUNNING'),","running:fast?.engines?.[id]?.running??(typeof chain?.phase?.[id]==='string'?chain.phase[id]==='RUNNING':null),");
 s=once(s,"lastPropulsion=engines.every(e=>Number.isFinite(e.n1Percent))?\n   {valid:true,engines,fuelImbalanceKg:owner.getFuelImbalanceKg?.()}:null;","lastPropulsion={valid:engines.every(e=>typeof e.running==='boolean'&&Number.isFinite(e.n1Percent)&&e.n1Percent>=0&&e.n1Percent<=120),engines,...config,fuelImbalanceKg:owner?.getFuelImbalanceKg?.()};");
 // Preserve explicitly entered instructor mass if avionics context is missing.
 s=once(s,"observed>=30000&&observed<=75000?observed:null;","observed>=30000&&observed<=75000?observed:state.massKg;");
 return s;
}
function patchToga(s){
 // A repeated TO push must not restart the rotation/THR HLD/400 RA state machine.
 s=once(s,"  if(previous.phase!=='GA'||previous.presses<1)return engage(previous,ctx);","  if(previous.phase==='TO'&&previous.presses>=1&&previous.atMode)return {...previous,reason:'TAKEOFF_ALREADY_ACTIVE'};\n  if(previous.phase!=='GA'||previous.presses<1)return engage(previous,ctx);");
 // Never announce N1 or THR HLD if the physical A/T is disarmed.
 s=once(s,"  if(previous.phase==='TO'){\n   // Fixed ground-roll cue","  if(ctx.atArmed===false||observedEngines===0){next.atMode='';next.thrustDemand='NONE';next.throttleFraction=0;}\n  if(previous.phase==='TO'){\n   // Fixed ground-roll cue");
 return s;
}
function extract(s,name){const re=new RegExp("^/\\* [^\\n]*?/"+name.replaceAll(".","\\.")+"\\?[^\\n]* \\*/\\ntry\\{\\n","m");const m=s.match(re);if(!m)throw Error("missing "+name);const start=m.index+m[0].length,end=s.indexOf("\n\n}catch(error){queueMicrotask(()=>{throw error});}",start);if(end<0)throw Error("end "+name);return {start,end,source:s.slice(start,end)};}
function install({bytes}){
 const patches=[['panel-mosaic-lab/cockpit/desktop-bundle-e4da0a11b25f3c4b.js','flight-scenario-core-v1.js',patchCore],['engine/afds/desktop-bundle-041e2850eaa0172a.js','flight-scenario-panel-v1.js',patchPanel],['engine/afds/desktop-bundle-041e2850eaa0172a.js','classic-toga-ch4-v1.js',patchToga]];
 for(const [file,name,patch] of patches){const s=bytes.get(file)?.toString('utf8');if(!s)throw Error('Missing pinned flight bundle '+file);const m=extract(s,name);const next=patch(m.source);new Function(next);bytes.set(file,Buffer.from(s.slice(0,m.start)+next+s.slice(m.end)));}
 const entry='panel-mosaic-lab/cockpit/index.html';let h=bytes.get(entry).toString('utf8');for(const file of new Set(patches.map(p=>p[0]))){const basename=file.split('/').pop();const re=new RegExp('('+basename.replaceAll('.','\\\\.')+'\\\\?[^\"]*)\"','g');if(!re.test(h))throw Error('Flight bundle not referenced '+basename);re.lastIndex=0;h=h.replace(re,'$1&amp;flight=PERF-AFDS-20261215\"');}bytes.set(entry,Buffer.from(h));
}
module.exports={install,patchCore,patchPanel,patchToga};
