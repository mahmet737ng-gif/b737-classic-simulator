/* MCP AFDS integration slice 1: deterministic educational state machine.
 * Not an autopilot flight dynamics model; unobserved FMS/NAV, capture, and servo
 * conditions stay UNKNOWN. No EP-FSI-specific MCP breaker/feed is asserted.
 */
(function(root,factory){
 "use strict";const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;
 if(root)root.B737McpModeCoreV1=api;
})(typeof globalThis!=="undefined"?globalThis:null,function(){
"use strict";
const Rules=globalThis.B737McpFCOMCh4NumericV1||(typeof module==="object"&&typeof require==="function"?require("./mcp-fcom-ch4-numeric-v1.js"):null);
// Decision-only Ch4 model. Browser module loads before this AFDS core;
 // CommonJS import is used only by deterministic Node regression tests.
const SpeedLimit=globalThis.B737ClassicSpeedLimitCh4V1||
 (typeof module==='object'&&typeof require==='function'?
 require('./classic-speed-limit-ch4-v1.js'):null);
const STATES=Object.freeze({UNVERIFIED:"UNVERIFIED",ABSENT:"ABSENT",INSTRUCTOR_OBSERVED:"INSTRUCTOR_OBSERVED",SIMULATED_DC1:"SIMULATED_DC1"});
const lateral=Object.freeze(["HDG_SEL","LNAV","VOR_LOC"]);
const vertical=Object.freeze(["LVL_CHG","ALT_HLD","VS","VNAV"]);
const thrust=Object.freeze(["N1","SPEED"]);
const FCOM_AP_DISCONNECT_REASONS=Object.freeze([
 "CONTROL_WHEEL_AP_DISCONNECT","AP_DISENGAGE_BAR_DOWN",
 "AP_ENGAGE_PADDLE_OFF","ILLUMINATED_AP_ENGAGE_SWITCH",
 "TOGA_BELOW_2000_RA","DUAL_AP_TOGA_AFTER_TOUCHDOWN",
 "CONTROL_WHEEL_TRIM","STAB_TRIM_AUTOPILOT_CUTOUT",
 "AP_A_HYDRAULIC_PRESSURE_LOST","AP_B_HYDRAULIC_PRESSURE_LOST",
 "LEFT_IRS_FAILURE","RIGHT_IRS_FAILURE","ELECTRICAL_POWER_LOST",
 "CRITICAL_SENSOR_INPUT_LOST","EFI_TRANSFER_REPOSITIONED",
 "RADIO_ALT_FAILURE_AFTER_LOC_GS_2S"
]);
// FCOM 4.10.4–4.10.11: one active command per A/T, pitch, roll, and
// AFDS channel. New selections replace the previous mode atomically.
// SPEED is A/T; LVL CHG is pitch MCP SPD, NOT another A/T SPEED command.
const MODE_OWNERS=Object.freeze({
 thrust, pitch:vertical, roll:lateral,
 afds:Object.freeze(["CMD_A","CWS_A","CMD_B","CWS_B"])
});
const autoSpeedPitch=mode=>mode==="ALT_HLD"||mode==="VS";
const buttons=Object.freeze(["VNAV","LNAV","N1","SPEED","LVL_CHG","HDG_SEL","VOR_LOC","APP","ALT_HLD","VS","CMD_A","CWS_A","CMD_B","CWS_B"]);
const rejected=(s,reason)=>({...s,lastRejection:reason,revision:s.revision+1});
const clone=v=>JSON.parse(JSON.stringify(v));
function initialState(){return {
 schema:"B737_MCP_AFDS_V1",revision:0,
 electrical:{globalPowerPossible:null,feed:STATES.UNVERIFIED,mcpPower:null,course2Power:null,electronic1:null,dc1:null,batteryBus:null,rawRevision:null},
 fd:{left:false,right:false},autoThrottleArm:false,
 values:{courseL:261,courseR:261,speed:110,machHundredths:60,heading:134,altitude:10000,verticalSpeed:0},
  speedDisplayMode:"IAS",bankAngleLimit:20,
 modes:{lateral:null,vertical:null,thrust:null,autopilot:null},
 evidence:{fmcRouteReady:null,approachCapture:null},fmcGuidance:null,
 autoThrustByPitch:false,lvlChgPhase:'UNKNOWN',lvlChgManualArm:false,earlyTakeoffThrustInhibit:false,
 pending:{approach:false},selectors:{vorLoc:false},armed:{pitch:null,roll:null},
 capture:{pitch:null,roll:null},altAcquireReferenceFt:null,altHoldReferenceFt:null,override:{pitch:false,roll:false,altHold:false},
 nav:{loc:false,gs:false},togaActive:false,togaPhase:null,togaSingleEngine:false,togaAtMode:null,togaTargetKt:null,togaDual:false,togaFdAutoPopUp:false,togaRollDefault:null,landing:{airborneSeen:false,touchdownSec:null,gaArmed:false},dualApproach:{second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null},flight:null,targets:{pitch:null,roll:null},
 speedLimit:SpeedLimit?.initialState?.()??null,flightDirectorBarsRetracted:false,
 lastRejection:null,lastAutopilotDisengagement:null,lastFmcModeDisengagement:null
};}
function globalPowerPossible(bus){
 if(!bus||typeof bus!=="object")return null;
 // Evaluation is a global absence proof, NOT an MCP equipment-feed assignment.
 const keys=["generator1","generator2","transfer1","transfer2","main1","main2","acStandby","groundService","dc1","dc2","battery","hotBattery","switchedHotBattery","dcStandby"];
 // No MCP AC-only assumption: all possible AC and DC classes must be absent.
 if(keys.some(x=>!Object.hasOwn(bus,x)))return null;
 if(keys.some(x=>bus[x]===true))return true;
 if(keys.every(x=>bus[x]===false))return false;
 return null;
}
/* MCP-0008. Training electrical feeds are computed only when the V7 result
 * explicitly publishes DC BUS 1 / BAT BUS; never infer power from APU RUN,
 * a switch position, or an unrelated generator. P18-1 D1 = AFDS MCP DC;
 * P6-2 B2 = AFDS MCP CRS 2 (photo-labelled candidate CB assignments).
 * Course 2 retains a separate battery-bus indication path. This is trainer
 * wiring, not EP-FSI WDM certification. */
function projectPower(s){
 const e=s.electrical,global=e.globalPowerPossible;
 const mainCb=globalThis.B737UnifiedCB?.available('mcp.power');
 const course2Cb=globalThis.B737UnifiedCB?.available('mcp.course2');
 // MRG CL IV.6 p.186: MCP (DC) is on ELECTRONIC 1 - 28VDC,
 // not generically every load on DC BUS 1. Raw DC1 is a documented V7
 // proxy only when the finer electronic-bus power has not been published.
 const main=global===false||mainCb===false||e.electronic1===false?false:
  e.electronic1===true?true:null;
 const course2=global===false||course2Cb===false||e.batteryBus===false?false:
  e.batteryBus===true?true:null;
 // Never invent a powered MCP from an instructor UI click. Only ATA24 V7
 // bus telemetry and the actual registered circuit breaker can energize it.
 const feed=main===false?STATES.ABSENT:main===true?STATES.SIMULATED_DC1:STATES.UNVERIFIED;
 return {globalPowerPossible:global,feed,mcpPower:main,course2Power:course2,
  electronic1:e.electronic1,dc1:e.dc1,batteryBus:e.batteryBus,rawRevision:e.rawRevision};
}
function exitToga(s){
 if(!s.togaActive)return;
 s.togaActive=false;s.togaPhase=null;s.togaSingleEngine=false;
 s.togaAtMode=null;s.togaTargetKt=null;s.togaDual=false;s.togaFdAutoPopUp=false;s.togaRollDefault=null;
 s.dualApproach.second=null;
 if(['GA','THR_HLD','N1','ARM'].includes(s.modes.thrust))s.modes.thrust=s.autoThrottleArm?'ARM':null;
 s.autoThrustByPitch=false;
}
function clearGuidance(s){
 // A/T is an independent axis. F/D and A/P disconnection cannot disarm
 // the A/T or erase its independently selected active speed/thrust mode.
 const thrust=s.modes.thrust,activeToga=s.togaActive;
 exitToga(s);
 const keep=activeToga?s.modes.thrust:thrust;
 clearModes(s);
 s.modes.thrust=s.autoThrottleArm?(['SPEED','N1','THR_HLD'].includes(keep)?keep:'ARM'):null;
}
const isAp=id=>/^(CMD|CWS)_[AB]$/.test(id||'');
const togaProtected=s=>s.togaActive&&(!Number.isFinite(s.flight?.radioAltitudeFt)||s.flight.radioAltitudeFt<400);
const speedBlank=s=>s.modes.vertical==='VNAV'||s.modes.thrust==='FMC_SPD'||(s.togaActive&&s.togaPhase==='GA'&&!s.togaSingleEngine);
const atSelectedAltitude=s=>s.modes.vertical==='ALT_HLD'&&Number.isFinite(s.flight?.altitudeFt)&&Math.abs(s.values.altitude-s.flight.altitudeFt)<=100;
function clearModes(s){
 s.modes={lateral:null,vertical:null,thrust:null,autopilot:null};
 s.pending.approach=false;s.selectors.vorLoc=false;
 s.armed={pitch:null,roll:null};s.capture={pitch:null,roll:null};s.altAcquireReferenceFt=null;s.altHoldReferenceFt=null;
 s.override={pitch:false,roll:false,altHold:false};s.nav={loc:false,gs:false};
 s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};
 s.targets={pitch:null,roll:null};s.flight=null;s.togaActive=false;s.togaPhase=null;s.togaSingleEngine=false;s.togaAtMode=null;s.togaTargetKt=null;s.togaDual=false;s.togaFdAutoPopUp=false;s.togaRollDefault=null;
 s.autoThrustByPitch=false;s.lvlChgPhase='UNKNOWN';s.lvlChgManualArm=false;s.earlyTakeoffThrustInhibit=false;
 s.speedLimit=SpeedLimit?.initialState?.()??null;
 s.flightDirectorBarsRetracted=false;
}
function selectPitch(s,id){
 const previous=s.modes.vertical;
 const wasSpeed=s.modes.thrust==='SPEED'||s.modes.thrust==='FMC_SPD'||previous==='LVL_CHG'||previous==='VNAV';
 const priorThrust=s.modes.thrust;
 const next=previous===id&&s.capture.pitch!=='ALT_ACQ'?null:id;
 s.modes.vertical=next;if(!['LVL_CHG','VS'].includes(next))s.earlyTakeoffThrustInhibit=false;s.altAcquireReferenceFt=null;s.altHoldReferenceFt=next==='ALT_HLD'&&Number.isFinite(s.flight?.altitudeFt)?s.flight.altitudeFt:null;
 if(next==='VS'&&Number.isFinite(s.flight?.verticalSpeedFpm)){
  s.values.verticalSpeed=Rules.normalize('verticalSpeed',s.flight.verticalSpeedFpm);
 }
 s.capture.pitch=null;s.override.pitch=false;s.override.altHold=false;
 s.targets.pitch=null;if(!s.pending.approach)s.armed.pitch=null;
 // Transition from a pitch-owned auto A/T SPEED mode: the new pitch mode
 // replaces the old one, with exactly one illuminated pitch selector.
 if(s.autoThrustByPitch){
  s.modes.thrust=s.autoThrottleArm?'ARM':null;
  s.autoThrustByPitch=false;
 }
 if(next==="LVL_CHG"){
  // FCOM 4.10.9: if A/T SPEED was active, retain the selected IAS/MACH
  // as the pitch TARGET, not as a competing A/T MCP SPD annunciation.
  // With qualified active aircraft-altitude evidence the Chapter 4 LVL CHG
  // A/T can select N1 in climb or RETARD then ARM in descent. Without a
  // measured altitude, leave A/T in ARM rather than invent the direction.
  if(previous==='VNAV'&&Number.isFinite(s.fmcGuidance?.targetKt)){
   s.speedDisplayMode='IAS';s.values.speed=Rules.normalize('speed',s.fmcGuidance.targetKt);
  }else if(!wasSpeed){
   const f=s.flight;
   const ias=f?.iasKt??f?.indicatedAirspeedKt;
   const alt=f?.pressureAltitudeFt??f?.altitudeFt;
   const mach=f?.mach??Rules?.casToMach(ias,alt);
   if(s.speedDisplayMode==='MACH'&&Number.isFinite(mach)){
    s.values.machHundredths=Rules.normalize('machHundredths',mach*100);
   }else if(Number.isFinite(ias)){
    s.values.speed=Rules.normalize('speed',ias);
   }
  }
  s.modes.thrust=null;s.lvlChgPhase='UNKNOWN';s.lvlChgManualArm=false;
  if(Number.isFinite(s.flight?.secondsSinceLiftoff)&&s.flight.secondsSinceLiftoff<150&&priorThrust==='N1')s.modes.thrust='N1';
  setLvlChgThrust(s);
 }else if(next==="VNAV"){
  // A generic VNAV selection cannot prove N1/RETARD/FMC SPD.
  s.modes.thrust=s.autoThrottleArm&&s.fmcGuidance?.vertical?(s.fmcGuidance.thrust==='FMC SPD'?'FMC_SPD':s.fmcGuidance.thrust):null;
 }else if(autoSpeedPitch(next)&&s.autoThrottleArm){
  // FCOM 4.10.5/4.10.11: V/S and ALT HOLD engage A/T SPEED.
  s.modes.thrust="SPEED";
  s.autoThrustByPitch=true;
 }
}
// FCOM SHI 4.10.8-9 and 4.20.15: no N1 auto reduction via LVL CHG
// during the first 150 s after liftoff. State is never inferred from the
// speed selector or a fixed training engine N1 percentage.
function setLvlChgThrust(s){
 if(s.modes.vertical!=='LVL_CHG'||s.autoThrottleArm!==true||s.capture.pitch==='ALT_ACQ')return;
 const measured=s.flight?.altitudeFt,selected=s.values.altitude;
 if(!Number.isFinite(measured)||!Number.isFinite(selected))return;
 const diff=selected-measured;
 const direction=diff>50?'CLIMB':diff< -50?'DESCENT':'LEVEL';
 if(direction!==s.lvlChgPhase){
  s.lvlChgPhase=direction;s.lvlChgManualArm=false;
  s.modes.thrust=direction==='DESCENT'?'RETARD':direction==='CLIMB'&&s.modes.thrust==='N1'?'N1':null;
 }
 if(s.lvlChgManualArm)return;
 if(direction==='CLIMB'){
  const elapsed=s.flight?.secondsSinceLiftoff;
  // Flight phase is necessarily known if elapsed is present. Outside a
  // documented just-takeoff interval only qualified phase may enable N1.
  if(Number.isFinite(elapsed)&&elapsed<150){/* retain existing takeoff thrust; do not reduce */}
  else if(s.flight?.establishedEnroute===true||
          Number.isFinite(elapsed)&&elapsed>=150)s.modes.thrust='N1';
 }else if(direction==='DESCENT'&&s.modes.thrust==='RETARD'&&
   s.flight?.thrustIdleConfirmed===true)s.modes.thrust='ARM';
}
function changeSpeedMode(s,mode){
 if(mode===s.speedDisplayMode)return;
 const altitude=s.flight?.pressureAltitudeFt??s.flight?.altitudeFt;
 if(mode==='MACH'){
  const m=Rules?.casToMach(s.values.speed,altitude);
  if(Number.isFinite(m))s.values.machHundredths=Rules.normalize('machHundredths',m*100);
 }else{
  const k=Rules?.machToCas(s.values.machHundredths/100,altitude);
  if(Number.isFinite(k))s.values.speed=Rules.normalize('speed',k);
 }
 s.speedDisplayMode=mode;
}
function transition(state,action){
 if(!state||state.schema!=="B737_MCP_AFDS_V1")throw Error("AFDS state required");
 if(!action||typeof action.type!=="string")throw Error("AFDS action required");
 let s=clone(state);
 const done=()=>{s.lastRejection=null;s.revision++;return s;};
 if(action.type==="RESET")return initialState();
 if(action.type==='FLIGHT_RESET'){
  if(action.confirmed!==true||action.source!=='SIMULATED_FCC')return rejected(s,'QUALIFIED_FLIGHT_RESET_REQUIRED');
  exitToga(s);s.flight=null;s.landing={airborneSeen:false,touchdownSec:null,gaArmed:false};return done();
 }
 if(action.type==='TOGA_STATUS'){
  if(action.confirmed!==true||action.source!=='SIMULATED_FCC'||!s.togaActive||
     action.phase!==s.togaPhase||!['N1','THR HLD','ARM','GA',''].includes(action.atMode))
   return rejected(s,'UNQUALIFIED_TOGA_STATUS');
  const allowed=s.togaPhase==='TO'?['N1','THR HLD','ARM','']:['GA','ARM',''];
  if(!allowed.includes(action.atMode))return rejected(s,'TOGA_THRUST_PHASE_MISMATCH');
  s.togaAtMode=s.autoThrottleArm?(action.atMode||null):null;
  s.togaFdAutoPopUp=action.fdAutoPopUp===true;
  if(s.togaPhase==='TO'&&s.togaRollDefault==='HDG_SEL'&&!s.modes.lateral&&!s.selectors.vorLoc)s.modes.lateral='HDG_SEL';
  s.togaTargetKt=Number.isFinite(action.targetSpeedKt)?action.targetSpeedKt:null;
  if(s.togaPhase==='GA'&&s.togaSingleEngine&&Number.isFinite(s.togaTargetKt)){
   s.speedDisplayMode='IAS';s.values.speed=Rules.normalize('speed',s.togaTargetKt);
  }
  s.modes.thrust=s.autoThrottleArm?(action.atMode==='THR HLD'?'THR_HLD':action.atMode||'ARM'):null;
  return done();
 }
 if(action.type==='TOGA_RELEASE'){
  if(action.confirmed!==true||action.source!=='SIMULATED_FCC')return rejected(s,'UNQUALIFIED_TOGA_RELEASE');
  exitToga(s);
  return done();
 }
 if(action.type==='TOGA_ENGINE_STATUS'){
  if(action.confirmed!==true||action.source!=='SIMULATED_FCC'||s.togaActive!==true)
   return rejected(s,'UNQUALIFIED_TOGA_ENGINE_UPDATE');
  s.togaSingleEngine=action.singleEngine===true;
  return done();
 }
 if(action.type==='TOGA_ENGAGED'){
  if(action.confirmed!==true||action.source!=='SIMULATED_FCC'||s.electrical.mcpPower!==true||!['TO','GA'].includes(action.phase))
   return rejected(s,'TOGA_REQUIRES_CONFIRMED_FCC');
  s.pending.approach=false;s.selectors.vorLoc=false;s.armed={pitch:null,roll:null};
  s.capture={pitch:null,roll:null};s.nav={loc:false,gs:false};
  s.modes.lateral=null;s.modes.vertical=null;
  const preserveDual=s.dualApproach.coupled&&action.dualApGA===true;
  s.togaDual=preserveDual;s.togaFdAutoPopUp=false;s.togaRollDefault=null;
  s.override={pitch:false,roll:false,altHold:false};s.targets={pitch:null,roll:null};
  if(!preserveDual)s.dualApproach.second=null;
  s.dualApproach.coupled=false;s.dualApproach.flareArmed=false;
  s.dualApproach.flareEngaged=false;s.dualApproach.retard=false;
  s.flightDirectorBarsRetracted=false;s.togaActive=true;
  s.togaPhase=action.phase==='GA'?'GA':'TO';
  s.togaSingleEngine=action.singleEngine===true;
  s.togaAtMode=s.autoThrottleArm&&(s.togaPhase==='TO'?['N1','ARM']:['GA','ARM']).includes(action.atMode)?action.atMode:null;
  s.togaTargetKt=Number.isFinite(action.targetSpeedKt)?action.targetSpeedKt:null;
  s.togaFdAutoPopUp=action.fdAutoPopUp===true;s.togaRollDefault=action.rollMode==='HDG SEL'?'HDG_SEL':null;
  if(s.togaPhase==='TO'&&s.togaRollDefault==='HDG_SEL')s.modes.lateral='HDG_SEL';
  s.modes.thrust=s.autoThrottleArm?(s.togaAtMode||'ARM'):null;s.autoThrustByPitch=false;
  if(s.togaPhase==='GA'&&s.togaSingleEngine&&Number.isFinite(s.togaTargetKt)){
   s.speedDisplayMode='IAS';s.values.speed=Rules.normalize('speed',s.togaTargetKt);
  }
  return done();
 }
 // Verified hardware retune is an approved APP exit. A NAV signal
 // dropout or another push of the unlit APP switch is not.
 if(action.type==="NAV_RETUNED"){
  if(action.confirmed!==true||action.source!=="VHF_NAV_HARDWARE"||
     !["CAPT","FO"].includes(action.seat)||
     !Number.isInteger(action.previousFrequencyKhz)||
     !Number.isInteger(action.activeFrequencyKhz)||
     action.previousFrequencyKhz===action.activeFrequencyKhz)
   return rejected(s,"QUALIFIED_ACTIVE_NAV_RETUNE_REQUIRED");
  if(s.pending.approach){
   s.pending.approach=false;s.selectors.vorLoc=false;s.armed={pitch:null,roll:null};
   s.capture={pitch:null,roll:null};s.nav={loc:false,gs:false};
   s.modes.lateral=null;s.modes.vertical=null;
   s.dualApproach={second:null,coupled:false,flareArmed:false,
    flareEngaged:false,retard:false,touchdownStartSec:null};
   s.targets={pitch:null,roll:null};
  }
  return done();
 }
 if(action.type==="FCC_ALTITUDE_CAPTURE"){
  if(action.confirmed!==true||action.source!=="SIMULATED_FCC"||
     !["ACQUIRE","HOLD"].includes(action.stage))
   return rejected(s,"UNVERIFIED_FCC_ALTITUDE_CAPTURE");
  if(s.electrical.mcpPower!==true||!/^CMD_[AB]$/.test(s.modes.autopilot||""))
   return rejected(s,"NO_POWERED_CMD_FOR_ALT_CAPTURE");
  if(action.stage==="ACQUIRE"){
   if(!["VS","LVL_CHG"].includes(s.modes.vertical)&&!(s.togaActive&&s.togaPhase==="GA"))
    return rejected(s,"ALT_ACQ_REQUIRES_VS_OR_LEVEL_CHANGE");
   if(s.togaActive&&s.togaPhase==='GA'){
    if(togaProtected(s))return rejected(s,'TOGA_PITCH_PROTECTED_BELOW_400_RA');
    if(s.togaDual&&s.flight?.gaSingleChannelTrimReady!==true)
     return rejected(s,'DUAL_GA_SINGLE_CHANNEL_TRIM_NOT_CONFIRMED');
    const wasDual=s.togaDual;exitToga(s);s.modes.vertical='LVL_CHG';
    if(!s.modes.lateral&&!wasDual)s.modes.lateral='HDG_SEL';
   }
   s.earlyTakeoffThrustInhibit=false;s.capture.pitch="ALT_ACQ";s.altAcquireReferenceFt=s.values.altitude;s.armed.pitch=null;
   if(s.autoThrottleArm){s.modes.thrust="SPEED";s.autoThrustByPitch=true;}
  }else{
   if(s.capture.pitch!=="ALT_ACQ")
    return rejected(s,"ALT_HOLD_REQUIRES_CONFIRMED_ACQ");
   s.earlyTakeoffThrustInhibit=false;s.capture.pitch="ALT_HOLD";s.modes.vertical="ALT_HLD";s.altHoldReferenceFt=s.altAcquireReferenceFt??s.values.altitude;s.altAcquireReferenceFt=null;
   s.armed.pitch=null;s.override.pitch=false;
   if(s.autoThrottleArm){s.modes.thrust="SPEED";s.autoThrustByPitch=true;}
  }
  return done();
 }
 if(action.type==="AP_DISENGAGE_CONFIRMED"){
  if(!["COCKPIT_HARDWARE","SIMULATED_FCC"].includes(action.source)||
    action.confirmed!==true||!FCOM_AP_DISCONNECT_REASONS.includes(action.reason))
   return rejected(s,"UNVERIFIED_AP_DISCONNECT_EVENT");
  if(!s.modes.autopilot)return rejected(s,"AUTOPILOT_NOT_ENGAGED");
  s.lastAutopilotDisengagement={reason:action.reason,source:action.source};
  s.modes.autopilot=null;s.togaDual=false;s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};s.override={pitch:false,roll:false,altHold:false};
  s.targets={pitch:null,roll:null};
  // With both F/Ds OFF, an A/P disconnect leaves no guidance owner.
  if(!s.fd.left&&!s.fd.right&&(!s.togaActive||!s.togaFdAutoPopUp&&!['TOGA_BELOW_2000_RA','DUAL_AP_TOGA_AFTER_TOUCHDOWN'].includes(action.reason)))clearGuidance(s);
  // FCOM: switching the A/P off does NOT turn F/D select switches off;
  // command bars may stay visible with valid pitch+roll F/D modes.
  return done();
 }
 if(action.type==="ELECTRICAL"){
  const source=action.snapshot;
  if(!source||source.schema!=="B737_ELECTRICAL_V7_RESULT"||!source.bus)throw Error("Electrical V7 evaluated snapshot required");
  s.electrical.globalPowerPossible=globalPowerPossible(source.bus);
  s.electrical.rawRevision=source.revision;
  const trit=v=>v===true?true:v===false?false:null;
  s.electrical.dc1=trit(source.bus.dc1);
  // When electronic1 is explicitly UNKNOWN, preserve that uncertainty.
  s.electrical.electronic1=Object.hasOwn(source.bus,"electronic1")?
   trit(source.bus.electronic1):s.electrical.dc1;
  s.electrical.batteryBus=trit(source.bus.battery);
  s.electrical=projectPower(s);
  if(s.electrical.mcpPower!==true){
   if(s.modes.autopilot)s.lastAutopilotDisengagement={
    reason:"ELECTRICAL_POWER_LOST",source:"SIMULATED_FCC"};
   clearModes(s);s.autoThrottleArm=false;s.landing={airborneSeen:false,touchdownSec:null,gaArmed:false};
  }
  return done();
 }
 if(action.type==="SPEED_LIMIT_FCC"){
  // Only an explicitly observed, qualified simulator FCC may change AFDS.
  // Instructor/test-lab speed values cannot drive real/virtual flight modes.
  const f=action.sample;
  if(!SpeedLimit||f?.schema!=='B737_CH4_FCC_SPEED_LIMIT_SAMPLE_V1'||
    f.confirmed!==true||f.source!=='SIMULATED_FCC')
   return rejected(s,'QUALIFIED_CH4_FCC_SAMPLE_REQUIRED');
  if(s.electrical.mcpPower!==true)return rejected(s,'MCP_BUS_OR_CB_NOT_POWERED');
  const pitch=s.nav.gs?'G/S':
   s.capture.pitch==='ALT_HOLD'||s.modes.vertical==='ALT_HLD'?'ALT_HOLD':
   s.modes.vertical==='VNAV'?
     (['VNAV_PTH','VNAV_SPD'].includes(f.vnavPitchMode)?f.vnavPitchMode:null):
   s.modes.vertical;
  const frame={...f,type:'FCC_SPEED_LIMIT',confirmed:true,source:'SIMULATED_FCC',
   pitchMode:pitch,
   commandSource:s.modes.vertical==='VNAV'?'FMC':
     'MCP',
   selectedMcpCasKt:s.speedDisplayMode==='IAS'?s.values.speed:
    Rules?.machToCas(s.values.machHundredths/100,s.flight?.pressureAltitudeFt??s.flight?.altitudeFt),
   atArmed:s.autoThrottleArm,
   atSpeedControl:s.modes.thrust==='SPEED'||f.fmcAtSpeedConfirmed===true,
   afdsEngaged:s.fd.left||s.fd.right||!!s.modes.autopilot,
   afdsSpeedControl:s.modes.vertical==='LVL_CHG'||f.afdsSpeedConfirmed===true,
   apEngaged:!!s.modes.autopilot,
   gsCaptured:s.nav.gs,
   cwsMode:s.modes.autopilot?.startsWith('CWS_')===true||
    s.override.pitch===true};
  try{s.speedLimit=SpeedLimit.transition(s.speedLimit||SpeedLimit.initialState(),frame);}
  catch(error){return rejected(s,'INVALID_CH4_FCC_'+String(error.message||error));}
  const result=SpeedLimit.view(s.speedLimit);
  if(result.reversion==='LVL_CHG_MINIMUM'||result.reversion==='LVL_CHG_PERFORMANCE'||
   result.reversion==='LVL_CHG_VMO'){
   // Chapter 4's explicit mode transition; not a synthetic aircraft servo.
   exitToga(s);s.modes.vertical='LVL_CHG';s.capture.pitch=null;s.override.pitch=false;
   s.targets.pitch=null;s.armed.pitch=null;
   s.modes.thrust=null;s.autoThrustByPitch=false;
  }else if(result.reversion==='AT_SPEED_PLACARD'&&s.autoThrottleArm){
   s.modes.thrust='SPEED';s.autoThrustByPitch=false;
  }else if(result.reversion==='AP_DISENGAGE_FD_RETRACT'){
   // FD SELECT switches remain ON; command bars retract independently.
   if(s.modes.autopilot)s.lastAutopilotDisengagement={reason:'MINIMUM_SPEED_CLIMB_UNMAINTAINABLE',source:'SIMULATED_FCC'};
   s.modes.autopilot=null;s.flightDirectorBarsRetracted=true;
  }
  // AFDS_VMO_SPEED_CONTROL is an evidence-gated demand, not a named
  // selector change: the FCOM does not specify which button illuminates.
  return done();
 }
 if(action.type==="OBSERVE_POWER"){
  // Backward-compatible rejection for old training clients; no power mutation.
  return rejected(s,"MCP_POWER_OWNED_BY_ELECTRICAL_V7");
 }
 if(action.type==="EFIS_SOURCE_TRANSFER"){
  // FCOM 4.20: repositioning EFI transfer disengages the autopilot.
  if(!s.modes.autopilot)return state;
  s.lastAutopilotDisengagement={reason:"EFI_TRANSFER_REPOSITIONED",source:"COCKPIT_HARDWARE"};
  s.modes.autopilot=null;s.togaDual=false;s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};s.override.pitch=false;s.override.roll=false;
  s.targets.pitch=null;s.targets.roll=null;if(!s.fd.left&&!s.fd.right&&!s.togaActive)clearGuidance(s);
  return done();
 }
 if(action.type==='FMC_GUIDANCE'){
  const g=action.sample;
  if(g?.confirmed!==true||g.source!=='SIMULATED_FCC'||typeof g.lateral!=='boolean'||typeof g.vertical!=='boolean')return rejected(s,'INVALID_FMC_GUIDANCE');
  const vertical=g.vertical&&['VNAV SPD','VNAV PTH'].includes(g.mode);
  // A bounded publication gap suspends guidance; it is not evidence that
  // a selected mode dropped. It cannot grant an initial selector capture.
  const pendingLateral=!g.lateral&&g.pendingLateral==='TRANSPORT_STALE'&&s.modes.lateral==='LNAV';
  const pendingVertical=!vertical&&g.pendingVertical==='TRANSPORT_STALE'&&s.modes.vertical==='VNAV';
  const reason=typeof g.reason==='string'?g.reason:null;
  const lateralReason=typeof g.lateralReason==='string'?g.lateralReason:reason;
  const verticalReason=typeof g.verticalReason==='string'?g.verticalReason:reason;
  const previous=s.fmcGuidance;
  s.fmcGuidance={lateral:g.lateral,vertical,lnavEngage:g.lateral&&g.lnavEngage===true,vnavEngage:vertical&&g.vnavEngage===true,
   mode:pendingVertical?previous?.mode??null:['VNAV SPD','VNAV PTH'].includes(g.mode)?g.mode:null,
   targetKt:vertical&&Number.isFinite(g.targetKt)?g.targetKt:null,reason,lateralReason,verticalReason,pendingLateral,pendingVertical,
   thrust:vertical&&['FMC SPD','N1','RETARD','ARM'].includes(g.thrust)?g.thrust:null};
  const lost={};
  if(!g.lateral&&!pendingLateral&&s.modes.lateral==='LNAV'){
   s.modes.lateral=null;s.capture.roll=null;lost.lateral={mode:'LNAV',reason:lateralReason??'FMC_LATERAL_GUIDANCE_UNAVAILABLE'};
  }
  if(!vertical&&!pendingVertical&&s.modes.vertical==='VNAV'){
   s.modes.vertical=null;s.capture.pitch=null;s.modes.thrust=null;lost.vertical={mode:'VNAV',reason:verticalReason??'FMC_VERTICAL_GUIDANCE_UNAVAILABLE'};
  }
  if(lost.lateral||lost.vertical)s.lastFmcModeDisengagement={...lost,source:g.source,revision:s.revision+1};
  if(s.modes.vertical==='VNAV'&&s.autoThrottleArm)s.modes.thrust=s.fmcGuidance.thrust==='FMC SPD'?'FMC_SPD':s.fmcGuidance.thrust;
  return done();
 }
 if(action.type==="EVIDENCE"){
  if(!["fmcRouteReady","approachCapture"].includes(action.key)||![true,false,null].includes(action.value))throw Error("Unrecognized AFDS evidence");
  s.evidence[action.key]=action.value;
  if(action.key==="fmcRouteReady"&&action.value!==true&&!s.fmcGuidance){
   if(s.modes.lateral==="LNAV")s.modes.lateral=null;
   if(s.modes.vertical==="VNAV")s.modes.vertical=null;
  }
  if(action.key==="approachCapture"&&action.value!==true){
   if(s.pending.approach&&s.nav.loc&&s.nav.gs)
    return rejected(s,"CAPTURED_APP_REQUIRES_APPROVED_EXIT");
   s.pending.approach=false;
  }
  return done();
 }
 if(action.type==="FLIGHT_OBSERVATION"){
  // Qualified simulated FCC/flight-model telemetry; never invent yoke force
  // thresholds, radio-course intercepts, or ALT ACQ distance.
  const f=action.sample;
  if(!f||f.schema!=="B737_AFDS_FLIGHT_OBSERVATION_V1"||
   f.confirmed!==true||f.source!=="SIMULATED_FCC")
   return rejected(s,"QUALIFIED_FLIGHT_SAMPLE_REQUIRED");
  if(s.electrical.mcpPower!==true)return rejected(s,"MCP_BUS_OR_CB_NOT_POWERED");
  for(const k of ["bankDeg","headingDeg","pitchDeg","altitudeFt",
   "radioAltitudeFt","tasKt","iasKt","indicatedAirspeedKt","mach","pressureAltitudeFt","gsBelowDots","verticalSpeedFpm"])
   if(f[k]!==undefined&&f[k]!==null&&!Number.isFinite(f[k]))
    return rejected(s,"INVALID_FLIGHT_SENSOR_"+k);
  if(f.flightElapsedSec!==undefined&&(!Number.isFinite(f.flightElapsedSec)||f.flightElapsedSec<0))
   return rejected(s,'INVALID_FLIGHT_ELAPSED_TIMER');
  for(const k of ['locDeviationDots','gsDeviationDots'])
   if(f[k]!==undefined&&f[k]!==null&&!Number.isFinite(f[k]))
    return rejected(s,'INVALID_NAV_DEVIATION_'+k);
  if(f.navKind!==undefined&&!["NONE","VOR","LOC","ILS"].includes(f.navKind))
   return rejected(s,"INVALID_NAV_SIGNAL_TYPE");
  for(const k of ['secondsSinceLiftoff'])if(f[k]!==undefined&&f[k]!==null&&
   (!Number.isFinite(f[k])||f[k]<0))return rejected(s,'INVALID_FLIGHT_TIMER_'+k);
  const flags=["establishedEnroute","thrustIdleConfirmed","navValid","gearDown","fdVorCaptured","fdLocCaptured",
   "pitchOverrideConfirmed","rollOverrideConfirmed","pitchForceReleased",
   "rollForceReleased","altAcquireConfirmed","altitudeHoldConfirmed",
   "navCaptureConfirmed","gsCaptureConfirmed","dualAutopilot","dualIlsValid","onGround",
   "controlWheelForceApplied","stabTrimAutopilotNormal","apDisengageBarUp","gaSingleChannelTrimReady"];
  if(flags.some(k=>f[k]!==undefined&&typeof f[k]!=="boolean"))
   return rejected(s,"INVALID_FLIGHT_SENSOR_FLAG");
  // An explicit lost/retuned front course invalidates captured navigation.
  // Losing reception cannot cancel a pilot's *armed* selector.
  // Only an actual LOC or G/S capture can be invalidated by signal loss.
  if(f.navValid===false&&!(s.dualApproach.flareEngaged===true&&f.radioAltitudeFt<=50)&&
      (s.nav.loc||s.nav.gs||s.capture.roll==='VOR_LOC'||s.capture.pitch==='G/S')){
   const wasCoupled=s.dualApproach.coupled;
   s.nav={loc:false,gs:false};s.capture.roll=null;
   if(['G/S','FLARE'].includes(s.capture.pitch))s.capture.pitch=null;
   if(s.modes.lateral==='VOR_LOC')s.modes.lateral=null;
   if(s.pending.approach)s.armed.pitch='G/S';
   s.armed.roll=(s.pending.approach||s.selectors.vorLoc)?'VOR/LOC':null;
   s.dualApproach.coupled=false;s.dualApproach.flareArmed=false;
   s.dualApproach.flareEngaged=false;s.dualApproach.retard=false;
   if(wasCoupled){
    s.lastAutopilotDisengagement={reason:'CRITICAL_SENSOR_INPUT_LOST',source:'SIMULATED_FCC'};
    s.modes.autopilot=null;s.dualApproach.second=null;
    s.flightDirectorBarsRetracted=true;
   }
  }
  const previousAlt=s.flight?.pressureAltitudeFt??s.flight?.altitudeFt;
  s.flight={...(s.flight||{}),...f};
  // Independent A/T GA arming and touchdown timeout, including single
  // channel/manual landings (not only a dual FLARE landing).
  if(f.onGround===false){
   s.landing.airborneSeen=true;s.landing.touchdownSec=null;
   if(s.autoThrottleArm&&f.radioAltitudeFt<2000&&f.verticalSpeedFpm<0&&!s.togaActive)s.landing.gaArmed=true;
  }else if(f.onGround===true&&s.landing.airborneSeen&&Number.isFinite(f.flightElapsedSec)){
   if(s.landing.touchdownSec===null)s.landing.touchdownSec=f.flightElapsedSec;
   if(f.flightElapsedSec-s.landing.touchdownSec>=2&&!s.togaActive){
    s.autoThrottleArm=false;s.modes.thrust=null;s.autoThrustByPitch=false;s.landing.gaArmed=false;
   }
  }
  const newAlt=s.flight.pressureAltitudeFt??s.flight.altitudeFt;
  if(Number.isFinite(previousAlt)&&Number.isFinite(newAlt)&&!s.togaActive&&s.modes.vertical!=='VNAV'){
   if(previousAlt<26000&&newAlt>=26000&&s.speedDisplayMode==='IAS')changeSpeedMode(s,'MACH');
   if(previousAlt>=26000&&newAlt<26000&&s.speedDisplayMode==='MACH')changeSpeedMode(s,'IAS');
  }
  if(!s.togaActive&&s.modes.thrust==='THR_HLD'&&f.radioAltitudeFt>=400&&f.secondsSinceLiftoff>=18)s.modes.thrust='ARM';
  if(s.earlyTakeoffThrustInhibit&&Number.isFinite(f.secondsSinceLiftoff)&&f.secondsSinceLiftoff>=150){
   s.earlyTakeoffThrustInhibit=false;
   if(s.autoThrottleArm&&s.modes.vertical==='VS'){s.modes.thrust='SPEED';s.autoThrustByPitch=true;}
  }
  if(s.modes.vertical==='LVL_CHG'&&s.modes.thrust!=='THR_HLD')setLvlChgThrust(s);
  const cmd=/^CMD_[AB]$/.test(s.modes.autopilot||"");
  if(cmd&&(f.dualAutopilot===true||s.dualApproach.coupled)&&s.nav.loc&&s.nav.gs&&
   (f.pitchOverrideConfirmed||f.rollOverrideConfirmed)){
   // FCOM 4.10.16: override after dual-channel LOC + GS capture
   // disengages the A/P, not a CWS axis.
   s.modes.autopilot=null;s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};s.override.pitch=false;s.override.roll=false;
   s.lastAutopilotDisengagement={reason:'DUAL_APP_MANUAL_OVERRIDE',source:'SIMULATED_FCC'};
   s.targets.pitch=null;s.targets.roll=null;return done();
  }
  if(cmd&&s.pending.approach&&s.nav.loc&&s.nav.gs&&
     (f.pitchOverrideConfirmed===true||f.rollOverrideConfirmed===true)){
   // 4.10.16 single-channel CWS override is an approved APP exit.
   s.pending.approach=false;s.selectors.vorLoc=false;s.nav={loc:false,gs:false};
   s.armed={pitch:null,roll:null};s.capture={pitch:null,roll:null};
   s.modes.vertical=null;s.modes.lateral=null;
   s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};
  }
  if(cmd&&f.pitchOverrideConfirmed===true){
   if(!s.override.pitch)s.override.altHold=
    s.modes.vertical==="ALT_HLD"||s.capture.pitch==="ALT_HOLD";
   s.override.pitch=true;s.capture.pitch=null;s.targets.pitch=null;
  }
  if(cmd&&f.rollOverrideConfirmed===true){
   s.override.roll=true;s.capture.roll=null;s.targets.roll=null;
  }
  if(cmd&&f.pitchForceReleased===true&&s.override.pitch&&
   s.override.altHold&&Number.isFinite(f.altitudeFt)&&
   Math.abs(f.altitudeFt-s.values.altitude)>250)
   s.override.altHold=false; // CWS stays latched after release beyond 250 ft.
  if(cmd&&f.pitchForceReleased===true&&s.override.pitch&&
   s.override.altHold&&Number.isFinite(f.altitudeFt)&&
   Math.abs(f.altitudeFt-s.values.altitude)<=250){
   s.override.pitch=false;s.override.altHold=false;
   s.earlyTakeoffThrustInhibit=false;s.capture.pitch="ALT_ACQ";s.altAcquireReferenceFt=s.values.altitude;s.targets.pitch=null;
  }
  if(cmd&&f.altAcquireConfirmed===true&&
   axisControl(s,true).pitch==="CWS"&&!s.nav.gs){
   s.earlyTakeoffThrustInhibit=false;s.capture.pitch="ALT_ACQ";s.altAcquireReferenceFt=s.values.altitude;s.override.pitch=false;
   s.override.altHold=false;s.targets.pitch=null;
  }
  if(cmd&&f.altitudeHoldConfirmed===true&&s.capture.pitch==="ALT_ACQ"){
   s.earlyTakeoffThrustInhibit=false;s.capture.pitch="ALT_HOLD";s.modes.vertical="ALT_HLD";s.altHoldReferenceFt=s.altAcquireReferenceFt??s.values.altitude;s.altAcquireReferenceFt=null;
   s.override.pitch=false;s.targets.pitch=null;s.armed.pitch=null;
   if(s.autoThrottleArm){s.modes.thrust="SPEED";s.autoThrustByPitch=true;}
  }
  const director=s.fd.left||s.fd.right||cmd;
  if(director&&s.armed.roll==="VOR/LOC"&&f.navCaptureConfirmed===true&&
   s.flight.navValid===true&&["VOR","LOC","ILS"].includes(s.flight.navKind)){
   s.capture.roll="VOR_LOC";s.modes.lateral="VOR_LOC";s.armed.roll=null;
   s.override.roll=false;s.targets.roll=null;
   if(["LOC","ILS"].includes(s.flight.navKind))s.nav.loc=true;
  }
  // FCOM 4.20.21 allows 2/5-dot capture from either side; 4.10.16
  // specifies below. The signed valid receiver sample is effectivity-gated
  // when exact airframe configuration is confirmed.
  const gsDelta=Number.isFinite(f.gsDeviationDots)?Math.abs(f.gsDeviationDots):
   Number.isFinite(f.gsBelowDots)?f.gsBelowDots:null;
  if(director&&s.pending.approach&&s.nav.loc&&s.armed.pitch==="G/S"&&
   f.gsCaptureConfirmed===true&&Number.isFinite(gsDelta)&&gsDelta<=.4){
   s.capture.pitch="G/S";s.modes.vertical=null;s.nav.gs=true;
   s.armed.pitch=null;s.override.pitch=false;s.targets.pitch=null;
   if(s.autoThrottleArm){s.modes.thrust="SPEED";s.autoThrustByPitch=true;}
  }
  // FCOM 4.20.21/22: second CMD must be selected above 800 ft RA,
  // then two-channel FLARE can arm after LOC+GS below 1500 ft RA.
  const ra=f.radioAltitudeFt;
  if(cmd&&s.dualApproach.second&&s.nav.loc&&s.nav.gs&&
      f.dualIlsValid===true&&Number.isFinite(ra)&&ra<1500){
   s.dualApproach.coupled=true;s.dualApproach.flareArmed=true;
  }
  // FCOM SHI 4.20.22: when a dual approach reaches about 350 ft RA
  // without FLARE armed, BOTH engaged A/P channels disengage.
  if(s.dualApproach.second&&Number.isFinite(ra)&&ra<=350&&
     s.dualApproach.flareArmed!==true){
   s.lastAutopilotDisengagement={reason:'FLARE_NOT_ARMED_BY_350_RA',source:'SIMULATED_FCC'};
   s.modes.autopilot=null;
   s.dualApproach.second=null;s.dualApproach.coupled=false;
   s.dualApproach.flareEngaged=false;s.dualApproach.retard=false;
  }
  if(s.dualApproach.coupled&&s.dualApproach.flareArmed&&
      Number.isFinite(ra)&&ra<=50&&s.nav.loc&&s.nav.gs){
   s.dualApproach.flareEngaged=true;s.capture.pitch='FLARE';
  }
  if(s.dualApproach.flareEngaged&&Number.isFinite(ra)&&ra<=27&&
      s.autoThrottleArm){
   s.dualApproach.retard=true;s.modes.thrust='RETARD';s.autoThrustByPitch=false;
  }
  if(s.dualApproach.flareEngaged&&f.onGround===true&&
      Number.isFinite(f.flightElapsedSec)){
   if(!Number.isFinite(s.dualApproach.touchdownStartSec))
    s.dualApproach.touchdownStartSec=f.flightElapsedSec;
   if(f.flightElapsedSec-s.dualApproach.touchdownStartSec>=2){
    s.autoThrottleArm=false;s.modes.thrust=null;
   }
  }

  if(axisControl(s,true).roll==="CWS"&&f.rollForceReleased===true&&
   Number.isFinite(f.bankDeg)&&Number.isFinite(f.headingDeg)){
   const inhibited=(Number.isFinite(f.radioAltitudeFt)&&
      f.radioAltitudeFt<1500&&f.gearDown===true)||
     (f.fdVorCaptured===true&&Number.isFinite(f.tasKt)&&f.tasKt<=250)||
     (f.fdLocCaptured===true&&s.pending.approach);
   s.targets.roll=Math.abs(f.bankDeg)<=6&&!inhibited?
    {type:"WINGS_LEVEL_HEADING_HOLD",bankDeg:0,headingDeg:f.headingDeg}:
    {type:"BANK_ATTITUDE_HOLD",bankDeg:f.bankDeg};
  }
  if(axisControl(s,true).pitch==="CWS"&&f.pitchForceReleased===true&&
   Number.isFinite(f.pitchDeg))
   s.targets.pitch={type:"PITCH_ATTITUDE_HOLD",pitchDeg:f.pitchDeg};
  return done();
 }
 if(action.type==="FD"){
  if(!["left","right"].includes(action.side)||typeof action.on!=="boolean")throw Error("Invalid FD position");
  s.fd[action.side]=action.on;if(!action.on)s.togaFdAutoPopUp=false;
  // FCOM 4.10.19: both F/D OFF retract command bars, but an already
  // engaged A/P keeps flying its selected modes. Never clear an active AP.
  if(!s.fd.left&&!s.fd.right&&!s.modes.autopilot)clearGuidance(s);
  if(action.on)s.flightDirectorBarsRetracted=false;
  return done();
 }
 if(action.type==="BANK_ANGLE"){
  // FCOM Ch4, 4.10.15: outer bank angle selector detents 10/15/20/25/30.
  // Mechanical preselection can move with electrical power OFF.
  if(!Number.isInteger(action.value)||![10,15,20,25,30].includes(action.value))
   throw Error("FCOM Chapter 4 bank angle selector detent must be 10/15/20/25/30");
  s.bankAngleLimit=action.value;return done();
 }
 if(action.type==="AT_ARM"){
  if(typeof action.armed!=="boolean")throw Error("Invalid A/T switch");
  if(action.armed&&s.electrical.mcpPower!==true)return rejected(s,'MCP_BUS_OR_CB_NOT_POWERED');
  if(s.autoThrottleArm===action.armed)return done();
  s.autoThrottleArm=action.armed;
  if(!action.armed){s.modes.thrust=null;s.togaAtMode=null;s.autoThrustByPitch=false;s.lvlChgPhase='UNKNOWN';s.lvlChgManualArm=false;s.landing.gaArmed=false;}
  else if(s.togaActive){s.modes.thrust='ARM';s.togaAtMode='ARM';}
  else if(s.earlyTakeoffThrustInhibit)s.modes.thrust='ARM';
  else if(s.nav.gs&&s.dualApproach.retard!==true){s.modes.thrust='SPEED';s.autoThrustByPitch=true;}
  else if(s.modes.vertical==='VNAV'&&s.fmcGuidance?.vertical){s.modes.thrust=s.fmcGuidance.thrust==='FMC SPD'?'FMC_SPD':s.fmcGuidance.thrust;}

  else if(s.capture.pitch==="ALT_ACQ"){s.modes.thrust="SPEED";s.autoThrustByPitch=true;}
  else if(s.modes.vertical==="LVL_CHG")setLvlChgThrust(s);
  else if(autoSpeedPitch(s.modes.vertical)){
   s.modes.thrust="SPEED";s.autoThrustByPitch=true;
  }
  return done();
 }
 if(s.electrical.mcpPower!==true)return rejected(s,"MCP_BUS_OR_CB_NOT_POWERED");
 if(action.type==="SPEED_MODE"){
  if(!["IAS","MACH"].includes(action.mode))throw Error("Unknown IAS/MACH display mode");
  if(speedBlank(s))return rejected(s,'IAS_MACH_DISPLAY_BLANK');
  changeSpeedMode(s,action.mode);return done();
 }
 if(action.type==="VALUE"){
  const id=action.id,v=action.value;
  if(!Rules?.valid||!Rules.valid(id,v))throw Error("MCP value out of FCOM Chapter 4 range or increment");
  if(['speed','machHundredths'].includes(id)&&speedBlank(s))return rejected(s,'IAS_MACH_DISPLAY_BLANK');
  if(id==='verticalSpeed'&&s.armed.pitch==='V/S'){
   selectPitch(s,'VS');s.armed.pitch=null;
  }else if(id==='verticalSpeed'&&s.modes.vertical!=='VS')return rejected(s,'VERTICAL_SPEED_DISPLAY_BLANK');
  const old=s.values[id];s.values[id]=v;
  if(id==='altitude'&&s.modes.vertical==='LVL_CHG'&&s.modes.thrust!=='THR_HLD')setLvlChgThrust(s);
  if(id==="altitude"&&s.capture.pitch==="ALT_ACQ"&&Math.abs(v-(s.altAcquireReferenceFt??old))>100){
   // Any real MCP ALT detent during ALT ACQ cancels capture. Resume V/S
   // at the OBSERVED instantaneous rate, not the pre-capture selected rate.
   // MCP display is quantized to its existing 50-fpm selector increments;
   // the plant retains its continuous present vertical speed.
   s.capture.pitch=null;s.altAcquireReferenceFt=null;s.modes.vertical="VS";s.override.pitch=false;
   s.armed.pitch=null;s.targets.pitch=null;
   if(Number.isFinite(s.flight?.verticalSpeedFpm)){
    const observedVS=Math.max(-5000,Math.min(5000,s.flight.verticalSpeedFpm));
    s.values.verticalSpeed=Rules?.normalize?.('verticalSpeed',observedVS)??
     Math.round(observedVS/100)*100;
   }
  }else if(id==="altitude"&&s.modes.vertical==="ALT_HLD"&&
   Number.isFinite(s.flight?.altitudeFt)&&
   Math.abs(v-s.flight.altitudeFt)>100&&s.capture.pitch!=="ALT_ACQ"){
   // FCOM 4.10.10/11: arming is relative to present aircraft altitude,
   // not the previous MCP selector value. No unverified altitude assumption.
   s.armed.pitch="V/S";
  }else if(id==='altitude'&&atSelectedAltitude(s)&&s.armed.pitch==='V/S')s.armed.pitch=null;
  return done();
 }
 if(action.type!=="BUTTON"||!buttons.includes(action.id))throw Error("Unrecognized MCP mode command");
 const id=action.id;
 // Source of truth for the protected phase: hardware and all API entry points
 // obey exactly the same interlock. An existing channel can always disconnect.
 if(togaProtected(s)&&(
   vertical.includes(id)||id==='APP'||lateral.includes(id)||
   isAp(id)&&id!==s.modes.autopilot&&id!==s.dualApproach.second))
  return rejected(s,isAp(id)?'NEW_AP_ENGAGEMENT_INHIBITED_BELOW_400_RA':
   vertical.includes(id)?'TOGA_PITCH_PROTECTED_BELOW_400_RA':'TOGA_ROLL_PROTECTED_BELOW_400_RA');
 if(s.togaActive&&id==='APP')return rejected(s,'TOGA_APP_INCOMPATIBLE');
 if(id==="APP"){
  // Independent APP/LOC pushbutton intent; capture stays FCC-verified.
  if(s.pending.approach&&s.nav.loc&&s.nav.gs)
   return rejected(s,"CAPTURED_APP_REQUIRES_TOGA_AP_FD_RESET_OR_NAV_RETUNE");
  s.pending.approach=!s.pending.approach;
  if(s.pending.approach){
   s.armed.roll=s.nav.loc?null:"VOR/LOC";
   s.armed.pitch=s.nav.gs?null:"G/S";
  }else{
   s.armed.pitch=null;
   if(s.nav.gs||["G/S","FLARE"].includes(s.capture.pitch)){
    s.nav.gs=false;s.capture.pitch=null;s.modes.vertical=null;
   }
   // Removing APP must not deselect an independently selected VOR/LOC.
   if(s.selectors.vorLoc){
    s.armed.roll=s.nav.loc?null:"VOR/LOC";
   }else{
    s.armed.roll=null;
    if(s.nav.loc||s.capture.roll==="VOR_LOC"){
     s.nav.loc=false;s.capture.roll=null;
     if(s.modes.lateral==="VOR_LOC")s.modes.lateral=null;
    }
   }
   s.dualApproach={second:null,coupled:false,flareArmed:false,
    flareEngaged:false,retard:false,touchdownStartSec:null};
  }
  return done();
 }
 if(id==="LNAV"||id==="VNAV"){
  const g=s.fmcGuidance;
  if(id==='LNAV'&&s.modes.lateral!=='LNAV'&&!(g?g.lateral&&g.lnavEngage:s.evidence.fmcRouteReady===true))return rejected(s,g?'LNAV_CAPTURE_CRITERIA_NOT_MET':'FMC_ROUTE_EVIDENCE_REQUIRED');
  if(id==='VNAV'&&s.modes.vertical!=='VNAV'&&!(g?g.vertical&&g.vnavEngage:s.evidence.fmcRouteReady===true))return rejected(s,g?'VNAV_PROFILE_OR_RA_REQUIRED':'FMC_ROUTE_EVIDENCE_REQUIRED');
 }
 if(id==="VOR_LOC"){
  if(s.pending.approach&&s.nav.loc&&s.nav.gs)
   return rejected(s,"CAPTURED_APP_ROLL_MODE_LOCKED");
  // VOR/LOC lamp is independently selected. Never cancel APP or G/S arm.
  s.selectors.vorLoc=!s.selectors.vorLoc;
  if(s.pending.approach){
   s.armed.roll=s.nav.loc?null:"VOR/LOC";
   return done();
  }
  if(!s.selectors.vorLoc){
   s.armed.roll=null;s.capture.roll=null;s.nav.loc=false;
   if(s.modes.lateral==="VOR_LOC")s.modes.lateral=null;
  }else s.armed.roll=s.nav.loc?null:"VOR/LOC";
  return done();
 }
 if(id.startsWith("CMD_")||id.startsWith("CWS_")){
  if(id===s.dualApproach.second){
   s.dualApproach.second=null;s.dualApproach.coupled=false;s.dualApproach.flareArmed=false;
   s.dualApproach.flareEngaged=false;s.dualApproach.retard=false;s.togaDual=false;return done();
  }
  if(id===s.modes.autopilot){
   s.modes.autopilot=null;s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};s.togaDual=false;
   s.override={pitch:false,roll:false,altHold:false};s.targets={pitch:null,roll:null};
   s.lastAutopilotDisengagement={reason:'ILLUMINATED_AP_ENGAGE_SWITCH',source:'COCKPIT_HARDWARE'};
   if(!s.fd.left&&!s.fd.right)clearGuidance(s);
   return done();
  }
  if(s.togaActive&&(s.togaDual||id.startsWith('CWS_')))return rejected(s,'TOGA_AP_CHANGE_REQUIRES_PITCH_MODE_EXIT');
  // FCOM SHI 4.10.19/4.20.2 permits CMD/CWS with both F/Ds OFF.
  // Neither F/D switch is an autopilot engagement interlock.
  // Engagement depends on control-wheel force, trim cutout and A/P bar.
  // FCOM SHI 4.20.2: known A/P engagement inhibits, never inferred from
  // absent/unverified evidence or from F/D switch state alone.
  if(s.flight?.controlWheelForceApplied===true)
   return rejected(s,"AP_ENGAGEMENT_INHIBITED_WHEEL_FORCE");
  if(s.flight?.stabTrimAutopilotNormal===false)
   return rejected(s,"AP_ENGAGEMENT_INHIBITED_STAB_TRIM_CUTOUT");
  if(s.flight?.apDisengageBarUp===false)
   return rejected(s,"AP_ENGAGEMENT_INHIBITED_DISENGAGE_BAR");
  const selected=s.modes.autopilot;
  if(id.startsWith('CMD_')&&selected?.startsWith('CMD_')&&id!==selected&&s.pending.approach){
   // The 800-ft rule inhibits engaging a NEW second channel, not
   // disconnecting an already-armed second CMD channel after descent.
   if(s.dualApproach.second===id){
    s.dualApproach.second=null;s.dualApproach.coupled=false;
    s.dualApproach.flareArmed=false;s.dualApproach.flareEngaged=false;
    s.dualApproach.retard=false;return done();
   }
   if(!Number.isFinite(s.flight?.radioAltitudeFt)||s.flight.radioAltitudeFt<=800)
    return rejected(s,'DUAL_AP_SELECTION_INHIBITED_BELOW_800_RA');
   if(s.flight?.dualIlsValid!==true)
    return rejected(s,'DUAL_AP_REQUIRES_MATCHING_NAV1_NAV2_ILS');
   s.dualApproach.second=s.dualApproach.second===id?null:id;
   if(!s.dualApproach.second){
    s.dualApproach.coupled=false;s.dualApproach.flareArmed=false;
    s.dualApproach.flareEngaged=false;s.dualApproach.retard=false;
   }
   return done();
  }
  if(s.dualApproach.second===id){
   s.dualApproach.second=null;s.dualApproach.coupled=false;
   s.dualApproach.flareArmed=false;s.dualApproach.flareEngaged=false;
   s.dualApproach.retard=false;return done();
  }
  s.modes.autopilot=selected===id?null:id;
  s.dualApproach={second:null,coupled:false,flareArmed:false,flareEngaged:false,retard:false,touchdownStartSec:null};
  if(selected===id)s.lastAutopilotDisengagement={
   reason:"ILLUMINATED_AP_ENGAGE_SWITCH",source:"COCKPIT_HARDWARE"};
  else s.lastAutopilotDisengagement=null;
  s.override={pitch:false,roll:false,altHold:false};
  s.targets={pitch:null,roll:null};
  if(s.togaActive&&id.startsWith('CMD_')){
   const target=s.togaTargetKt,phase=s.togaPhase,priorThrust=s.modes.thrust;
   exitToga(s);
   if(Number.isFinite(target)){s.speedDisplayMode='IAS';s.values.speed=Rules.normalize('speed',target);s.modes.thrust='SPEED';}
   selectPitch(s,'LVL_CHG');
   if(phase==='TO'&&(!Number.isFinite(s.flight?.secondsSinceLiftoff)||s.flight.secondsSinceLiftoff<150)){
    s.earlyTakeoffThrustInhibit=true;s.modes.thrust=s.autoThrottleArm?(['THR_HLD','N1'].includes(priorThrust)?priorThrust:'ARM'):null;
   }
   if(phase==='GA'||!s.modes.lateral)s.modes.lateral='HDG_SEL';
  }
  return done();
 }
 // TO/GA is permitted with both F/D switches OFF. After 400 ft and
 // verified takeoff mode, MCP N1 may re-engage the armed A/T without
 // falsely requiring the physical flight director selectors ON.
 const togaN1=s.togaActive===true&&id==='N1'&&
  Number.isFinite(s.flight?.radioAltitudeFt)&&s.flight.radioAltitudeFt>=400;
 if(!s.fd.left&&!s.fd.right&&!s.modes.autopilot&&!togaN1&&!thrust.includes(id)&&!s.togaActive)
  return rejected(s,"FLIGHT_DIRECTOR_NOT_SELECTED");
 if(thrust.includes(id)){
  if(!s.autoThrottleArm)return rejected(s,"AUTOTHROTTLE_NOT_ARMED");
  // A/T SPEED is incompatible with LVL CHG's pitch-owned speed
  // hold, and N1 is incompatible with V/S/ALT HOLD A/T speed hold.
  if(s.modes.vertical==='VNAV')return rejected(s,'FMC_OWNS_VNAV_THRUST');
  if(id==="SPEED"&&s.modes.vertical==="LVL_CHG"&&s.capture.pitch!=="ALT_ACQ")
   return rejected(s,"AT_SPEED_INCOMPATIBLE_WITH_LVL_CHG");
  if(id==="N1"&&(autoSpeedPitch(s.modes.vertical)||s.capture.pitch==="ALT_ACQ"||s.nav.gs))
   return rejected(s,"AT_N1_INCOMPATIBLE_WITH_PITCH_SPEED_HOLD");
  if(s.togaActive){
   if(id!=='N1'||s.togaPhase!=='TO'||s.togaAtMode!=='ARM'||!togaN1)
    return rejected(s,'TOGA_THRUST_MODE_PROTECTED');
   s.modes.thrust='N1';return done();
  }
  const was=s.modes.thrust;
  s.modes.thrust=was===id?'ARM':id;
  if(s.modes.vertical==='LVL_CHG'&&id==='N1'){s.lvlChgManualArm=was===id;if(was!==id)s.earlyTakeoffThrustInhibit=false;}
  s.autoThrustByPitch=false;
  return done();
 }
 if(lateral.includes(id)){
  if(s.pending.approach&&s.nav.loc&&s.nav.gs)
   return rejected(s,"CAPTURED_APP_ROLL_MODE_LOCKED");
  // A new lateral selector replaces the former one, without requiring
  // a separate disengage click and without a second active roll lamp.
  s.modes.lateral=s.modes.lateral===id?null:id;
  s.selectors.vorLoc=false;
  s.capture.roll=null;s.override.roll=false;s.targets.roll=null;
  if(!s.pending.approach)s.armed.roll=null;
  if(s.togaActive)s.togaRollDefault=null;
  return done();
 }
 if(vertical.includes(id)){
  // FCOM 4.10.9–11: ALT HOLD, LVL CHG and V/S are inhibited
  // following G/S capture in APP.
  if(s.pending.approach&&s.nav.loc&&s.nav.gs&&vertical.includes(id))
   return rejected(s,"CAPTURED_APP_PITCH_MODE_LOCKED");
  if(s.nav.gs&&["ALT_HLD","LVL_CHG","VS"].includes(id))
   return rejected(s,"PITCH_MODE_INHIBITED_AFTER_GS_CAPTURE");
  if(id==='ALT_HLD'&&s.capture.pitch==='ALT_HOLD'&&s.armed.pitch!=='V/S')return rejected(s,'ALT_HOLD_DESELECTION_INHIBITED');
  if(id!=='ALT_HLD'&&atSelectedAltitude(s))return rejected(s,'ALT_HOLD_AT_SELECTED_ALTITUDE');
  if(s.togaActive){
   const ga=s.togaPhase==='GA',dual=s.togaDual,hadRoll=!!s.modes.lateral,target=s.togaTargetKt,priorThrust=s.modes.thrust;
   if(dual&&s.flight?.gaSingleChannelTrimReady!==true)return rejected(s,'DUAL_GA_SINGLE_CHANNEL_TRIM_NOT_CONFIRMED');
   exitToga(s);
   if(ga&&!hadRoll&&!dual)s.modes.lateral='HDG_SEL';
   if(ga&&!hadRoll&&dual){s.modes.lateral=null;s.override.roll=true;}
   if(id==='LVL_CHG'&&Number.isFinite(target)){s.speedDisplayMode='IAS';s.values.speed=Rules.normalize('speed',target);s.modes.thrust='SPEED';}
   selectPitch(s,id);
   if(!ga&&['LVL_CHG','VS'].includes(id)&&(!Number.isFinite(s.flight?.secondsSinceLiftoff)||s.flight.secondsSinceLiftoff<150)){
    s.earlyTakeoffThrustInhibit=true;s.modes.thrust=s.autoThrottleArm?(['THR_HLD','N1'].includes(priorThrust)?priorThrust:'ARM'):null;
   }
   return done();
  }
  selectPitch(s,id);return done();
 }
 return rejected(s,"NOT_SUPPORTED");
}
// Training-state autopilot axis engagement, sourced from the selected
// pitch/roll CMD modes. FCOM 4.10.18 and 4.20.9–10: the CMD autopilot
// falls back to CWS on either axis when that axis has no selected mode.
// This does not simulate yoke forces, aerodynamic servos or ALT/LOC capture.
function axisControl(s,powered){
 const ap=powered&&typeof s.modes.autopilot==="string"?s.modes.autopilot:"";
 const engaged=/^(?:CMD|CWS)_[AB]$/.test(ap);
 if(!engaged)return {pitch:"OFF",roll:"OFF"};
 if(s.togaActive===true&&!ap.startsWith("CWS_"))return {pitch:"CMD",roll:"CMD"};
 const manual=ap.startsWith("CWS_");
 return {pitch:manual||s.override.pitch||
   (!s.capture.pitch&&s.modes.vertical===null)?"CWS":"CMD",
  roll:manual||s.override.roll||
   (!s.capture.roll&&s.modes.lateral===null)?"CWS":"CMD"};
}
function output(s){
 const powered=s.electrical.mcpPower===true;
 const lampIds=["AT_ARM","VNAV","LNAV","VOR_LOC","N1","SPEED","LVL_CHG","HDG_SEL","APP","ALT_HLD","VS","CMD_A","CWS_A","CMD_B","CWS_B"];
 const lamps=Object.fromEntries(lampIds.map(x=>[x,false]));
 if(powered){
  lamps.AT_ARM=s.autoThrottleArm;
  for(const x of [...lateral,...vertical,...thrust])if(lamps[x]!==undefined)lamps[x]=s.modes[x==="N1"||x==="SPEED"?"thrust":lateral.includes(x)?"lateral":"vertical"]===x;
  for(const x of ["CMD_A","CMD_B","CWS_A","CWS_B"])lamps[x]=s.modes.autopilot===x;
  if(s.dualApproach.second==='CMD_A')lamps.CMD_A=true;
  if(s.dualApproach.second==='CMD_B')lamps.CMD_B=true;
  // APP indication never claims a capture without evidence.
  // FCOM 4.10.16: APP illuminates when armed, not only after capture.
  // Extinguish it after both localizer and glideslope have captured.
  lamps.APP=s.pending.approach&&!(s.nav.loc&&s.nav.gs);
  // FCOM 4.10.14: VOR/LOC pushbutton illuminates while armed,
  // independently of the green VOR/LOC roll capture annunciation.
  // Both explicitly selected buttons can illuminate while armed.
  // Actual LOC and G/S captures still require verified flight evidence.
  lamps.VOR_LOC=s.selectors.vorLoc===true;
  if(s.capture.pitch==='ALT_HOLD'&&s.armed.pitch!=='V/S'&&(s.altHoldReferenceFt??s.values.altitude)===s.values.altitude)lamps.ALT_HLD=false;
  if(s.capture.pitch==='ALT_ACQ')lamps.LVL_CHG=lamps.VS=false;
  if(s.togaActive&&s.togaRollDefault==='HDG_SEL'&&!s.modes.lateral&&!s.capture.roll)lamps.HDG_SEL=true;
 }
 return {schema:"B737_MCP_AFDS_OUTPUT_V1",power:s.electrical.mcpPower,course2Power:s.electrical.course2Power,powerEvidence:s.electrical.feed,
  electricalRevision:s.electrical.rawRevision,feedStatus:{electronic1:s.electrical.electronic1,dc1:s.electrical.dc1,batteryBus:s.electrical.batteryBus},lamps,values:{...s.values},
   speedDisplayMode:s.speedDisplayMode,bankAngleLimit:s.bankAngleLimit,displayBlank:{speed:speedBlank(s),
    verticalSpeed:s.modes.vertical!=="VS"},
   controls:{fd:{...s.fd},atArm:s.autoThrottleArm},
  speedLimit:SpeedLimit?.view(s.speedLimit)??null,
  flightDirectorBarsRetracted:s.flightDirectorBarsRetracted,
  lastAutopilotDisengagement:s.lastAutopilotDisengagement?{...s.lastAutopilotDisengagement}:null,
  lastFmcModeDisengagement:s.lastFmcModeDisengagement?clone(s.lastFmcModeDisengagement):null,
  modes:{...s.modes},fmcGuidance:s.fmcGuidance?{...s.fmcGuidance}:null,togaActive:s.togaActive===true,togaPhase:s.togaPhase,togaAtMode:s.togaAtMode,togaTargetKt:s.togaTargetKt,togaSingleEngine:s.togaSingleEngine===true,togaDual:s.togaDual,togaFdAutoPopUp:s.togaFdAutoPopUp,togaRollDefault:s.togaRollDefault,landing:{...s.landing},earlyTakeoffThrustInhibit:s.earlyTakeoffThrustInhibit,dualApproach:{...s.dualApproach},lvlChgPhase:s.lvlChgPhase,axisControl:axisControl(s,powered),
  armed:{...s.armed},capture:{...s.capture},altAcquireReferenceFt:s.altAcquireReferenceFt,altHoldReferenceFt:s.altHoldReferenceFt,nav:{...s.nav},
  flight:s.flight?{...s.flight}:null,
  axisDemand:{pitch:s.targets.pitch,roll:s.targets.roll},
  pending:{...s.pending},selectors:{...s.selectors},rejection:s.lastRejection,
  limitations:["TRAINING_ONLY_NO_FLIGHT_DYNAMICS","MCP_ELEX1_28VDC_AND_COURSE2_BAT_BUS_MRG_TRAINING_MAPPING_NOT_EPFSI_WDM_VERIFIED","NO_AUTOLAND_SERVO_DYNAMICS","AUTO_IAS_MACH_CROSSOVER_AT_FL260_REQUIRES_VALID_FLIGHT_ALTITUDE"]};
}
return Object.freeze({STATES,MODE_OWNERS,autoSpeedPitch,axisControl,initialState,globalPowerPossible,transition,output});
});

