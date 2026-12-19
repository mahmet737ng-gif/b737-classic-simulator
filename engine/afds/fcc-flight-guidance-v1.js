/* B737 Classic unified FCC flight guidance for instructor Flight Scenario.
 * FCOM Ch 4.20.4-10 mode selection and FD visibility; commands are a training
 * surrogate, NOT an aircraft-performance law or qualified LRU output.
 * Navigational capture requires a verified active NAV/FMC source: no fiction.
 */
(function(root,factory){'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737FccFlightGuidanceV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const VERSION='B737_FCC_SCENARIO_GUIDANCE_0002';
 const Laws=(typeof globalThis==='object'?globalThis.B737FlightControlLawsV1:null)||
  (typeof module==='object'&&typeof require==='function'?
   require('../flight/flight-control-laws-v1.js'):null);
 const AltCapture=(typeof globalThis==='object'?globalThis.B737AltitudeCaptureTrainingV1:null)||
  (typeof module==='object'&&typeof require==='function'?
   require('../flight/altitude-capture-training-v1.js'):null);
 const Speed=globalThis.B737McpFCOMCh4NumericV1||(typeof module==='object'&&typeof require==='function'?require('./mcp-fcom-ch4-numeric-v1.js'):null);
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const norm=x=>((x%360)+360)%360;
 const delta=(from,to)=>((to-from+540)%360)-180;
 const valid=x=>typeof x==='number'&&Number.isFinite(x);
 function createState(){return {schema:VERSION,engagementKey:'',
  altitudeHoldFt:null,cwsHeadingDeg:null,cwsAltitudeFt:null,
  altitudeCapture:false,altitudeHeld:false,selectedAltitudeFt:null,
  captureInhibitUntilSec:0,navCapture:false,reason:'NOT_ACTIVE'};}
 function evaluate(prior,mcp,flight,nav=null){
  if(prior?.schema!==VERSION)throw TypeError('FCC_STATE');
  const out={state:{...prior},actions:[],pitchCommandDeg:null,rollCommandDeg:null,
   pitchValid:false,rollValid:false,fd:{captain:false,firstOfficer:false},
   fdAxes:{captain:{pitch:false,roll:false},firstOfficer:{pitch:false,roll:false}},
   reasons:[],status:'INACTIVE',altAcquireConfirmed:false,altitudeHoldConfirmed:false};
  if(flight?.schema!=='B737_FLIGHT_SCENARIO_STATE_V1'||mcp?.power!==true)
   return {...out,status:'NO_ACTIVE_POWERED_FLIGHT_SOURCE'};
  const m=mcp.modes||{},a=mcp.axisControl||{},v={...(mcp.values||{})};
  // ALT ACQ uses its latched acquisition target until the MCP core
  // authorizes a >100 ft cancellation. A single detent must not silently
  // redirect the plant and invalidate the still-annunciated capture.
  if(mcp.capture?.pitch==='ALT_ACQ'&&valid(mcp.altAcquireReferenceFt))v.altitude=mcp.altAcquireReferenceFt;
  const active=/^(?:CMD|CWS)_[AB]$/.test(m.autopilot||'');
  const cmd=active&&(m.autopilot.startsWith('CMD_'));
  const pAxis=active?a.pitch:null,rAxis=active?a.roll:null;
  const altitudeChanged=valid(prior.selectedAltitudeFt)&&valid(v.altitude)&&
   prior.selectedAltitudeFt!==v.altitude;
  out.state.selectedAltitudeFt=valid(v.altitude)?v.altitude:null;
  if(altitudeChanged){
   out.state.altitudeCapture=false;out.state.altitudeHeld=false;
   out.state.captureInhibitUntilSec=(valid(flight.elapsedSec)?flight.elapsedSec:0)+1.5;
  }
  const key=[m.autopilot,m.vertical,m.lateral,mcp.capture?.pitch,
   mcp.capture?.roll,pAxis,rAxis].join('|');
  if(prior.engagementKey!==key){
   out.state.engagementKey=key;
   if(prior.engagementKey.split('|')[1]!==m.vertical||!active){
    out.state.altitudeHoldFt=null;out.state.altitudeCapture=false;out.state.altitudeHeld=false;
   }
   if(prior.engagementKey.split('|')[5]!==pAxis)out.state.cwsAltitudeFt=null;
   if(prior.engagementKey.split('|')[6]!==rAxis)out.state.cwsHeadingDeg=null;
  }
  const fdCommand=fn=>fn===true&&mcp.flightDirectorBarsRetracted!==true;
  const bankLimit=[10,15,20,25,30].includes(mcp.bankAngleLimit)?mcp.bankAngleLimit:20;
  const direction=m.lateral;
  const lnavBank=25,independentBank=15;
  const speedForPitch=valid(flight.tasKt)?flight.tasKt:flight.iasKt;
  const pitchForVs=vs=>Laws?.pitchForVs(vs,speedForPitch)??clamp(
   2+Math.atan2(vs*.3048/60,Math.max(speedForPitch*.514444,35))*180/Math.PI,-10,15);
  const bankForHeading=(trueTarget,limit=bankLimit)=>Laws?.bankForHeading(flight.trueHeadingDeg,trueTarget,limit)??
   clamp(delta(flight.trueHeadingDeg,trueTarget)*.65,-limit,limit);
  const altitudeVs=alt=>Laws?.altitudeVs(flight.altitudeFt,alt)??
   clamp((alt-flight.altitudeFt)*2,-2500,2500);
  function acquireAltitude(selected,{predictive=false}={}){
   if(!valid(selected))return false;
   const plan=flight.altitudeCapture;
   const samePlan=plan?.targetAltitudeFt===selected;
   // A predicted deadline is not a capture confirmation if real modeled
   // V/S was saturated by available energy.
   const settled=samePlan&&plan.phase==='HELD'&&(!predictive||
    Math.abs(flight.altitudeFt-selected)<=.5&&Math.abs(flight.vsFpm)<=5);
   const alreadyAcquiring=!altitudeChanged&&(predictive?
    samePlan&&plan.predictive===true&&(plan.phase==='ACQUIRE'||settled):
    (mcp.capture?.pitch==='ALT_ACQ'||out.state.altitudeCapture)&&(!plan||samePlan));
   const opportunity=AltCapture?.opportunity({
    altitudeFt:flight.altitudeFt,targetAltitudeFt:selected,vsFpm:flight.vsFpm,predictive,
    elapsedSec:flight.elapsedSec,
    inhibitUntilSec:out.state.captureInhibitUntilSec});
   if(!alreadyAcquiring&&opportunity?.acquire!==true)return false;
   out.state.altitudeCapture=true;out.pitchValid=true;
   // Boeing Classic FCOM 4.20.5: VNAV acquires altitude without ALT ACQ
   // annunciation. Keep the same plant/FD profile but don't switch MCP mode.
   if(!predictive)out.altAcquireConfirmed=true;
   if(settled){
    out.state.altitudeHeld=true;
    if(!predictive)out.altitudeHoldConfirmed=true;
    out.actions.push({type:'ALTITUDE',value:selected});
    out.pitchCommandDeg=pitchForVs(0);
   }else{
    out.actions.push({type:'ALT_ACQ',value:selected,...(predictive?{predictive:true}:{})});
    out.pitchCommandDeg=pitchForVs(samePlan?plan.vsFpm:flight.vsFpm);
   }
   return true;
  }
  // APP/VOR-LOC capture is a separate validated FCC state. Without
  // capture, heading/LNAV continue to command the existing lateral mode.
  // These are explicitly training response gains, not Boeing servo gains.
  // CWS axes retain the attitude/heading at hand-off. No fabricated manual
  // yoke force: only an existing MCP CWS state can enable this hold.
  if(rAxis==='CWS'){
   if(!valid(out.state.cwsHeadingDeg))out.state.cwsHeadingDeg=flight.trueHeadingDeg;
   out.actions.push({type:'HEADING',value:norm(out.state.cwsHeadingDeg)});
   out.actions.push({type:'BANK_LIMIT',value:30});
   out.rollCommandDeg=0;out.rollValid=true;
  }else if(direction==='HDG_SEL'&&valid(v.heading)){
   // MCP selector and EHSI bug are MAGNETIC. The flight plant uses TRUE
   // heading. Only a valid observed/WMM2025 variation may bridge them.
   if(valid(nav?.magneticVariationDeg)){
    const targetTrue=norm(v.heading+nav.magneticVariationDeg);
    out.actions.push({type:'HEADING',value:targetTrue});
    out.actions.push({type:'BANK_LIMIT',value:bankLimit});
    out.rollCommandDeg=bankForHeading(targetTrue);
    out.rollValid=true;
   }else out.reasons.push('HDG_SEL_MAGNETIC_VARIATION_UNAVAILABLE');
  }else if(direction==='LNAV'){
   // Only a positively verified centerline correction may survive a false
   // initial capture flag. All other explicit capture losses stay rejected.
   if(nav?.fmcTrackValid===true&&valid(nav.trackDeg)&&(nav.lnavEngage!==false||nav.lnavRecenterVerified===true)){
    const heading=valid(nav.steeringHeadingDeg)?nav.steeringHeadingDeg:nav.trackDeg;
    const cap=nav.hold?.active===true&&valid(nav.hold.maxBankDeg)?Math.max(10,Math.min(lnavBank,nav.hold.maxBankDeg)):lnavBank;
    out.actions.push({type:'HEADING',value:norm(heading),lateralAuthority:'FMC_LNAV'});
    out.actions.push({type:'BANK_LIMIT',value:cap});
    out.rollCommandDeg=Laws?.bankForLnav(flight,heading,cap)??bankForHeading(heading,cap);
    out.rollValid=true;
   }else out.reasons.push('LNAV_ACTIVE_LEG_TRACK_NOT_VERIFIED');
  }else if(direction==='VOR_LOC'||mcp.capture?.roll==='VOR_LOC'){
   if(nav?.courseTrackValid===true&&valid(nav.courseDeg)){
    out.actions.push({type:'HEADING',value:norm(nav.courseDeg)});
    out.actions.push({type:'BANK_LIMIT',value:bankLimit});
    out.rollCommandDeg=bankForHeading(nav.courseDeg);
    out.rollValid=true;
   }else out.reasons.push('VOR_LOC_CAPTURE_SOURCE_UNVERIFIED');
  }else if(active)out.reasons.push('ROLL_MODE_CWS_OR_NO_COMMAND');
  const pitchMode=m.vertical;
  if(pAxis==='CWS'){
   if(!valid(out.state.cwsAltitudeFt))out.state.cwsAltitudeFt=flight.altitudeFt;
   out.actions.push({type:'ALTITUDE',value:out.state.cwsAltitudeFt});
   out.pitchCommandDeg=pitchForVs(altitudeVs(out.state.cwsAltitudeFt));out.pitchValid=true;
  }else if(mcp.capture?.pitch==='FLARE'&&nav?.glideValid===true){
   // TRAINING-ONLY sink-rate scheduling; Boeing FCOM does not publish
   // touchdown servo gains. Retains realistic descent to runway after 50 RA.
   const flareVs=clamp(-420+Math.max(0,50-(flight.radioAltitudeFt||0))*3,-420,-250);
   out.actions.push({type:'VS',value:flareVs});
   out.pitchCommandDeg=pitchForVs(flareVs);
   out.pitchValid=true;
  }else if(mcp.capture?.pitch==='G/S'&&nav?.glideValid===true){
   out.actions.push({type:'VS',value:nav.gsVsFpm});
   out.pitchCommandDeg=pitchForVs(nav.gsVsFpm);
   out.pitchValid=true;
  }else if(pitchMode==='ALT_HLD'||mcp.capture?.pitch==='ALT_HOLD'){
   if(!valid(out.state.altitudeHoldFt))
    out.state.altitudeHoldFt=valid(mcp.altHoldReferenceFt)?mcp.altHoldReferenceFt:mcp.capture?.pitch==='ALT_HOLD'&&valid(v.altitude)?
     v.altitude:flight.altitudeFt;
   out.actions.push({type:'ALTITUDE',value:out.state.altitudeHoldFt});
   out.pitchCommandDeg=pitchForVs(altitudeVs(out.state.altitudeHoldFt));
   out.pitchValid=true;
  }else if(pitchMode==='VS'){
   if(valid(v.verticalSpeed)){
    if(!acquireAltitude(v.altitude)){
     const targetVS=clamp(v.verticalSpeed,-5000,5000);
     out.actions.push({type:'VS',value:targetVS,verticalAuthority:'MCP_VS'});
     out.pitchCommandDeg=pitchForVs(targetVS);
     out.pitchValid=true;
    }
   }
  }else if(pitchMode==='LVL_CHG'){
   const requested=Speed?.targetIas(mcp,flight);
   const target=valid(mcp.speedLimit?.effectiveCommandKt)&&Math.abs(mcp.speedLimit.selectedCasKt-requested)<1?mcp.speedLimit.effectiveCommandKt:requested;
   if(valid(target)&&valid(v.altitude)&&valid(flight.iasKt)&&valid(flight.altitudeFt)){
    const direction=Math.sign(v.altitude-flight.altitudeFt);
    const p=flight.propulsion;
    const velocity=Math.max((flight.tasKt??flight.iasKt)*.514444,35);
    // Excess power at current thrust and drag sets the equilibrium V/S for
    // constant speed. Speed error and acceleration adjust pitch around it.
    // Gains/fallback are training-only, not published Boeing FCC gains.
    const available=valid(p?.thrustN)&&valid(p?.dragN)&&valid(p?.massKg)&&p.massKg>0?
     (p.thrustN-p.dragN)*velocity/(p.massKg*9.80665)*60/.3048:
     direction*(Math.abs(flight.vsFpm||0)>300?Math.abs(flight.vsFpm):1500);
    const error=flight.iasKt-target;
    const accel=valid(p?.accelerationKtSec)?clamp(p.accelerationKtSec,-6,5):0;
    const correction=error*90+accel*80;
    const raw=available+correction;
    const rate=direction>0?clamp(raw,0,5000):direction<0?clamp(raw,-5000,0):0;
    out.actions.push({type:'SPEED',value:clamp(target,0,450)});
    if(!acquireAltitude(v.altitude)){
     out.actions.push({type:'VS',value:rate,verticalAuthority:'MCP_LVL_CHG_SPEED'});
     out.pitchCommandDeg=pitchForVs(rate);
    }
    out.pitchValid=true;
   }else out.reasons.push('LVL_CHG_VALID_IAS_MACH_AND_ALTITUDE_REQUIRED');
  }else if(pitchMode==='VNAV'){
   if(nav?.fmcVerticalValid===true&&nav.vnavEngage!==false&&valid(nav.vsFpm)&&valid(nav.targetKt)){
    if(valid(nav.targetKt))out.actions.push({type:'SPEED',value:nav.targetKt});
    const now=flight.altitudeFt,selected=v.altitude,exactTarget=nav.vertical?.captureAltitudeFt;
    const authoritative=valid(now)&&valid(selected)&&valid(exactTarget)&&
     (exactTarget===selected||exactTarget<selected&&now<=selected);
    if(!(authoritative&&acquireAltitude(exactTarget,{predictive:true}))){
     const rate=authoritative?
      (Math.sign(exactTarget-now)===Math.sign(nav.vsFpm)?nav.vsFpm:0):
      valid(now)&&valid(selected)?nav.vsFpm>0?Math.min(nav.vsFpm,Math.max(0,(selected-now)*2)):nav.vsFpm<0?Math.max(nav.vsFpm,Math.min(0,(selected-now)*2)):0:0;
     const target=valid(nav.targetAltitudeFt)&&valid(now)&&valid(selected)?nav.targetAltitudeFt>now?Math.max(now,Math.min(selected,nav.targetAltitudeFt)):Math.min(now,Math.max(selected,nav.targetAltitudeFt)):null;
     if(!authoritative&&valid(target)&&Math.abs(target-now)<=80)out.actions.push({type:'ALTITUDE',value:target});
     else out.actions.push({type:'VS',value:clamp(rate,-5000,5000),
      ...(nav.vnavMode==='VNAV SPD'&&nav.vertical?.phase==='CLIMB'?{verticalAuthority:'FMC_VNAV_CLIMB_SPEED'}:nav.vnavMode==='VNAV SPD'&&nav.vertical?.phase==='DESCENT'?{verticalAuthority:'FMC_VNAV_DESCENT_SPEED'}:{})});
     out.pitchCommandDeg=pitchForVs(clamp(rate,-5000,5000));
     out.pitchValid=true;
    }
   }else out.reasons.push('VNAV_FMC_VERTICAL_PROFILE_UNVERIFIED');
  }else if(mcp.capture?.pitch==='ALT_ACQ'&&valid(v.altitude)){
   acquireAltitude(v.altitude);
  }else if(active)out.reasons.push('PITCH_MODE_CWS_OR_NO_COMMAND');
  if(nav?.togaActive===true&&mcp.togaActive!==false){
   // During a dual A/P GA, capture is conditional on the same trim readiness
   // used by the MCP interlock. Never command ALT ACQ while pitch is locked.
   const gaAcquiring=cmd&&mcp.togaPhase==='GA'&&flight.radioAltitudeFt>=400&&
    (!mcp.togaDual||mcp.flight?.gaSingleChannelTrimReady===true)&&acquireAltitude(v.altitude);
   if(gaAcquiring){
    out.actions=out.actions.filter(a=>['HEADING','BANK_LIMIT','ALT_ACQ','ALTITUDE'].includes(a.type));
   }else{
   // Go-around pitch remains commanded while a separately selected roll
   // mode can replace track-hold above 400ft per FCOM 4.20.24-26.
   const rollSelected=!!m.lateral;
   out.pitchValid=true;
   out.pitchCommandDeg=nav.togaPitchDeg??15;
   if(!rollSelected){
    out.rollValid=true;
    out.rollCommandDeg=Number.isFinite(nav.togaTrackDeg)?
     bankForHeading(nav.togaTrackDeg,independentBank):0;
    out.actions.push({type:'BANK_LIMIT',value:independentBank});
   }
   if(active){
    out.actions=out.actions.filter(a=>!['VS','ALTITUDE','ALT_ACQ','PITCH'].includes(a.type)&&
     (rollSelected||a.type!=='HEADING'));
    // Engaged CMD uses the same 13/15-degree GA pitch commanded by F/D.
    out.actions.push({type:'PITCH',value:clamp(nav.togaPitchDeg??15,-10,15)});
    if(!rollSelected&&Number.isFinite(nav.togaTrackDeg))
     out.actions.push({type:'HEADING',value:norm(nav.togaTrackDeg)});
   }
   }
  }
  // Independent axes: an active pitch mode never authorizes a roll cue,
  // and a blank lateral mode never suppresses an otherwise valid pitch cue.
  // CWS removes only its overridden axis; approach flare retracts both.
  const flareRetract=mcp.nav?.loc===true&&mcp.nav?.gs===true&&
   valid(flight.radioAltitudeFt)&&flight.radioAltitudeFt<=50;
  const pitchBar=out.pitchValid&&pAxis!=='CWS'&&!flareRetract;
  const rollBar=out.rollValid&&rAxis!=='CWS'&&!flareRetract;
  for(const [side,selector] of [['captain','left'],['firstOfficer','right']]){
   // Unified training contract: an engaged CMD A/P supplies the active
   // director-axis cues even if the corresponding physical F/D selector
   // was OFF at engagement. Without CMD, physical F/D still owns visibility.
   // Retract/flare overrides both. Do not synthesize the blank opposite axis.
   const selected=fdCommand(mcp.controls?.fd?.[selector]);
   const trainingCmd=cmd&&mcp.flightDirectorBarsRetracted!==true;
   // FCOM 4.20.7/26: pressing TO/GA in flight may automatically bring
   // both flight director bars into view even if physical F/D switches are OFF.
   const permitted=selected||trainingCmd||
    (nav?.togaActive===true&&nav?.togaFdAutoPopUp===true&&
     mcp.flightDirectorBarsRetracted!==true);
   out.fdAxes[side]={pitch:permitted&&pitchBar,roll:permitted&&rollBar};
   out.fd[side]=out.fdAxes[side].pitch||out.fdAxes[side].roll;
  }
  // With no engaged autopilot, the F/D may still display command guidance,
  // but it does not automatically move the airplane.
  out.actions=active?out.actions:[];
  if(!active){out.altAcquireConfirmed=false;out.altitudeHoldConfirmed=false;}
  out.status=active?'COUPLED_'+(cmd?'CMD':'CWS'):'FD_ONLY_NOT_AUTOPILOT';
  out.state.reason=out.reasons.join(',')||out.status;
  return out;
 }
 return Object.freeze({VERSION,createState,evaluate});
});


