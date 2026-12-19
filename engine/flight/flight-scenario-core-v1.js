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
 const AltCapture=(typeof globalThis==='object'?globalThis.B737AltitudeCaptureTrainingV1:null)||
  (typeof module==='object'&&typeof require==='function'?
   require('./altitude-capture-training-v1.js'):null);
 // User-defined training ceiling, not an AFM performance guarantee.
 const OEI_MAX_CLIMB_FPM=400,OEI_HEADING_TOLERANCE_DEG=2.5;
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 const wrap=h=>(h%360+360)%360;
 const angle=(a,b)=>((wrap(b)-wrap(a)+540)%360)-180;
 const finite=(v,lo,hi,name)=>{const n=Number(v);if(!Number.isFinite(n)||n<lo||n>hi)throw RangeError(name);return n;};
 // BEGIN 737-500/18.5K QRH AEO ENERGY ANCHOR
 // FlySepehran B737 Classic QRH Rev.06 PDF 368/371 (500), 758/761 (500W).
 // Max-climb/clean UAS rates anchor the training thrust/drag balance, not a
 // commanded rate, certified simulator envelope or civil flight data.
 const climb185QRH={"737-500@18500":{"uas_climb_280":{"20000":[[32000,4000],[34000,3800],[44000,2700],[54000,2000],[64000,1500]],"25000":[[32000,3200],[34000,3000],[44000,2100],[54000,1500],[64000,1100]]},"uas_climb_M073":{"30000":[[32000,3400],[34000,3100],[44000,2100],[54000,1400],[64000,800]],"35000":[[32000,2700],[34000,2500],[44000,1500],[54000,800]]},"n1_CLB":{"20000":[[-50,84.1],[-40,86.0],[-30,87.8],[-20,89.6],[-10,91.3],[0,93.1],[10,93.5],[20,92.8],[30,91.9]],"25000":[[-50,85.7],[-40,87.6],[-30,89.5],[-20,91.3],[-10,93.1],[0,94.4],[10,93.8],[20,93.0],[30,92.1]],"30000":[[-50,87.1],[-40,89.0],[-30,90.9],[-20,92.8],[-10,94.6],[0,94.6],[10,94.0],[20,93.2]],"35000":[[-50,89.9],[-40,91.9],[-30,93.8],[-20,95.7],[-10,95.2],[0,94.6],[10,94.0]],"37000":[[-50,90.5],[-40,92.5],[-30,94.5],[-20,96.0],[-10,95.2],[0,94.6],[10,94.0]]}},"737-500W@18500":{"uas_climb_280":{"20000":[[32000,4100],[36000,3600],[44000,2800],[52000,2200],[60000,1800]],"25000":[[32000,3300],[36000,2900],[44000,2200],[52000,1700],[60000,1300]]},"uas_climb_M073":{"30000":[[32000,3400],[36000,3000],[44000,2200],[52000,1600],[60000,1200]],"35000":[[32000,2800],[36000,2400],[44000,1700],[52000,1100],[60000,400]]},"n1_CLB":{"20000":[[-50,84.1],[-40,86.0],[-30,87.8],[-20,89.6],[-10,91.3],[0,93.1],[10,93.5],[20,92.8],[30,91.9]],"25000":[[-50,85.7],[-40,87.6],[-30,89.5],[-20,91.3],[-10,93.1],[0,94.4],[10,93.8],[20,93.0],[30,92.1]],"30000":[[-50,87.1],[-40,89.0],[-30,90.9],[-20,92.8],[-10,94.6],[0,94.6],[10,94.0],[20,93.2]],"35000":[[-50,89.9],[-40,91.9],[-30,93.8],[-20,95.7],[-10,95.2],[0,94.6],[10,94.0]],"37000":[[-50,90.5],[-40,92.5],[-30,94.5],[-20,96.0],[-10,95.2],[0,94.6],[10,94.0]]}}};
 function climb185Anchor(context,mass){
  const ft=context?.pressureAltitudeFt,isa=context?.isaDeltaC;
  const tables=climb185QRH[context?.variant];
  if(!tables||![ft,isa,mass].every(Number.isFinite)||ft<=20000||ft>=37000||Math.abs(isa)>35)return null;
  const n1=tables.n1_CLB;
  const interp=(rows,x)=>{
   if(!rows?.length||x<rows[0][0]||x>rows.at(-1)[0])return null;
   for(let i=0;i<rows.length;i++){
    const [hi,value]=rows[i];if(x===hi)return value;
    if(x<hi&&i){const [lo,a]=rows[i-1];return a+(value-a)*(x-lo)/(hi-lo);}
   }
   return null;
  };
  const climbFt=Math.min(ft,35000),levels=[20000,25000,30000,35000];
  const bracket=levels.findIndex(h=>h>=climbFt),hi=levels[bracket],lo=climbFt===hi?hi:levels[bracket-1];
  const ref=h=>{
   const high=h>=30000,rows=(high?tables.uas_climb_M073:tables.uas_climb_280)[h];
   const rate=interp(rows,mass);if(rate===null)return null;
   const tr=1-6.87535e-6*h,pressure=Math.pow(tr,5.2559),dr=Math.pow(tr,4.2561);
   const mach=high?.73:Math.sqrt(5*(Math.pow(1+(Math.pow(1+.2*(280/661.4788)**2,3.5)-1)/pressure,2/7)-1));
   const cas=high?661.4788*Math.sqrt(5*(Math.pow(1+pressure*(Math.pow(1+.2*mach*mach,3.5)-1),2/7)-1)):280;
   const tat=(288.15*tr)*(1+.2*mach*mach)-273.15,limit=interp(n1[h],tat);
   if(limit===null)return null;
   const vel=cas*KT_TO_MPS/Math.sqrt(dr),rq=.5*1.225*(cas*KT_TO_MPS)**2;
   const rw=mass*9.80665,rcl=rw/(rq*91.04),rd=rq*91.04*(.024+.036*rcl*rcl);
   const rt=2*Math.pow((limit-22)/78,1.25)*18500*4.44822*Math.pow(dr,.72)*clamp(1-vel/480,.50,1);
   return (rd+rw*(rate*.3048/60)/vel)/rt;
  };
  const a=ref(lo),b=hi===lo?a:ref(hi);
  if(![a,b].every(Number.isFinite))return null;
  const scale=hi===lo?a:a+(b-a)*((climbFt-lo)/(hi-lo));
  // Continuous training transition; exact physical reference points at
  // FL250, FL300 and FL350. No published climb data claimed between the
  // two speeds or beyond the tabulated maximum reference altitude.
  const blend=Math.min(1,(ft-20000)/5000,(37000-ft)/2000);
  const tempIsa=288.15*(1-6.87535e-6*ft),densityFactor=Math.pow(tempIsa/(tempIsa+isa),.72);
  return {scale:(1+(scale-1)*blend)*densityFactor,variant:context.variant,pressureAltitudeFt:ft,isaDeltaC:isa};
 }
 // END 737-500/18.5K QRH AEO ENERGY ANCHOR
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
 const PRESETS=Object.freeze(['RUNWAY_READY','COLD_DARK','READY_FOR_START','READY_FOR_TAKEOFF','FINAL_5','FINAL_10','MANUAL']);
 const TRAINER_ROTATION_KT=140;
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
  const ground=['COLD_DARK','RUNWAY_READY','READY_FOR_START','READY_FOR_TAKEOFF'].includes(kind)||(manual&&config.airborne===false);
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
  const speedInput=config.speedKt!==undefined?finite(config.speedKt,0,450,'IAS_KT'):isFinal?(finalNm===5?155:142):ground?0:220;
  const speed=ground?0:speedInput;
  if(!ground&&speed<80)throw RangeError('AIRBORNE_IAS_BELOW_TRAINING_MINIMUM');
  const heading=manual&&config.headingDeg!==undefined?wrap(finite(config.headingDeg,0,360,'HEADING_DEG')):hdg;
  const bank=manual&&config.bankDeg!==undefined?finite(config.bankDeg,-30,30,'BANK_DEG'):0;
  const vsInput=config.vsFpm!==undefined?finite(config.vsFpm,-5000,5000,'VS_FPM'):kind==='FINAL_10'?0:isFinal?-speed*FT_PER_NM/60*Math.tan(glideDeg*RAD):0;
  const vs=ground?0:vsInput;
  const guidance={lateralMode:manual&&bank!==0?'BANK':'HEADING',verticalMode:kind==='FINAL_10'?'ALTITUDE':isFinal?'GLIDEPATH':'VS',
   headingDeg:heading,bankCommandDeg:bank,bankLimitDeg:25,altitudeFt:ground?runwayElevationFt+3000:alt,
   vsFpm:ground?1500:vs,speedKt:ground?150:speed};
  return {schema:'B737_FLIGHT_SCENARIO_STATE_V1',revision:1,
   icao,airportName:airport.name,runway,runwayHeadingTrueDeg:hdg,threshold:anchor,
   preset:kind,phase:ground?'GROUND_READY':isFinal?'FINAL_APPROACH':'AIRBORNE',
   airborne:!ground,groundRoll:false,lat:latitude,lon:longitude,
   altitudeFt:alt,radioAltitudeFt:Math.max(0,alt-runwayElevationFt),
   elevationFt:runwayElevationFt,iasKt:speed,tasKt:speed,
   gsKt:speed,trueHeadingDeg:heading,trueTrackDeg:heading,
   bankDeg:bank,pitchDeg:ground?0:vs>100?3:vs< -100?-2:2,vsFpm:ground?0:vs,
   glideslopeBelowDots:gsBelowDots,flapLever:0,flapActual:0,slatsFull:false,autoSlatTrainingFraction:0,
   massKg:config.massKg===undefined?null:finite(config.massKg,30000,75000,'MASS_KG'),
   // Arm on the takeoff roll, independently of startup preset and the A/P.
   takeoffAutoMode:false,
   rotationSpeedKt:TRAINER_ROTATION_KT,rotationRateDegSec:2.5,rotationTargetDeg:10,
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
   case 'HEADING':next.target.headingDeg=wrap(finite(action.value,0,360,'HEADING'));next.target.lateralMode='HEADING';
    if(action.source==='FCC_CMD'&&action.lateralAuthority==='FMC_LNAV')next.target.lateralAuthority='FMC_LNAV';
    else delete next.target.lateralAuthority;break;
   case 'BANK':next.target.bankCommandDeg=finite(action.value,-30,30,'BANK');next.target.lateralMode='BANK';delete next.target.lateralAuthority;break;
   case 'BANK_LIMIT':next.target.bankLimitDeg=finite(action.value,10,30,'BANK_LIMIT');break;
   case 'ALT_ACQ':{
    const selected=finite(action.value,0,65000,'ALT_ACQ_ALTITUDE');
    if(!AltCapture)throw Error('ALT_ACQ_TRAINING_ENGINE_MISSING');
    if(next.altitudeCapture?.phase!=='ACQUIRE'||
       next.altitudeCapture.targetAltitudeFt!==selected)
     next.altitudeCapture=AltCapture.begin({altitudeFt:state.altitudeFt,
      targetAltitudeFt:selected,vsFpm:state.vsFpm,predictive:action.predictive===true});
    next.target.altitudeFt=selected;next.target.verticalMode='ALT_ACQ';delete next.target.verticalAuthority;
    break;
   }
   case 'ALTITUDE':
    next.target.altitudeFt=finite(action.value,0,65000,'ALTITUDE');
    next.target.verticalMode='ALTITUDE';delete next.target.verticalAuthority;
    if(next.altitudeCapture?.phase!=='HELD'||
       next.altitudeCapture.targetAltitudeFt!==next.target.altitudeFt)
     next.altitudeCapture=null;
    break;
   case 'PITCH':
    next.target.pitchDeg=finite(action.value,-10,15,'PITCH');
    next.target.verticalMode='PITCH';delete next.target.verticalAuthority;next.altitudeCapture=null;
    if(action.source!=='TRAINER_AUTO_TO'&&action.source!=='FCC_CMD')
     next.takeoffAutoMode=false;
    break;
   case 'VS':
    next.target.vsFpm=finite(action.value,-5000,5000,'VS');
    next.target.verticalMode='VS';next.altitudeCapture=null;
    if(action.verticalAuthority==='MCP_VS')next.target.verticalAuthority='MCP_VS';
    else if(action.source==='FCC_CMD'&&['MCP_LVL_CHG_SPEED','FMC_VNAV_CLIMB_SPEED','FMC_VNAV_DESCENT_SPEED'].includes(action.verticalAuthority))
     next.target.verticalAuthority=action.verticalAuthority;
    else delete next.target.verticalAuthority;
    break;
   case 'SPEED':next.target.speedKt=finite(action.value,0,450,'SPEED');break;
   case 'AERO_CONFIG':
    if(!Envelope?.DETENTS?.includes(action.flapLever)||
      typeof action.slatsFull!=='boolean')throw RangeError('AERO_CONFIG_INPUT');
    next.flapLever=action.flapLever;
    next.flapActual=finite(action.flapActual,0,40,'ACTUAL_TE_FLAP');
    next.slatsFull=action.slatsFull;
    if(action.massKg!==undefined)
     next.massKg=action.massKg===null?null:finite(action.massKg,30000,75000,'MASS_KG');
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
     takeoffTrainingProfile:['RUNWAY_READY','READY_FOR_TAKEOFF'].includes(next.preset)
    });
    break;
   case 'MANUAL_HOLD':
    // Autopilot disconnect: preserve last observed bank and vertical motion.
    // Do not let obsolete HDG SEL / ALT targets keep steering the aircraft.
    next.target.lateralMode='BANK';delete next.target.lateralAuthority;
    next.target.bankCommandDeg=next.bankDeg;
    next.target.verticalMode='VS';
    next.target.vsFpm=next.vsFpm;delete next.target.verticalAuthority;
    next.altitudeCapture=null;
    next.target.flightControlOwner='MANUAL_TRIM_NO_AP';
    next.takeoffAutoMode=false;
    break;
   case 'WIND':next.windFromDeg=wrap(finite(action.direction,0,360,'WIND_DIR'));next.windKt=finite(action.speed,0,150,'WIND_KT');break;
   case 'TAKEOFF_ROLL':
    if(state.phase!=='GROUND_READY')throw Error('NOT_GROUND_READY');
    next.phase='TAKEOFF_ROLL';next.groundRoll=true;
    next.takeoffAutoMode=true;next.rotationStarted=false;
    next.rotationSpeedKt=TRAINER_ROTATION_KT;break;
   case 'STOP':
    if(state.airborne)throw Error('CANNOT_STOP_AIRBORNE');
    next.phase='GROUND_READY';next.groundRoll=false;next.iasKt=0;next.tasKt=0;next.gsKt=0;next.vsFpm=0;next.pitchDeg=0;
    next.takeoffAutoMode=false;next.rotationStarted=false;break;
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
   takeoffTrainingProfile:['RUNWAY_READY','READY_FOR_TAKEOFF'].includes(s.preset)})??null;
  if(s.phase==='GROUND_READY'){
   s.altitudeCapture=null;
   s.airborne=false;s.iasKt=0;s.tasKt=0;s.gsKt=0;s.vsFpm=0;s.pitchDeg=0;s.bankDeg=0;
   s.autoSlatTrainingFraction=0;
   s.aeroEnvelope=assessAero();s.autoSlatRequest=false;
   s.radioAltitudeFt=Math.max(0,s.altitudeFt-s.elevationFt);return s;
  }
  const groundRoll=s.phase==='TAKEOFF_ROLL',landingRoll=s.phase==='LANDING_ROLL';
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
  // Live telemetry loss must not silently switch to target-speed acceleration.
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
  const enteredMass=propulsion?.oeiContext?.massKg;
  const mass=count===1&&Number.isFinite(enteredMass)&&enteredMass>=30000&&enteredMass<=75000?enteredMass:Number.isFinite(s.massKg)?s.massKg:54000;
  if(count===1&&Number.isFinite(enteredMass)&&enteredMass>=30000&&enteredMass<=75000)s.massKg=mass;
  let densityRatio=Math.max(.20,Math.pow(Math.max(.25,1-6.87535e-6*Math.max(0,s.altitudeFt)),4.2561));
  let v=Math.max(s.iasKt*KT_TO_MPS/Math.sqrt(densityRatio),35);
  const q=.5*1.225*Math.pow(Math.max(s.iasKt*KT_TO_MPS,30),2);
  const weight=mass*9.80665;
  const cl=weight/(q*91.04*Math.max(.5,Math.cos(s.bankDeg*RAD)));
  let drag=q*91.04*(.024+.036*cl*cl+.0015*s.flapActual+.012*gear)+(count===1?6500:0);
  const rating=Number.isFinite(propulsion?.ratedThrustLbf)?clamp(propulsion.ratedThrustLbf,18000,24000):20000;
  const normalized=effective?effective.reduce((sum,e)=>sum+(e.running?Math.pow(clamp((e.n1Percent-22)/78,0,1),1.25):0),0):0;
  // QRH 100 fpm clean OEI reference anchors the existing thrust/drag plant.
  // Never command flight controls, set MCP altitude or manufacture an engine failure.
  let qrhScale=null,qrhReference=null;
  const ref=propulsion?.oeiCalibration;
  if(observed&&count===1&&s.airborne&&gear<.05&&s.flapActual<.1&&ref?.quality==='QRH_ANCHORED_TRAINING'&&
   ref.failedSide===(effective[0].running?'RT':'LT')&&[ref.altitudeFt,ref.massKg,ref.kias,ref.n1Pct].every(Number.isFinite)&&
   ref.massKg>0&&ref.n1Pct>22&&ref.n1Pct<=120&&ref.criterionFpm===100){
   const dr=Math.max(.20,Math.pow(Math.max(.25,1-6.87535e-6*Math.max(0,ref.altitudeFt)),4.2561));
   const rv=Math.max(ref.kias*KT_TO_MPS/Math.sqrt(dr),35),rq=.5*1.225*Math.pow(Math.max(ref.kias*KT_TO_MPS,30),2),rw=ref.massKg*9.80665;
   const rcl=rw/(rq*91.04),rd=rq*91.04*(.024+.036*rcl*rcl)+6500;
   const rt=Math.pow(clamp((ref.n1Pct-22)/78,0,1),1.25)*rating*4.44822*Math.pow(dr,.72)*clamp(1-rv/480,.50,1);
   const scale=(rd+rw*(ref.criterionFpm*.3048/60)/rv)/rt;
   if(Number.isFinite(scale)&&scale>.25&&scale<4){qrhScale=scale;qrhReference=ref;}
  }
  let thrust=normalized*rating*4.44822*Math.pow(densityRatio,.72)*clamp(1-v/480,.50,1)*(qrhScale??1);
  // Use one continuous signed-energy surface for live OEI dynamics. The old
  // reference path remains solely for older test/isolated fixtures.
  const context=propulsion?.oeiContext,side=effective?.[0]?.running?'RT':'LT';
  const oeiPoint=observed&&count===1&&s.airborne&&context?.side===side?globalThis.B737QrhOeiV1?.point({...context,massKg:mass,altitudeFt:s.altitudeFt,iasKt:s.iasKt,n1Pct:effective.find(e=>e.running)?.n1Percent,flapActual:s.flapActual,gearExtension:gear,bankDeg:s.bankDeg}):null;
  if(oeiPoint){thrust=oeiPoint.thrustN;drag=oeiPoint.dragN;v=oeiPoint.velocityMps;densityRatio=oeiPoint.densityRatio;}
  // BEGIN 737-500/18.5K AEO PLANT HOOK
  const climb185=observed&&count===2&&rating===18500&&s.airborne&&gear<.05&&s.flapActual<.1?
   climb185Anchor(propulsion?.aeoClimbContext,mass):null;
  if(climb185)thrust*=climb185.scale;
  // END 737-500/18.5K AEO PLANT HOOK
  const excess=thrust-drag;
  const availableClimbFpm=clamp(excess*v/weight*60/.3048,0,5000);
  const singleEngine=observed?propulsion.engines.filter(e=>e.running).length===1:
   state.singleEngine===true;
  s.singleEngine=singleEngine;
  const maxClimbFpm=live?availableClimbFpm:(singleEngine?400:5000);
  s.maxClimbFpm=maxClimbFpm;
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
  const brake=propulsion?.parkingBrake===true;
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
    gearExtension:gear,massKg:mass,telemetryAgeSec:age,calibrated:!!oeiPoint||qrhScale!==null,qrhCalibration:qrhReference,qrhThrustScale:qrhScale,aeoClimbCalibration:climb185,oeiPerformance:oeiPoint??null,signedExcessFpm:excess*v/weight*60/.3048};
  }else{
   s.iasKt=Math.max(0,s.iasKt+clamp(commandedSpeed-s.iasKt,-rate*dt,rate*dt));
   s.propulsion={source:'KINEMATIC_TRAINING_FALLBACK'};
   if(s.airborne){const aero=assessAero();s.iasKt=Math.max(0,s.iasKt-(aero?.flapDragKtSec??0)*Math.pow(s.iasKt/180,2)*dt);}
  }
  if(s.propulsion){s.propulsion.engineCount=count;s.propulsion.n1Equivalent=count>0?effective.filter(e=>e.running).reduce((sum,e)=>sum+e.n1Percent,0)/count:0;}
  s.tasKt=oeiPoint?oeiPoint.tasKt*(s.iasKt/Math.max(1,oeiPoint.iasKt)):live&&s.airborne?s.iasKt/Math.sqrt(densityRatio):s.iasKt;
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
   // 140 KIAS is this simulator's takeoff-roll trigger, not a computed VR.
   // Liftoff is conditional on actual pitch, NOT merely IAS >= VR.
   if(!brake&&s.takeoffAutoMode===true&&s.iasKt>=s.rotationSpeedKt){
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
   if(!brake&&s.iasKt>=s.rotationSpeedKt&&s.pitchDeg>=8){
    s.airborne=true;s.groundRoll=false;s.phase='INITIAL_CLIMB';
    if(s.takeoffAutoMode===true){s.target.verticalMode='PITCH';s.target.pitchDeg=15;}
    s.target.vsFpm=Math.min(1500,maxClimbFpm);
   }
  }
  if(!s.airborne){
   s.bankDeg=0;s.vsFpm=0;s.altitudeFt=s.elevationFt;s.radioAltitudeFt=0;
  }else{
   // Rebase upward capture if engine failure makes the profile unattainable.
   const plan=s.altitudeCapture;
   if(live&&maxClimbFpm>0&&target.verticalMode==='ALT_ACQ'&&plan?.phase==='ACQUIRE'&&
      plan.targetAltitudeFt>s.altitudeFt&&AltCapture){
    const remainingRate=120*(plan.targetAltitudeFt-plan.entryAltitudeFt)/plan.durationSec*
     (1-plan.elapsedSec/plan.durationSec);
    if(remainingRate>maxClimbFpm+1e-6){
     const gap=plan.targetAltitudeFt-s.altitudeFt;
     const revised=AltCapture.begin({altitudeFt:s.altitudeFt,
      targetAltitudeFt:plan.targetAltitudeFt,vsFpm:maxClimbFpm});
     const durationSec=Math.max(revised.durationSec,120*gap/maxClimbFpm);
     s.altitudeCapture={...revised,durationSec,...(plan.predictive===true?{predictive:true}:{}),
      decelerationFpmPerSec:120*gap/(durationSec*durationSec)};
    }
   }
   const captureStep=target.verticalMode==='ALT_ACQ'&&
    s.altitudeCapture?.phase==='ACQUIRE'&&(!live||s.altitudeCapture.targetAltitudeFt<=s.altitudeFt||maxClimbFpm>0)?
    AltCapture?.advance(s.altitudeCapture,dt):null;
   if(captureStep)s.altitudeCapture=captureStep;
   let wantVS=captureStep?captureStep.vsFpm:target.vsFpm;
   if(target.verticalMode==='ALTITUDE'){
    const diff=target.altitudeFt-s.altitudeFt;
    wantVS=Laws?.altitudeVs(s.altitudeFt,target.altitudeFt)??clamp(diff*2,-2500,2500);
   }else if(target.verticalMode==='GLIDEPATH'){
    const distance=distanceNm(s,s.threshold);
    const height=s.elevationFt+50+Math.tan(3*RAD)*distance*FT_PER_NM;
    wantVS=clamp(-Math.max(0,s.gsKt)*5.307+
     clamp((height-s.altitudeFt)*.8,-900,900),-2200,600);
   }
   // Selected V/S is a PITCH demand. Current excess power describes
   // sustainable climb at constant IAS, not the instantaneous pitch limit.
   // Permit a bounded exchange of actual kinetic energy while the engines
   // spool; the same energy balance above removes that energy from IAS.
   // The reserve expires as IAS approaches the training maneuver floor.
   // This is a training approximation, not an AFM or certified FCC law.
   const selectedVS=target.verticalMode==='VS'&&target.verticalAuthority==='MCP_VS';
   const speedOnPitch=target.verticalMode==='VS'&&['MCP_LVL_CHG_SPEED','FMC_VNAV_CLIMB_SPEED','FMC_VNAV_DESCENT_SPEED'].includes(target.verticalAuthority);
   const maneuverFloor=s.aeroEnvelope?.minimumManeuverKt;
   // LVL CHG and VNAV SPD can spend airspeed ABOVE their commanded IAS
   // to climb momentarily above the constant-speed rate. Otherwise the
   // plant clips the positive pitch correction and overspeed persists.
   const floor=speedOnPitch&&Number.isFinite(target.speedKt)?
    Math.max(target.speedKt,maneuverFloor??0):maneuverFloor;
   const reserve=(selectedVS||speedOnPitch)&&live&&effective&&count>0&&Number.isFinite(floor)?
    Math.max(0,((s.iasKt*KT_TO_MPS/Math.sqrt(densityRatio))**2-
      (floor*KT_TO_MPS/Math.sqrt(densityRatio))**2)/(2*9.80665*(target.verticalAuthority==='FMC_VNAV_CLIMB_SPEED'?4:8)))*60/.3048:0;
   const transientClimbFpm=reserve>0?clamp(excess*v/weight*60/.3048+reserve,0,5000):maxClimbFpm;
   const verticalCapacityFpm=Math.max(maxClimbFpm,transientClimbFpm);
   if(s.propulsion&&(selectedVS||speedOnPitch))s.propulsion.verticalCapacityFpm=verticalCapacityFpm;
   wantVS=Math.min(wantVS,verticalCapacityFpm);
   const headingHold=singleEngine&&s.oeiHeadingHold&&!s.oeiHeadingHold.turning?s.oeiHeadingHold:null;
   const lateralTarget=headingHold?{...target,lateralMode:'HEADING',lateralAuthority:null,headingDeg:headingHold.referenceDeg}:target;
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
   if(live||singleEngine){
    s.vsFpm=Math.min(s.vsFpm,verticalCapacityFpm);
    if(s.flightControl&&Number.isFinite(s.flightControl.desiredVsFpm))
     s.flightControl.desiredVsFpm=Math.min(s.flightControl.desiredVsFpm,verticalCapacityFpm);
   }
   // Bounded training disturbance. Positive bank is toward the heavier right wing.
   // The shared controller continues to apply its corrective bank command.
   const imbalance=propulsion?.fuelImbalanceKg;
   if(Number.isFinite(imbalance)){
    const rollBiasDegSec=clamp(imbalance/453*.12,-1.2,1.2);
    s.bankDeg=clamp(s.bankDeg+rollBiasDegSec*dt,-45,45);
    s.fuelBalance={imbalanceKg:imbalance,rollBiasDegSec,source:'TRAINING_LATERAL_FUEL_MASS'};
   }else delete s.fuelBalance;
   // Apply the trainer LNAV envelope after disturbances too, before
   // feeding the bank back into the turn kinematics.
   if(lateralTarget.lateralAuthority==='FMC_LNAV')s.bankDeg=clamp(s.bankDeg,-25,25);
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
   s.altitudeFt=Math.max(s.elevationFt,captureStep&&(!live||captureStep.vsFpm<=maxClimbFpm)?
    captureStep.altitudeFt:s.altitudeFt+s.vsFpm/60*dt);
   if(captureStep?.phase==='HELD'&&(!live||Math.abs(captureStep.targetAltitudeFt-s.altitudeFt)<1)){
    s.altitudeFt=captureStep.targetAltitudeFt;s.vsFpm=0;
    s.target.verticalMode='ALTITUDE';
    s.target.altitudeFt=captureStep.targetAltitudeFt;
   }else if(captureStep?.predictive===true&&captureStep.phase==='HELD'){
    // Reinitialize a missed physical capture instead of treating elapsed
    // profile time as proof of reaching the selected altitude.
    s.altitudeCapture=null;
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
  if(!s.airborne&&s.iasKt===0){s.gsKt=0;s.trueTrackDeg=s.trueHeadingDeg;}
  if(s.gsKt>0&&s.phase!=='GROUND_READY'){
   const next=move(s.lat,s.lon,s.trueTrackDeg,s.gsKt*dt/3600);
   s.lat=next.lat;s.lon=next.lon;
  }
  return s;
 }
 return Object.freeze({VERSION:'FLIGHT-SCENARIO-CORE-0001',
  OEI_MAX_CLIMB_FPM,OEI_HEADING_TOLERANCE_DEG,AIRPORTS,PRESETS,newScenario,command,step,move,distanceNm,bearing,runwayAnchor,wrap,angle});
});
