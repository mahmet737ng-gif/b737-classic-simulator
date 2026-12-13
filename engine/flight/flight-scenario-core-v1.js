/* Unified Flight Scenario Core v1 — deterministic, offline training model.
 * NOT FCOM performance, not a certified aerodynamic model or navigation source.
 * Runway reference points are explicitly ARP-DERIVED PROVISIONAL until official
 * runway THR coordinates are imported. All bearings are TRUE, altitude MSL.
 */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737FlightScenarioCoreV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const RAD=Math.PI/180, EARTH_NM=3440.065, KT_TO_MPS=.514444, FT_PER_NM=6076.1155;
 const Laws=(typeof globalThis==='object'?globalThis.B737FlightControlLawsV1:null)||
  (typeof module==='object'&&typeof require==='function'?
   require('./flight-control-laws-v1.js'):null);
 const Envelope=(typeof globalThis==='object'?globalThis.B737ClassicLowSpeedEnvelopeV1:null)||
  (typeof module==='object'&&typeof require==='function'?
   require('./classic-low-speed-envelope-v1.js'):null);
 const Physical=(typeof globalThis==='object'?globalThis.B737EPFSIPhysicalPerformanceV1:null)||
  (typeof module==='object'&&typeof require==='function'?require('./epfsi-physical-performance-v1.js'):null);
 const AltCapture=(typeof globalThis==='object'?globalThis.B737AltitudeCaptureTrainingV1:null)||
  (typeof module==='object'&&typeof require==='function'?
   require('./altitude-capture-training-v1.js'):null);
 // User-defined training ceiling, not an AFM performance guarantee.
 const OEI_HEADING_TOLERANCE_DEG=2.5; let scenarioGeneration=0;
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 const wrap=h=>(h%360+360)%360;
 const angle=(a,b)=>((wrap(b)-wrap(a)+540)%360)-180;
 const finite=(v,lo,hi,name)=>{const n=Number(v);if(!Number.isFinite(n)||n<lo||n>hi)throw RangeError(name);return n;};
 const AIRPORTS=Object.freeze({
  OIMM:Object.freeze({icao:'OIMM',name:'Mashhad / Shahid Hashemi Nejad',lat:36.2348333,lon:59.643,elevationFt:3263,defaultRunway:'31R',
   runways:Object.freeze({ '13L':134,'13R':134,'31L':314,'31R':314 })}),
  OIII:Object.freeze({icao:'OIII',name:'Tehran / Mehrabad',lat:35.6891667,lon:51.3143333,elevationFt:3962,defaultRunway:'29L',
   runways:Object.freeze({ '11L':109,'11R':109,'29L':289,'29R':289 })}),
  OISS:Object.freeze({icao:'OISS',name:'Shiraz / Shahid Dastghaib',lat:29.5391667,lon:52.5898333,elevationFt:4927,defaultRunway:'29L',
   runways:Object.freeze({ '11L':114,'11R':114,'29L':294,'29R':294 })}),
  OIFM:Object.freeze({icao:'OIFM',name:'Esfahan / Shahid Beheshti International',lat:32.75083333,lon:51.86277778,elevationFt:5058,defaultRunway:'25R',
   runways:Object.freeze({ '07L':77.93,'25R':257.96,'07R':77.93,'25L':257.96 })})
 });
 const PRESETS=Object.freeze(['RUNWAY_READY','COLD_DARK','FINAL_5','FINAL_10','MANUAL']);
 function move(lat,lon,heading,distNm){
  const d=distNm/EARTH_NM,br=heading*RAD,la=lat*RAD,lo=lon*RAD;
  const lat2=Math.asin(Math.sin(la)*Math.cos(d)+Math.cos(la)*Math.sin(d)*Math.cos(br));
  const lon2=lo+Math.atan2(Math.sin(br)*Math.sin(d)*Math.cos(la),Math.cos(d)-Math.sin(la)*Math.sin(lat2));
  return {lat:lat2/RAD,lon:((lon2/RAD+540)%360)-180};
 }
 function distanceNm(a,b){
  const dLat=(b.lat-a.lat)*RAD,dLon=(b.lon-a.lon)*RAD,la=a.lat*RAD,lb=b.lat*RAD;
  const h=Math.sin(dLat/2)**2+Math.cos(la)*Math.cos(lb)*Math.sin(dLon/2)**2;
  return 2*EARTH_NM*Math.asin(Math.min(1,Math.sqrt(h)));
 }
 function bearing(a,b){
  const la=a.lat*RAD,lb=b.lat*RAD,dl=(b.lon-a.lon)*RAD;
  return wrap(Math.atan2(Math.sin(dl)*Math.cos(lb),Math.cos(la)*Math.sin(lb)-Math.sin(la)*Math.cos(lb)*Math.cos(dl))/RAD);
 }
 function runwayAnchor(icao,runway,thresholds){
  const airport=AIRPORTS[icao];if(!airport||!Object.hasOwn(airport.runways,runway))throw RangeError('UNKNOWN_RUNWAY');
  const verified=thresholds?.[icao]?.[runway];
  if(verified&&Number.isFinite(verified.lat)&&Number.isFinite(verified.lon)&&
      distanceNm(airport,verified)<8)
   return {lat:verified.lat,lon:verified.lon,
    quality:verified.quality==='TRAINING_ILS_PROXY'?'TRAINING_ILS_PROXY':'VERIFIED_INPUT',
    source:verified.source||'TRAINER_IMPORTED_THR',
    elevationFt:Number.isFinite(verified.elevationFt)?verified.elevationFt:airport.elevationFt,
    glideDeg:Number.isFinite(verified.glideDeg)?verified.glideDeg:3,
    tchFt:Number.isFinite(verified.tchFt)?verified.tchFt:50,
    courseTrueDeg:Number.isFinite(verified.courseTrueDeg)?verified.courseTrueDeg:airport.runways[runway]};
  // ARP approximate. NOT a surveyed runway threshold: deliberately flagged.
  return {lat:airport.lat,lon:airport.lon,quality:'PROVISIONAL_ARP',source:'AIRPORT_REFERENCE_POINT_NOT_THR'};
 }
 function newScenario(config={},thresholds={}){
  const icao=String(config.airport||'OIMM').toUpperCase();
  const airport=AIRPORTS[icao];if(!airport)throw RangeError('UNKNOWN_AIRPORT');
  const runway=String(config.runway||airport.defaultRunway).toUpperCase();
  if(!Object.hasOwn(airport.runways,runway))throw RangeError('UNKNOWN_RUNWAY');
  const kind=String(config.preset||'RUNWAY_READY').toUpperCase();
  if(!PRESETS.includes(kind))throw RangeError('UNKNOWN_PRESET');
  const anchor=runwayAnchor(icao,runway,thresholds),
   hdg=Number.isFinite(anchor.courseTrueDeg)?anchor.courseTrueDeg:airport.runways[runway],
   runwayElevationFt=Number.isFinite(anchor.elevationFt)?anchor.elevationFt:airport.elevationFt,
   glideDeg=Number.isFinite(anchor.glideDeg)?anchor.glideDeg:3,
   tchFt=Number.isFinite(anchor.tchFt)?anchor.tchFt:50;
  const finalNm=kind==='FINAL_5'?5:kind==='FINAL_10'?10:0;
  const isFinal=finalNm>0, manual=kind==='MANUAL';
  const ground=kind==='COLD_DARK'||kind==='RUNWAY_READY'||(manual&&config.airborne===false);
  const latitude=manual&&config.lat!==undefined?finite(config.lat,-90,90,'LAT'):isFinal?move(anchor.lat,anchor.lon,wrap(hdg+180),finalNm).lat:anchor.lat;
  const longitude=manual&&config.lon!==undefined?finite(config.lon,-180,180,'LON'):isFinal?move(anchor.lat,anchor.lon,wrap(hdg+180),finalNm).lon:anchor.lon;
  // FINAL_10 training starts one GS dot BELOW the received ILS beam.
   // 0.35deg per dot is the existing geometry training receiver convention;
   // not a certified angular or flight control calibration.
   const gsBelowDots=isFinal?(config.glideslopeBelowDots===undefined?
    kind==='FINAL_10'?1:0:finite(config.glideslopeBelowDots,0,2.5,'GS_BELOW_DOTS')):0;
   const initialGsDeg=glideDeg-gsBelowDots*.35;
   const defaultAlt=runwayElevationFt+(isFinal?
    Math.tan(initialGsDeg*RAD)*finalNm*FT_PER_NM+tchFt:ground?0:3000);
  const altitudeInput=manual&&config.altitudeFt!==undefined?finite(config.altitudeFt,-1000,65000,'ALTITUDE_FT'):defaultAlt;
  const alt=ground?runwayElevationFt:altitudeInput;
  if(alt<runwayElevationFt-.01)throw RangeError('ALTITUDE_BELOW_AIRPORT_SURFACE');
  const maxOperatingAltitude=Physical?.PROFILE?.maxOperatingAltitudeFt;
  if(!ground&&Number.isFinite(maxOperatingAltitude)&&alt>maxOperatingAltitude+.01)
   throw RangeError('EPFSI_ABOVE_MAX_OPERATING_ALTITUDE');
  const selectedMassKg=config.massKg===undefined?null:finite(config.massKg,30000,58286,'EPFSI_MAX_TAXI_MASS_KG');
  if(!ground&&selectedMassKg!==null&&selectedMassKg>58059)throw RangeError('EPFSI_ABOVE_MAX_TAKEOFF_WEIGHT_AIRBORNE');
  const speedInput=config.speedKt!==undefined?finite(config.speedKt,0,450,'IAS_KT'):isFinal?(finalNm===5?155:142):ground?0:220;
  const speed=ground?0:speedInput;
  if(!ground&&speed<80)throw RangeError('AIRBORNE_IAS_BELOW_TRAINING_MINIMUM');
  const oatC=config.oatC===undefined?null:finite(config.oatC,-80,60,'OAT_C');
  const initialAirData=Physical?.airData?.(speed,alt,oatC);
  const heading=manual&&config.headingDeg!==undefined?wrap(finite(config.headingDeg,0,360,'HEADING_DEG')):hdg;
  const bank=manual&&config.bankDeg!==undefined?finite(config.bankDeg,-30,30,'BANK_DEG'):0;
  const vsInput=config.vsFpm!==undefined?finite(config.vsFpm,-5000,5000,'VS_FPM'):kind==='FINAL_10'?0:isFinal?-speed*FT_PER_NM/60*Math.tan(glideDeg*RAD):0;
  const vs=ground?0:vsInput;
  const guidance={lateralMode:manual&&bank!==0?'BANK':'HEADING',verticalMode:kind==='FINAL_10'?'ALTITUDE':isFinal?'GLIDEPATH':'VS',
   headingDeg:heading,bankCommandDeg:bank,bankLimitDeg:25,altitudeFt:ground?runwayElevationFt+3000:alt,
   vsFpm:ground?1500:vs,speedKt:ground?150:speed};
  return {schema:'B737_FLIGHT_SCENARIO_STATE_V1',revision:1,scenarioGeneration:++scenarioGeneration,
   icao,airportName:airport.name,runway,runwayHeadingTrueDeg:hdg,threshold:anchor,
   preset:kind,phase:ground?'GROUND_READY':isFinal?'FINAL_APPROACH':'AIRBORNE',
   airborne:!ground,groundRoll:false,lat:latitude,lon:longitude,
   altitudeFt:alt,radioAltitudeFt:Math.max(0,alt-runwayElevationFt),
   elevationFt:runwayElevationFt,iasKt:speed,tasKt:initialAirData?.tasKt??speed,mach:initialAirData?.mach??null,
   gsKt:initialAirData?.tasKt??speed,trueHeadingDeg:heading,trueTrackDeg:heading,
   bankDeg:bank,pitchDeg:ground?0:vs>100?3:vs< -100?-2:2,vsFpm:ground?0:vs,
   glideslopeBelowDots:gsBelowDots,flapLever:0,flapActual:0,slatsFull:false,gearPosition:ground?'DOWN':(config.gear||(isFinal?'DOWN':'UP')),autoSlatTrainingFraction:0,
   massKg:selectedMassKg,
   maxOperatingAltitudeFt:Physical?.PROFILE?.maxOperatingAltitudeFt??null,
   operatingAltitudeLimitActive:Number.isFinite(Physical?.PROFILE?.maxOperatingAltitudeFt)&&alt>=Physical.PROFILE.maxOperatingAltitudeFt,
   oatC,
   // Instructor automation is independent of the aircraft's physical A/P.
   takeoffAutoMode:kind==='RUNWAY_READY',
   rotationSpeedKt:145,rotationRateDegSec:2.5,rotationTargetDeg:10,
   rotationStarted:false,
   autoSlatRequest:false,aeroEnvelope:null,altitudeCapture:null,
   target:guidance,windFromDeg:0,windKt:0,elapsedSec:0,georefQuality:anchor.quality,
   notices:['TRAINING_SURROGATE','NO_FCOM_PERFORMANCE_CLAIM',anchor.source]};
 }
 function command(state,action){
  if(!state||state.schema!=='B737_FLIGHT_SCENARIO_STATE_V1')throw TypeError('STATE');
  if(!action||typeof action!=='object')throw TypeError('ACTION');
  const next={...state,target:{...state.target},revision:state.revision+1};
  switch(action.type){
   case 'HEADING':next.target.headingDeg=wrap(finite(action.value,0,360,'HEADING'));next.target.lateralMode='HEADING';break;
   case 'BANK':next.target.bankCommandDeg=finite(action.value,-30,30,'BANK');next.target.lateralMode='BANK';break;
   case 'BANK_LIMIT':next.target.bankLimitDeg=finite(action.value,10,30,'BANK_LIMIT');break;
   case 'ALT_ACQ':{
    const selected=finite(action.value,0,65000,'ALT_ACQ_ALTITUDE');
    if(!AltCapture)throw Error('ALT_ACQ_TRAINING_ENGINE_MISSING');
    if(next.altitudeCapture?.phase!=='ACQUIRE'||
       next.altitudeCapture.targetAltitudeFt!==selected)
     next.altitudeCapture=AltCapture.begin({altitudeFt:state.altitudeFt,
      targetAltitudeFt:selected,vsFpm:state.vsFpm});
    next.target.altitudeFt=selected;next.target.verticalMode='ALT_ACQ';
    break;
   }
   case 'ALTITUDE':
    next.target.altitudeFt=finite(action.value,0,65000,'ALTITUDE');
    next.target.verticalMode='ALTITUDE';
    if(next.altitudeCapture?.phase!=='HELD'||
       next.altitudeCapture.targetAltitudeFt!==next.target.altitudeFt)
     next.altitudeCapture=null;
    break;
   case 'PITCH':
    next.target.pitchDeg=finite(action.value,-10,15,'PITCH');
    next.target.verticalMode='PITCH';next.altitudeCapture=null;
    if(action.source!=='TRAINER_AUTO_TO'&&action.source!=='FCC_CMD')
     next.takeoffAutoMode=false;
    break;
   case 'VS':
    next.target.vsFpm=finite(action.value,-5000,5000,'VS');
    next.target.verticalMode='VS';next.altitudeCapture=null;
    break;
   case 'SPEED':next.target.speedKt=finite(action.value,0,450,'SPEED');break;
   case 'AERO_CONFIG':
    if(!Envelope?.DETENTS?.includes(action.flapLever)||
      typeof action.slatsFull!=='boolean')throw RangeError('AERO_CONFIG_INPUT');
    next.flapLever=action.flapLever;
    next.flapActual=finite(action.flapActual,0,40,'ACTUAL_TE_FLAP');
    next.slatsFull=action.slatsFull;
    if(action.massKg!==undefined){
     const selected=action.massKg===null?null:finite(action.massKg,30000,58286,'EPFSI_MAX_TAXI_MASS_KG');
     if((next.airborne||next.phase==='TAKEOFF_ROLL')&&selected!==null&&selected>58059)
      throw RangeError('EPFSI_ABOVE_MAX_TAKEOFF_WEIGHT_AIRBORNE_OR_ROLL');
     next.massKg=selected;
    }
    if(action.gearPosition!==undefined){const gear=String(action.gearPosition).toUpperCase();if(!['UP','DOWN','TRANSIT'].includes(gear))throw RangeError('GEAR_POSITION');next.gearPosition=gear;}
    // Refresh the actual-flap instructor low-speed envelope immediately,
    // including a paused 10 NM FINAL preset. Never infer TE travel from
    // flap lever selection or overwrite certified ADC/FCC speed limits.
    next.aeroEnvelope=Envelope.evaluate({
     iasKt:next.iasKt,massKg:next.massKg,
     flapLever:next.flapLever,flapActual:next.flapActual,
     slatsFull:next.slatsFull,
     slatExtension:next.autoSlatTrainingFraction,
     bankDeg:next.bankDeg,airborne:next.airborne,
     autoSlatPreviouslyRequested:state.autoSlatRequest,
     takeoffTrainingProfile:next.preset==='RUNWAY_READY'
    });
    break;
   case 'GEAR_CONFIG':{const gear=String(action.position).toUpperCase();if(!['UP','DOWN','TRANSIT'].includes(gear))throw RangeError('GEAR_POSITION');next.gearPosition=gear;break;}
   case 'MANUAL_HOLD':
    // Autopilot disconnect: preserve last observed bank and vertical motion.
    // Do not let obsolete HDG SEL / ALT targets keep steering the aircraft.
    next.target.lateralMode='BANK';
    next.target.bankCommandDeg=next.bankDeg;
    next.target.verticalMode='VS';
    next.target.vsFpm=next.vsFpm;
    next.altitudeCapture=null;
    next.target.flightControlOwner='MANUAL_TRIM_NO_AP';
    next.takeoffAutoMode=false;
    break;
   case 'WIND':next.windFromDeg=wrap(finite(action.direction,0,360,'WIND_DIR'));next.windKt=finite(action.speed,0,150,'WIND_KT');break;
   case 'TAKEOFF_ROLL':
    if(state.phase!=='GROUND_READY')throw Error('NOT_GROUND_READY');
    if(state.massKg!==null&&state.massKg>58059)throw RangeError('EPFSI_ABOVE_MAX_TAKEOFF_WEIGHT');
    next.phase='TAKEOFF_ROLL';next.groundRoll=true;break;
   case 'STOP':
    if(state.airborne)throw Error('CANNOT_STOP_AIRBORNE');
    next.phase='GROUND_READY';next.groundRoll=false;next.iasKt=0;next.gsKt=0;next.vsFpm=0;break;
   case 'PAUSE':next.paused=!!action.value;break;
   default:throw RangeError('UNKNOWN_ACTION');
  }
  return next;
 }
 function step(state,dtSeconds,propulsion=null){
  const dt=finite(dtSeconds,0,2,'DT_SECONDS');
  if(state.paused||dt===0)return state;
  const s={...state,target:{...state.target},revision:state.revision+1,elapsedSec:state.elapsedSec+dt};
  const target=s.target;
  const assessAero=()=>Envelope?.evaluate({iasKt:s.iasKt,
   massKg:s.massKg,flapLever:s.flapLever,flapActual:s.flapActual,
   slatsFull:s.slatsFull,slatExtension:s.autoSlatTrainingFraction,
   bankDeg:s.bankDeg,airborne:s.airborne,
   autoSlatPreviouslyRequested:state.autoSlatRequest,
   takeoffTrainingProfile:s.preset==='RUNWAY_READY'})??null;
  if(s.phase==='GROUND_READY'){
   delete s.groundPerformance;delete s.flightPerformance;
   s.mach=0;
   s.altitudeCapture=null;
   s.airborne=false;s.iasKt=0;s.tasKt=0;s.gsKt=0;s.vsFpm=0;s.pitchDeg=0;s.bankDeg=0;
   s.autoSlatTrainingFraction=0;
   s.aeroEnvelope=assessAero();s.autoSlatRequest=false;
   s.radioAltitudeFt=Math.max(0,s.altitudeFt-s.elevationFt);return s;
  }
  const groundRoll=s.phase==='TAKEOFF_ROLL',landingRoll=s.phase==='LANDING_ROLL';
  if(!groundRoll)delete s.groundPerformance;
  if(!s.airborne)delete s.flightPerformance;
  const commandedSpeed=landingRoll?0:groundRoll?165:target.speedKt;
  const rate=groundRoll?2.4:landingRoll?1.8:s.iasKt<commandedSpeed?1.2:1;
  // Shared ISN-18 ECU N1 is the sole observed propulsion input. Do not
  // synthesize takeoff acceleration from the TO/GA label or a speed target.
  // The following coefficients are TRAINING approximations, not AFM data.
  const observed=propulsion?.valid===true&&Array.isArray(propulsion.engines)&&
   propulsion.engines.length===2&&propulsion.engines.every(e=>
    typeof e?.running==='boolean'&&Number.isFinite(e.n1Percent)&&
    e.n1Percent>=0&&e.n1Percent<=120);
  // Preserve valid engine availability through transient telemetry gaps.
  const singleEngine=observed?propulsion.engines.filter(e=>e.running).length===1:
   state.singleEngine===true;
  s.singleEngine=singleEngine;
  let maxClimbFpm=Infinity;
  s.maxClimbFpm=null;
  // Instructor engine-out heading stabilization. Retain the heading at
  // failure (runway heading on ground), not track or a stale MCP selection.
  if(singleEngine){
   const prior=state.oeiHeadingHold;
   const selected=target.headingDeg;
   const selectedBank=target.bankCommandDeg;
   const mode=target.lateralMode;
   let hold=prior?{...prior}:{referenceDeg:state.airborne?state.trueHeadingDeg:state.runwayHeadingTrueDeg,
    selectedDeg:selected,selectedBank,mode,turning:false};
   if(prior&&(Math.abs(angle(prior.selectedDeg,selected))>.1||mode!==prior.mode||
     (mode==='BANK'&&Math.abs(selectedBank-prior.selectedBank)>.1))){
    // A deliberate new lateral command remains available, rather than
    // snapping to the newly selected heading or locking out manual turns.
    hold={...hold,referenceDeg:mode==='HEADING'?selected:state.trueHeadingDeg,
     selectedDeg:selected,selectedBank,mode,turning:true};
   }
   if(hold.turning&&mode==='HEADING'&&Math.abs(angle(state.trueHeadingDeg,hold.referenceDeg))<=OEI_HEADING_TOLERANCE_DEG)
    hold.turning=false;
   s.oeiHeadingHold=hold;
  }else delete s.oeiHeadingHold;
  if(groundRoll&&Physical){
   // Ground roll shares the EP-FSI thrust/lapse model. With unavailable ECU
   // data, zero thrust is used only for the conservative coast-down branch.
   const groundEngines=observed?propulsion.engines:[
    {running:false,n1Percent:0},{running:false,n1Percent:0}];
   const groundPerformance=Physical.evaluateGround({massKg:s.massKg,iasKt:s.iasKt,
    altitudeFt:s.altitudeFt,oatC:s.oatC,flapActual:s.flapActual,gear:s.gearPosition,
    pitchDeg:s.pitchDeg,engines:groundEngines});
   const accelerationKtSec=groundPerformance.performance.accelerationKtSec;
   s.rotationSpeedKt=Math.max(145,groundPerformance.aero.stallIasKt*1.10);
   s.iasKt=clamp(s.iasKt+accelerationKtSec*dt,0,450);
   s.groundPerformance=groundPerformance;
   s.propulsion={source:observed?'EPFSI_PHYSICAL_GROUND_ROLL_MODEL':
    'NO_ENGINE_OBSERVATION_NO_SYNTHETIC_THRUST',
    thrustN:groundPerformance.propulsion.thrustN,
    dragN:groundPerformance.aero.dragN,
    liftN:groundPerformance.aero.liftN,
    rollingResistanceN:groundPerformance.ground.rollingResistanceN,
    accelerationKtSec};
  }else if(groundRoll){
   // Isolated fixture without the physical model: no synthetic acceleration.
   const accelerationKtSec=-(.12+.000025*s.iasKt*s.iasKt);
   s.iasKt=Math.max(0,s.iasKt+accelerationKtSec*dt);
   s.propulsion={source:'NO_PHYSICAL_GROUND_MODEL_NO_SYNTHETIC_THRUST',accelerationKtSec};
  }else if(s.airborne&&!landingRoll&&Physical){
   const preliminaryAero=assessAero();
   const performance=observed?Physical.evaluate({massKg:s.massKg,iasKt:s.iasKt,
    altitudeFt:s.altitudeFt,oatC:s.oatC,flapActual:s.flapActual,gear:s.gearPosition,
    bankDeg:s.bankDeg,clMax:preliminaryAero?.clMax,engines:propulsion.engines,
    commandedVsFpm:s.vsFpm,flightPathAngleDeg:Math.atan2(s.vsFpm/196.850394,Math.max(1,s.tasKt*.514444))*180/Math.PI}):null;
   if(performance){
    s.iasKt=clamp(s.iasKt+performance.performance.accelerationKtSec*dt,0,450);
    s.flightPerformance=performance;
    s.propulsion={source:'ISN18_OBSERVED_N1_TRAINING_PLANT',
     physicsModel:'EPFSI_PHYSICAL_THRUST_DRAG_MODEL',
     thrustN:performance.propulsion.thrustN,dragN:performance.aero.dragN,
     accelerationKtSec:performance.performance.accelerationKtSec,
     quality:performance.quality};
   }else{
    // No valid engine telemetry means no invented thrust or speed response.
    s.flightPerformance=null;
    s.propulsion={source:'NO_VALID_ENGINE_TELEMETRY_IAS_HELD'};
   }
  }else{
   s.flightPerformance=null;
   s.propulsion={source:'NO_VALID_ENGINE_TELEMETRY_IAS_HELD'};
  }
  // Trainer aerodynamic drag responds to actual TE flap travel, not just lever
  // selection. This is NOT a calibrated performance/engine model.
  const preliminary=assessAero();
  if(preliminary&&s.airborne&&s.propulsion?.physicsModel!=='EPFSI_PHYSICAL_THRUST_DRAG_MODEL'){
   const drag=preliminary.flapDragKtSec*Math.pow(s.iasKt/180,2)*dt;
   s.iasKt=Math.max(0,s.iasKt-drag);
   if(s.propulsion)s.propulsion.flapDragKtSec=preliminary.flapDragKtSec;
  }
  // Pitot-static air data remains available independently of engine thrust.
  // CAS/IAS drives TAS and Mach even when the ECU feed is absent or invalid.
  const liveAirData=Physical?.airData?.(s.iasKt,s.altitudeFt,s.oatC);
  if(liveAirData){s.tasKt=liveAirData.tasKt;s.mach=liveAirData.mach;}
  else{s.tasKt=s.iasKt;s.mach=null;}
  // One instructor-only Auto Slat response: request from the SAME
  // weight/flap/bank/shaker envelope, then rate-limit lift credit so neither
  // the IAS tape nor the airplane physics teleports when the request trips.
  // The frozen owner LE device remains authoritative for cockpit lamps.
  const envelopeDemand=assessAero();
  const requested=envelopeDemand?.autoSlatRequest===true&&s.airborne;
  const actualFull=s.slatsFull===true&&envelopeDemand?.autoSlatEligible===true;
  const nextSlatTarget=actualFull||requested?1:0;
  const slatSeconds=nextSlatTarget>state.autoSlatTrainingFraction?4:6;
  const previousFraction=Number.isFinite(state.autoSlatTrainingFraction)?
   state.autoSlatTrainingFraction:0;
  s.autoSlatTrainingFraction=clamp(previousFraction+
   clamp(nextSlatTarget-previousFraction,-dt/slatSeconds,dt/slatSeconds),0,1);
  if(actualFull)s.autoSlatTrainingFraction=1;
  s.aeroEnvelope=assessAero();
  s.autoSlatRequest=requested;
  if(groundRoll){
   // VR=145 kt in this classroom scenario. No pre-rotation at 128 kt.
   // Liftoff is conditional on actual pitch, NOT merely IAS >= VR.
   if(s.takeoffAutoMode===true&&s.iasKt>=s.rotationSpeedKt){
    s.rotationStarted=true;
    s.pitchDeg=clamp(state.pitchDeg+s.rotationRateDegSec*dt,0,s.rotationTargetDeg);
    s.flightControl={source:'TRAINER_AUTO_ROTATION_NOT_AP',
     desiredPitchDeg:s.rotationTargetDeg,commandedPitchDeg:s.pitchDeg};
   }else if(s.takeoffAutoMode===true)s.pitchDeg=0;
   else if(target.verticalMode==='PITCH'){
    // Manual pilot/controller input can independently follow F/D. It is
    // never auto-applied by merely making F/D command bars visible.
    s.pitchDeg=clamp(state.pitchDeg+
     clamp(target.pitchDeg-state.pitchDeg,-2.5*dt,2.5*dt),-10,15);
    s.flightControl={source:'MANUAL_PILOT_PITCH_INPUT',
     desiredPitchDeg:target.pitchDeg,commandedPitchDeg:s.pitchDeg};
   }
   const wingSupportsWeight=!Physical||
    (Number.isFinite(s.groundPerformance?.aero?.liftN)&&
     Number.isFinite(s.groundPerformance?.aero?.weightN)&&
     s.groundPerformance.aero.liftN>=s.groundPerformance.aero.weightN);
   if(s.iasKt>=s.rotationSpeedKt&&s.pitchDeg>=8&&wingSupportsWeight){
    s.airborne=true;s.groundRoll=false;s.phase='INITIAL_CLIMB';
    if(s.takeoffAutoMode===true){s.target.verticalMode='PITCH';s.target.pitchDeg=15;}
    s.target.vsFpm=Math.min(1500,maxClimbFpm);
   }
  }
  if(!s.airborne){
   s.bankDeg=0;s.vsFpm=0;s.altitudeFt=s.elevationFt;s.radioAltitudeFt=0;
  }else{
   // Rebase upward capture when the current physical plant cannot sustain its profile.
   const plan=s.altitudeCapture;
   const currentPerf=observed&&Physical?Physical.evaluate({massKg:s.massKg,iasKt:s.iasKt,altitudeFt:s.altitudeFt,oatC:s.oatC,
    flapActual:s.flapActual,gear:s.gearPosition,bankDeg:s.bankDeg,clMax:assessAero()?.clMax,
    engines:propulsion.engines,commandedVsFpm:s.vsFpm,flightPathAngleDeg:Math.atan2(s.vsFpm/196.850394,Math.max(1,s.tasKt*.514444))*180/Math.PI}):null;
   maxClimbFpm=currentPerf?.performance.maxRocFpm??0;
   s.maxClimbFpm=Number.isFinite(maxClimbFpm)?maxClimbFpm:null;
   if(currentPerf){s.flightPerformance=currentPerf;}
   if(Number.isFinite(maxClimbFpm)&&maxClimbFpm>0&&target.verticalMode==='ALT_ACQ'&&plan?.phase==='ACQUIRE'&&
      plan.targetAltitudeFt>s.altitudeFt&&AltCapture){
    const remainingRate=120*(plan.targetAltitudeFt-plan.entryAltitudeFt)/plan.durationSec*
     (1-plan.elapsedSec/plan.durationSec);
    if(remainingRate>maxClimbFpm+1e-6){
     const gap=plan.targetAltitudeFt-s.altitudeFt;
     const revised=AltCapture.begin({altitudeFt:s.altitudeFt,
      targetAltitudeFt:plan.targetAltitudeFt,vsFpm:maxClimbFpm});
     const durationSec=Math.max(revised.durationSec,120*gap/maxClimbFpm);
     s.altitudeCapture={...revised,durationSec,
      decelerationFpmPerSec:120*gap/(durationSec*durationSec)};
    }
   }
   // Do not advance an upward ALT ACQ profile while the observed plant has
   // no positive excess-power ROC. Otherwise its precomputed altitude curve
   // would climb even after the vertical-rate command is limited to zero.
   const maxOperatingAltitudeFt=Physical?.PROFILE?.maxOperatingAltitudeFt;
   const altitudeLimitBlocksClimb=Number.isFinite(maxOperatingAltitudeFt)&&
    s.altitudeFt>=maxOperatingAltitudeFt-.01&&s.altitudeCapture?.targetAltitudeFt>maxOperatingAltitudeFt;
   const blockedUpwardCapture=(Number.isFinite(maxClimbFpm)&&maxClimbFpm<=0||altitudeLimitBlocksClimb)&&
    s.altitudeCapture?.phase==='ACQUIRE'&&s.altitudeCapture.targetAltitudeFt>s.altitudeFt;
   const captureStep=target.verticalMode==='ALT_ACQ'&&
    s.altitudeCapture?.phase==='ACQUIRE'&&!blockedUpwardCapture?
    AltCapture?.advance(s.altitudeCapture,dt):null;
   if(captureStep)s.altitudeCapture=captureStep;
   let wantVS=captureStep?captureStep.vsFpm:target.vsFpm;
   if(target.verticalMode==='ALTITUDE'){
    const diff=target.altitudeFt-s.altitudeFt;
    wantVS=Math.abs(diff)<30?0:clamp(diff*2,-2500,2500);
   }else if(target.verticalMode==='GLIDEPATH'){
    const distance=distanceNm(s,s.threshold);
    const height=s.elevationFt+50+Math.tan(3*RAD)*distance*FT_PER_NM;
    wantVS=clamp(-Math.max(0,s.gsKt)*5.307+
     clamp((height-s.altitudeFt)*.8,-900,900),-2200,600);
   }
   wantVS=Math.min(wantVS,maxClimbFpm);
   const maxOperatingAltitude=Physical?.PROFILE?.maxOperatingAltitudeFt;
   if(Number.isFinite(maxOperatingAltitude)&&s.altitudeFt>=maxOperatingAltitude-.01&&wantVS>0)wantVS=0;
   const headingHold=singleEngine&&s.oeiHeadingHold&&!s.oeiHeadingHold.turning?s.oeiHeadingHold:null;
   const lateralTarget=headingHold?{...target,lateralMode:'HEADING',headingDeg:headingHold.referenceDeg}:target;
   const commanded={...lateralTarget,verticalMode:target.verticalMode==='PITCH'?'PITCH':'VS',vsFpm:wantVS};
   const control=Laws?.stepAttitude(s,commanded,dt);
   if(control){
    // Pitch, vertical response, and bank are one physical control chain.
    // Same pitch/bank targets are used by FCC flight-director bars.
    s.bankDeg=control.bankDeg;s.pitchDeg=control.pitchDeg;
    s.vsFpm=control.vsFpm;
    s.flightControl={source:'FCC_SHARED_TRAINING_CONTROL_LAWS',
     desiredBankDeg:control.desiredBankDeg,
     desiredPitchDeg:control.desiredPitchDeg,
     commandedBankDeg:control.commandedBankDeg,
     commandedPitchDeg:control.commandedPitchDeg,
     desiredVsFpm:control.desiredVsFpm};
   }else{
    // Fallback for isolated fixture environments without the new module.
    const limit=Number.isFinite(target.bankLimitDeg)?target.bankLimitDeg:25;
    const error=angle(s.trueHeadingDeg,lateralTarget.headingDeg);
    const bank=lateralTarget.lateralMode==='BANK'?lateralTarget.bankCommandDeg:clamp(error*.65,-limit,limit);
    s.bankDeg+=clamp(bank-s.bankDeg,-3.2*dt,3.2*dt);
    const desiredPitch=target.verticalMode==='PITCH'?clamp(target.pitchDeg,-10,15):
     clamp(2+Math.atan2(wantVS/60*.3048,Math.max(s.tasKt*KT_TO_MPS,35))/RAD,-10,15);
    s.pitchDeg+=clamp(desiredPitch-s.pitchDeg,-1.15*dt,1.15*dt);
    const actualVs=clamp(Math.tan((s.pitchDeg-2)*RAD)*Math.max(s.tasKt*KT_TO_MPS,35)*60/.3048,-5000,5000);
    s.vsFpm+=clamp(actualVs-s.vsFpm,-420*dt,420*dt);
   }
   if(captureStep){
    // One capture profile owns ACTUAL vertical motion and the FCC director
    // uses its very same V/S. Roll still follows the ordinary AFDS controller.
    // Constant vertical deceleration is deliberate trainer behavior.
    const pitchDemand=Laws?.pitchForVs?.(captureStep.vsFpm,s.tasKt);
    if(Number.isFinite(pitchDemand))
     s.pitchDeg=clamp(state.pitchDeg+
      clamp(pitchDemand-state.pitchDeg,-1.6*dt,1.6*dt),-10,15);
    s.vsFpm=captureStep.vsFpm;
    s.flightControl={...(s.flightControl||{}),
     source:'ALT_ACQ_SHARED_TRAINING_PROFILE',
     commandedPitchDeg:Number.isFinite(pitchDemand)?pitchDemand:s.pitchDeg,
     desiredVsFpm:captureStep.vsFpm};
   }
   // Limit actual climb after every vertical controller (including TOGA/manual)
   // and before altitude/RA integration. Descent and MCP selection stay intact.
   if(Number.isFinite(maxClimbFpm)&&s.vsFpm>0){
    s.vsFpm=Math.min(s.vsFpm,maxClimbFpm);
    if(s.flightControl&&Number.isFinite(s.flightControl.desiredVsFpm))
     s.flightControl.desiredVsFpm=Math.min(s.flightControl.desiredVsFpm,maxClimbFpm);
   }
   // Bounded training disturbance. Positive bank is toward the heavier right wing.
   // The shared controller continues to apply its corrective bank command.
   const imbalance=propulsion?.fuelImbalanceKg;
   if(Number.isFinite(imbalance)){
    const rollBiasDegSec=clamp(imbalance/453*.12,-1.2,1.2);
    s.bankDeg=clamp(s.bankDeg+rollBiasDegSec*dt,-45,45);
    s.fuelBalance={imbalanceKg:imbalance,rollBiasDegSec,source:'TRAINING_LATERAL_FUEL_MASS'};
   }else delete s.fuelBalance;
   // Gravity coordinated-turn relation, using the RATE-LIMITED bank angle.
   const velocity=Math.max(s.tasKt*KT_TO_MPS,50);
   const turnDegPerSec=(9.80665*Math.tan(s.bankDeg*RAD)/velocity)/RAD;
   // Small instructor-only asymmetric-thrust yaw; stabilized heading is
   // bounded symmetrically and wrap-safe (including north crossing).
   const yawBias=headingHold&&observed?(propulsion.engines[0].running?.35:-.35):0;
   const nextHeading=wrap(s.trueHeadingDeg+(turnDegPerSec+yawBias)*dt);
   s.trueHeadingDeg=headingHold?wrap(headingHold.referenceDeg+clamp(
    angle(headingHold.referenceDeg,nextHeading),-OEI_HEADING_TOLERANCE_DEG,OEI_HEADING_TOLERANCE_DEG)):nextHeading;
   const oldAlt=s.altitudeFt;
   const calculatedAltitude=captureStep?captureStep.altitudeFt:s.altitudeFt+s.vsFpm/60*dt;
   const operatingCeiling=Physical?.PROFILE?.maxOperatingAltitudeFt;
   const boundedAltitude=Number.isFinite(operatingCeiling)&&oldAlt<=operatingCeiling?
    Math.min(operatingCeiling,calculatedAltitude):calculatedAltitude;
   s.altitudeFt=Math.max(s.elevationFt,boundedAltitude);
   s.maxOperatingAltitudeFt=Number.isFinite(operatingCeiling)?operatingCeiling:null;
   s.operatingAltitudeLimitActive=Number.isFinite(operatingCeiling)&&s.altitudeFt>=operatingCeiling-.01;
   if(s.operatingAltitudeLimitActive&&s.vsFpm>0){
    s.vsFpm=0;
    if(s.flightControl&&Number.isFinite(s.flightControl.desiredVsFpm)&&s.flightControl.desiredVsFpm>0)
     s.flightControl.desiredVsFpm=0;
   }
   if(captureStep?.phase==='HELD'){
    s.altitudeFt=captureStep.targetAltitudeFt;s.vsFpm=0;
    s.target.verticalMode='ALTITUDE';
    s.target.altitudeFt=captureStep.targetAltitudeFt;
   }
   if(target.verticalMode==='ALTITUDE'&&
      (target.altitudeFt-oldAlt)*(target.altitudeFt-s.altitudeFt)<=0){
    s.altitudeFt=target.altitudeFt;s.vsFpm=0;
   }
   s.radioAltitudeFt=Math.max(0,s.altitudeFt-s.elevationFt);
   // Runway touchdown follows the modeled flare to near-surface altitude.
   // Never teleport the airplane from ~80 ft RA to touchdown merely because
   // it crossed the runway threshold. This is a training touchdown proxy.
   const thrDist=distanceNm(s,s.threshold);
   const inboundDelta=angle(s.trueHeadingDeg,s.runwayHeadingTrueDeg);
   const nearCenterline=thrDist*Math.abs(Math.sin(inboundDelta*RAD))<.08;
   if(s.preset.startsWith('FINAL_')&&s.airborne===true&&
       thrDist<.75&&nearCenterline&&s.radioAltitudeFt<=8){
    s.phase='LANDING_ROLL';s.airborne=false;s.iasKt=Math.min(s.iasKt,145);
    s.vsFpm=0;s.altitudeFt=s.elevationFt;s.radioAltitudeFt=0;s.pitchDeg=0;s.bankDeg=0;
   }
  }
  const windTo=wrap(s.windFromDeg+180),heading=s.trueHeadingDeg;
  const speedEast=Math.sin(heading*RAD)*s.tasKt+Math.sin(windTo*RAD)*s.windKt;
  const speedNorth=Math.cos(heading*RAD)*s.tasKt+Math.cos(windTo*RAD)*s.windKt;
  s.gsKt=Math.max(0,Math.hypot(speedEast,speedNorth));
  s.trueTrackDeg=s.gsKt<.01?heading:wrap(Math.atan2(speedEast,speedNorth)/RAD);
  if(s.gsKt>0&&s.phase!=='GROUND_READY'){
   const next=move(s.lat,s.lon,s.trueTrackDeg,s.gsKt*dt/3600);
   s.lat=next.lat;s.lon=next.lon;
  }
  return s;
 }
 return Object.freeze({VERSION:'FLIGHT-SCENARIO-CORE-0001',
  OEI_HEADING_TOLERANCE_DEG,AIRPORTS,PRESETS,newScenario,command,step,move,distanceNm,bearing,runwayAnchor,wrap,angle});
});
