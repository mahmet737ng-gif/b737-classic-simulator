/* TCAS-independent Unified TO/GA integration.
 * Source: Sepehran 737CL FCOM Ch 4 §§4.20.14–16,4.20.24–27.
 * All commands pass the SINGLE ISN-18 engine controller and AFDS FMA owner.
 * The reduced GA thrust fraction is a TRAINING proxy, not AFM N1 data.
 */
(function(win){'use strict';
 const T=win.B737ClassicTogaCH4V1;
 const Servo=()=>win.B737AutothrottleSpeedServoV1;
 if(!T){win.console?.warn('TOGA CH4 core unavailable');return;}
 const doc=win.document;
 let state=T.initial(),lastMs=0,lastFlightElapsed=null,lastFma='',lastThrust='',lastStatus='',errors=[];
 let thrustFeedback='NOT_REQUESTED';
 const getFlight=()=>win.B737UnifiedFlightScenarioV1;
 const mcp=()=>win.B737McpAFDSBridgeV1?.getOutput?.();
 const owner=()=>win.B737ISNCockpitV1;
 const engineRunning=(n)=>owner()?.getStartState?.()?.phase?.['engine'+n]==='RUNNING';
 const active=()=>['TO','GA'].includes(state.phase);
 const scenario=()=>getFlight()?.getState?.()??null;
 function context(light=false){
  const f=scenario(),m=mcp(),c=m?.controls||{},engines=light?null:owner()?.getPropulsionSnapshot?.()?.engines;
  return {groundReady:['GROUND_READY','TAKEOFF_ROLL'].includes(f?.phase),
   airborne:f?.airborne===true,
   // This Unified trainer explicitly requests V2+15. Pure Chapter 4 core
   // retains the FCOM V2+20 default for reference/profile tests.
   takeoffSpeedIncrementKt:15,
   vsFpm:f?.vsFpm,pitchDeg:f?.pitchDeg,
   // Owner's existing flap maneuvering targets, TRAINING values, not an AFM table.
   maneuverSpeedKt:({0:220,1:195,2:185,5:175,10:170,15:165,25:155,30:145,40:135})[f?.flapLever],
   massKg:f?.massKg,flapActualDeg:f?.flapActual,
   availableN1Percent:f?.propulsion?.n1Equivalent??null,
   sinceLiftoffSec:state.liftoffSec===null?0:
    Math.max(0,state.elapsedSec-state.liftoffSec),
   radioAltitudeFt:f?.radioAltitudeFt,iasKt:f?.iasKt,groundTrackDeg:f?.trueTrackDeg??f?.trueHeadingDeg,
   fdLeft:c.fd?.left===true,fdRight:c.fd?.right===true,
   allowFdAutoEngage:f?.airborne===true&&Number.isFinite(f?.radioAltitudeFt)&&f.radioAltitudeFt<2000,
   atArmed:c.atArm===true,
   apChannels:m?.dualApproach?.coupled===true?2:/^(?:CMD|CWS)_[AB]$/.test(m?.modes?.autopilot||'')?1:0,
   autopilotEngaged:/^(?:CMD|CWS)_[AB]$/.test(m?.modes?.autopilot||''),
   engine1Running:light?undefined:engineRunning(1),engine2Running:light?undefined:engineRunning(2),
   // Presence of both engines running is checked independently from pump/fuel faults.
   selectedSpeedKt:m?.values?.speed??f?.iasKt,
   v2Kt:win.B737UnifiedTakeoffDataV1?.get?.()?.v2Kt??null,
   flareArmed:m?.dualApproach?.flareArmed===true,touchedDown:f?.phase==='LANDING_ROLL',
   isTakeoffMode:state.phase==='TO',
   // FCOM 4.20.14-15 FSI/FST option: takeoff roll FMA HDG SEL, unlike
   // other variants with a BLANK lateral TO/GA mode. EP-FSI uses FSI.
   takeoffRollHdGSel:win.B737AircraftProfileStore?.get?.()?.aircraftModel==='737-300',
   // No digitized AFM N1 target exists. The reduced-GA-achieved gate is
   // explicitly a training approximation based on the observed same-ECU
   // throttle and N1; never an actual aircraft's reduced GA criterion.
   reducedGaN1Reached:engines&&['engine1','engine2'].some(id=>
    engines[id]?.running&&Number.isFinite(engines[id]?.n1Percent)&&
    Number.isFinite(engines[id]?.throttle)&&
    (engines[id].throttle>=.82||f?.vsFpm>=1000&&f?.vsFpm<=2000)&&engines[id].n1Percent>=80)
  };
 }
 function banner(message,error=false){
  const el=doc.getElementById('flightScenarioStatus');
  if(el){el.textContent=message;el.dataset.error=String(error);}
 }
 function publishFma(){
  if(!active())return;
  const status={phase:state.phase,atMode:state.atMode,targetSpeedKt:state.targetSpeedKt};
  const sig=JSON.stringify(status);
  if(lastStatus!==sig){
   lastStatus=sig;win.B737McpAFDSBridgeV1?.updateTogaStatus?.(status);
  }
  const m=mcp();
  if(m?.power!==true)return;
  const fm=T.fma(state);
  if(state.phase==='GA'&&m?.modes?.lateral==='HDG_SEL')fm.roll='HDG SEL';
  else if(state.phase==='GA'&&m?.modes?.lateral==='LNAV')fm.roll='LNAV';
  else if(state.phase==='GA'&&m?.capture?.roll==='VOR_LOC')fm.roll='VOR/LOC';
  const fingerprint=JSON.stringify([fm,m.power,m.controls?.fd,state.fdAutoPopUp]);
  if(lastFma===fingerprint)return;
  lastFma=fingerprint;
  for(const seat of ['CAPT','FO']){
   win.dispatchEvent(new CustomEvent('b737:fma-fcc-observation',{detail:{
    schema:'B737_FMA_FCC_OBSERVATION_V1',confirmed:true,seat,
    source:'SIMULATED_FCC',evidence:{togaModeConfirmed:true},
    fields:{at:{active:fm.at},pitch:{active:fm.pitch},
     roll:{active:fm.roll},
     afds:{active:fm.afds==='CMD'||state.phase==='GA'||state.fdAutoPopUp===true||
      m.controls?.fd?.[seat==='CAPT'?'left':'right']===true?
      fm.afds:''}}
   }}));
  }
 }
 function thrust(){
  const fm=T.fma(state);
  if(!['TAKEOFF_LIMIT','CLIMB_LIMIT','GA_REDUCED','GA_FULL'].includes(fm.thrust))return;
  const m=mcp();
  if(!m?.togaActive||m.controls?.atArm!==true||m.power!==true||
    m.modes?.thrust!==(state.phase==='TO'?'N1':'GA')||getFlight()?.getDiagnostics?.()?.paused===true)return;
  if(win.B737UnifiedAutothrottleV1?.getDiagnostics?.()?.manualOverride===true)return;
  const servo=Servo();if(!servo)return;
  const phase=fm.thrust==='CLIMB_LIMIT'?'CLB':state.phase==='TO'?'TO':'GA';
  const engines=owner()?.getPropulsionSnapshot?.()?.engines;
  const finger=state.phase+':'+state.presses+':'+state.throttleFraction+':'+state.n1SelectedAfterArm;
  // Closed-loop N1 tracking continues until mode changes; never latch a stale command.
  const result=[];let attempts=0,reason='NO_RUNNING_ENGINE';
  for(const n of [1,2]){
   if(!engineRunning(n))continue;
   attempts++;
   try{
    const id='engine'+n,e=engines?.[id];
    const limit=servo.resolveN1Limit(win,phase,id);
    // Reduced GA starts from a training lever target; once a positive climb
    // is established, regulate towards 1500 fpm below full N1.
    const vs=scenario()?.vsFpm;
    const demand=fm.thrust==='GA_REDUCED'?
     Math.min(servo.throttleForN1(limit.pct),Number.isFinite(vs)&&vs>500&&Number.isFinite(e?.throttle)?
      Math.max(.25,Math.min(1,e.throttle+Math.max(-.025,Math.min(.025,(1500-vs)*.000025)))):.86):
     servo.n1Feedback(e,limit.pct,.15);
    if(demand===null){reason='N1_FEEDBACK_UNAVAILABLE';continue;}
    const r=owner()?.togaThrottleCommand?.({engine:id,
     value:demand,controller:'B737_TOGA_CH4_TRAINING',
     phase:state.phase});
    if(r?.accepted){
     result.push(n);
     doc.dispatchEvent(new CustomEvent('b737:throttle-state',{detail:{
      engine:n,percent:demand*100,source:'CH4_TOGA',visualOnly:true}}));
    }else reason=r?.reason||'THROTTLE_OWNER_NOT_READY';
   }catch(e){reason=String(e?.message||e);}
  }
  if(attempts>0&&result.length===attempts){
   lastThrust=finger;thrustFeedback='APPLIED_TO_'+result.join('_');
  }else{
   // A partial acceptance must not latch the whole TO/GA thrust command.
   // Retry against the SAME ECU until the running-engine set accepts it,
   // but never override THR HLD once that FCOM mode has been entered.
   thrustFeedback='NOT_APPLIED_'+reason;
   if(errors.at(-1)!==thrustFeedback)errors.push(thrustFeedback);
   if(errors.length>24)errors.shift();
  }
 }
 function press(source='INSTRUCTOR'){
  const flight=getFlight(),f=flight?.getState?.();
  if(!flight?.getDiagnostics?.()?.active||flight?.getDiagnostics?.()?.paused===true||!f){
   banner('TO/GA BLOCKED · LOAD AN ACTIVE FLIGHT SCENARIO',true);return state;
  }
  if(mcp()?.power!==true){banner('TO/GA BLOCKED · MCP NOT POWERED',true);return state;}
  const c=context(),was=state.phase;
  // Check the current engine snapshot on the SECOND GA push: do not block
  // forever merely because no periodic full-ECU poll ran in between.
  const before=state.phase==='GA'?T.advance(state,c,0):state;
  const next=T.press(before,c);
  if(next===state||next.reason===state.reason&&next.phase===state.phase){
   banner('TO/GA BLOCKED · '+next.reason,true);return state;
  }
  state=next;
  if((state.phase==='GA'&&was!=='GA')||(state.phase==='TO'&&was==='OFF')){
   const acknowledged=win.B737McpAFDSBridgeV1?.beginToga?.(next.afdsMode==='CMD',next.singleEngine===true,next.phase);
   if(acknowledged?.togaActive!==true||acknowledged.togaPhase!==next.phase){state=T.initial();banner('TO/GA BLOCKED · MCP DID NOT ACKNOWLEDGE',true);return state;}
  }
  if(state.phase==='OFF'){banner('TO/GA BLOCKED · '+state.reason,true);return state;}
  if((was==='OFF'||was==='TO')&&state.phase==='TO'&&f.phase==='GROUND_READY'){
   // FD TO/GA may engage with unavailable A/T, but a training takeoff ROLL
   // cannot accelerate under imaginary thrust while both engines are OFF.
   if(c.atArmed===true&&(c.engine1Running===true||c.engine2Running===true)){
    try{flight.command({type:'TAKEOFF_ROLL'});}catch(e){
     releaseToga();banner('TO/GA BLOCKED · '+String(e.message||e),true);return state;
    }
   }else banner('TO/GA FD MODE · A/T ARMED AND RUNNING ENGINE REQUIRED FOR POWERED GROUND ROLL',true);
  }
  if(state.apDisengage===true){
   win.B737McpAFDSBridgeV1?.disconnectConfirmed?.({
    reason:'TOGA_BELOW_2000_RA',confirmed:true,source:'SIMULATED_FCC'
   });
  }
  publishFma();thrust();
  banner('TO/GA '+state.phase+' · '+state.reason+' · FMA '+state.atMode+
    ' / '+state.pitchMode+' / '+(state.rollMode||'BLANK')+' / '+state.afdsMode);
  win.dispatchEvent(new CustomEvent('b737:toga-mode',{detail:{...state,source}}));
  return state;
 }
 function tick(){
  const flight=getFlight(),current=flight?.getState?.();
  if(active()&&current&&flight?.getDiagnostics?.()?.active===true){
   if(mcp()?.togaActive!==true||mcp()?.power!==true){releaseToga();return;}
   if(flight?.getDiagnostics?.()?.paused===true){lastMs=performance.now();return;}
   const ms=performance.now(),dt=Number.isFinite(current.elapsedSec)&&Number.isFinite(lastFlightElapsed)?
    Math.min(10,Math.max(0,current.elapsedSec-lastFlightElapsed)):lastMs?Math.min(.35,Math.max(0,(ms-lastMs)/1000)):0;
   lastFlightElapsed=current.elapsedSec;
   const next=T.advance(state,context(true),dt);
   state=next;publishFma();thrust();
   lastMs=ms;
  }else lastMs=performance.now();
 }
 win.addEventListener('b737:toga-request',e=>press(e.detail?.source||'THRUST_LEVER'));
 // Engine indication emits an existing throttled shared-ECU packet; adapt the
 // 2-engine GA to a single-engine target using Chapter 4 F/D speed rules.
 win.addEventListener('b737:engine-indications-live-v2',()=>{
  if(!active())return;
  const next=T.advance(state,context(),0);
  if(next.singleEngine!==state.singleEngine||next.targetSpeedKt!==state.targetSpeedKt){
   if(next.singleEngine!==state.singleEngine)
    win.B737McpAFDSBridgeV1?.updateTogaEngine?.(next.singleEngine===true);
   state=next;lastFma='';publishFma();
   win.dispatchEvent(new CustomEvent('b737:toga-mode',{detail:{...state,source:'ENGINE_FEEDBACK'}}));
  }
 });
 function releaseToga(){
  if(state.phase==='OFF')return;
  state=T.initial();lastFlightElapsed=null;lastFma='';lastThrust='';lastStatus='';thrustFeedback='NOT_REQUESTED';
  win.B737McpAFDSBridgeV1?.releaseToga?.();
  win.dispatchEvent(new CustomEvent('b737:toga-mode',{detail:{...state,source:'FCC_RELEASE'}}));
  win.dispatchEvent(new CustomEvent('b737:fma-fcc-clear'));
 }
 win.addEventListener('b737:flight-scenario-stopped',releaseToga);
 win.addEventListener('b737:flight-scenario-loaded',releaseToga);
 // Above 400ft RA selecting another pitch mode terminates TO/GA. Below
 // 400ft only turning BOTH FD OFF may terminate the protected phase.
 win.addEventListener('b737:mcp-button-request',e=>{
  const id=e.detail?.id;
  if(state.phase==='TO'&&id==='N1'&&
     (scenario()?.radioAltitudeFt??0)>=400&&mcp()?.modes?.thrust==='N1'){
   const next=T.selectN1(state,context());
   if(next.n1SelectedAfterArm===true){
    state=next;lastFma='';publishFma();thrust();
    win.dispatchEvent(new CustomEvent('b737:toga-mode',{detail:{...state,source:'MCP_N1'}}));
   }else banner('N1 NOT SELECTED · '+next.reason,true);
   return;
  }
  if(!active()||(scenario()?.radioAltitudeFt??0)<400)return;
  if(/^CMD_[AB]$/.test(id)&&mcp()?.modes?.autopilot===id){
   releaseToga();return;
  }
  if(['VNAV','LVL_CHG','ALT_HLD','VS'].includes(id)&&mcp()?.modes?.vertical===id)releaseToga();
 });
 win.addEventListener('b737:mcp-hardware-change',e=>{
  if(!active())return;
  if(!['FD_LEFT','FD_RIGHT'].includes(e.detail?.id))return;
  const controls=mcp()?.controls?.fd;
  if(controls?.left===false&&controls?.right===false&&!mcp()?.modes?.autopilot)releaseToga();
 });
 const api=Object.freeze({getState:()=>({...state}),press,tickForTest:tick,
  getDiagnostics:()=>({version:T.VERSION,errors:errors.slice(-12),
   thrustFeedback,lastAcceptedCommand:lastThrust||null})});
 win.B737UnifiedTOGACh4V1=api;
 if(typeof win.setInterval==='function')win.setInterval(tick,150);
})(window);
