(async()=>{
;
/* ./lvlchg-thrust-servo-ch4-v1.js?v=LVLCHG-THRUST-CH4-0002 */
try{
/* FCOM SHI 4.10.8-9 — read-only compatibility display.
 * The Unified Autothrottle controller exclusively owns N1 and RETARD.
 * The former second 300ms engine controller is deliberately removed.
 */
(function(win){'use strict';
 const VERSION='LVLCHG-THRUST-CH4-0002';
 let last={mode:null,reason:'NOT_ACTIVE',commands:[]};
 function tick(){
  const m=win.B737McpAFDSBridgeV1?.getOutput?.();
  const guidance=win.B737UnifiedAutothrottleV1?.getState?.();
  const mode=m?.modes?.thrust;
  if(m?.power!==true||m.controls?.atArm!==true||m.togaActive||m.modes?.vertical!=='LVL_CHG')
   last={mode:null,reason:'INACTIVE',commands:[]};
  else if(mode==='ARM')last={mode,reason:'ARM · IDLE / THROTTLE SERVO RELEASED',commands:[]};
  else if(['N1','RETARD'].includes(mode))last={mode,reason:guidance?.reason||'WAIT FOR UNIFIED A/T',
   commands:Array.isArray(guidance?.commands)?guidance.commands.map(x=>({...x})):[]};
  else last={mode,reason:guidance?.reason||'INACTIVE',commands:[]};
  const node=win.document.getElementById('flightLvlChgThrust');
  if(node)node.textContent='LVL CHG A/T · '+last.reason;
 }
 function mount(){
  const d=win.document.getElementById('flightScenarioDialog');
  if(!d||win.document.getElementById('flightLvlChgThrust'))return;
  const p=win.document.createElement('p');p.id='flightLvlChgThrust';
  p.className='flight-sub';p.setAttribute('role','status');
  p.textContent='LVL CHG A/T · INACTIVE';
  const after=win.document.getElementById('flightAtPanel')||win.document.getElementById('flightFccPanel');
  if(after)after.after(p);else d.appendChild(p);
 }
 win.document.addEventListener('DOMContentLoaded',mount,{once:true});
 win.addEventListener('b737:cockpit-mounted',mount);
 win.addEventListener('b737:autothrottle-speed-state',tick);
 win.addEventListener('b737:mcp-afds-state',tick);
 if(win.document.readyState!=='loading')mount();
 win.B737LevelChangeThrustCh4V1=Object.freeze({
  version:VERSION,tickForTest:tick,getState:()=>JSON.parse(JSON.stringify(last))
 });
})(window);

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ../../engine/instruments/flight-display-motion-v1.js?v=FLIGHT-DISPLAY-MOTION-0001 */
try{
/* Source-preserving visual interpolation for Unified photo gauges and EFIS.
 * Never changes avionics bus, flight physics, FCC modes, or failure flags.
 * One sampled state and one coalesced animation clock for all consumers.
 */
(function(root,factory){'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737FlightDisplayMotionV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const VERSION='B737_FLIGHT_DISPLAY_MOTION_0001';
 const finite=n=>typeof n==='number'&&Number.isFinite(n);
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const settings=Object.freeze({
  iasKt:{tau:.18,rate:18},altitudeFt:{tau:.16,rate:200},
  vsFpm:{tau:.20,rate:650},pitchDeg:{tau:.11,rate:3.4},
  bankDeg:{tau:.11,rate:6},radioAltitudeFt:{tau:.17,rate:200},
  trueHeadingDeg:{tau:.13,rate:13},gsKt:{tau:.18,rate:18}
 });
 function stepValue(current,target,dt,{tau=.16,rate=200}={}){
  if(!finite(target))return current;
  if(!finite(current)||dt>1)return target;
  if(!finite(dt)||dt<=0)return current;
  const diff=target-current,change=diff*(-Math.expm1(-dt/tau));
  return current+clamp(change,-rate*dt,rate*dt);
 }
 function wrap360(a){return ((a%360)+360)%360;}
 function stepFrame(prev,raw,dt){
  if(!raw||raw.schema!=='B737_FLIGHT_SCENARIO_STATE_V1')return null;
  if(!prev||prev.icao!==raw.icao||raw.elapsedSec+1e-6<(prev.elapsedSec??0)||
     dt>1||raw.revision<prev.revision)
   return {...raw,presentationSource:VERSION};
  const next={...raw,presentationSource:VERSION};
  for(const [field,config]of Object.entries(settings)){
   if(!finite(raw[field]))continue;
   if(field==='trueHeadingDeg'){
    const previous=prev[field],delta=((raw[field]-previous+540)%360)-180;
    next[field]=wrap360(stepValue(0,delta,dt,config)+previous);
   }else next[field]=stepValue(prev[field],raw[field],dt,config);
  }
  return next;
 }
 return Object.freeze({VERSION,settings,stepValue,stepFrame});
});

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ./flight-display-motion-unified-v1.js?v=FLIGHT-DISPLAY-MOTION-0002-PAUSE-HIDDEN */
try{
/* Unified instructor display smoothing: 30 fps while scenario is active.
 * Only presentation; actual flight, MCP, FCOM, sensors and faults retain authority.
 */
(function(win){
 'use strict';
 const Model=win.B737FlightDisplayMotionV1,VERSION='UNIFIED_FLIGHT_DISPLAY_MOTION_0001';
 if(!Model){win.console?.error('Missing flight presentation model');return;}
 let frame=null,active=false,lastTime=null,lastPaint=0,scheduled=false,paints=0;
 function readRaw(){
  const owner=win.B737UnifiedFlightScenarioV1;
  if(owner?.getDiagnostics?.()?.active!==true)return null;
  const sample=owner.getState?.();
  return sample?.schema==='B737_FLIGHT_SCENARIO_STATE_V1'?sample:null;
 }
 function reset(){
  frame=null;active=false;lastTime=null;lastPaint=0;
 }
 function tick(now){
  scheduled=false;
  const raw=readRaw();
  if(!raw){reset();return;}
  if(win.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.paused===true){
   // A paused reload must publish its initial frame immediately, not the old scenario.
   if(!frame){frame=Model.stepFrame(null,raw,0);active=true;paints++;
    win.dispatchEvent(new CustomEvent('b737:flight-presentation-frame',{detail:{schema:'B737_FLIGHT_PRESENTATION_FRAME_V1',source:VERSION,originalRevision:raw.revision,frame}}));}
   lastTime=null;
   return; // pause needs no continuous RAF/repainting
  }
  const dt=lastTime===null?0:Math.min(1.5,Math.max(0,(now-lastTime)/1000));
  lastTime=now;active=true;
  frame=Model.stepFrame(frame,raw,dt);
  if(now-lastPaint>=1000/(win.document?.hidden?8:30)){
   lastPaint=now;paints++;
   win.dispatchEvent(new CustomEvent('b737:flight-presentation-frame',{
    detail:{schema:'B737_FLIGHT_PRESENTATION_FRAME_V1',source:VERSION,
     originalRevision:raw.revision,frame}}));
  }
  schedule();
 }
 function schedule(){
  if(scheduled)return;
  scheduled=true;win.requestAnimationFrame(tick);
 }
 win.addEventListener('b737:flight-scenario-state',()=>schedule());
 win.addEventListener('b737:flight-scenario-stopped',reset);
 win.addEventListener('b737:flight-scenario-loaded',()=>{reset();schedule();});
 if(readRaw())schedule();
 win.B737UnifiedFlightDisplayMotionV1=Object.freeze({
  VERSION,getState:()=>({active,frame,paints}),
  sample:()=>frame,start:schedule,stop:reset,
  stepForTest:(raw,dt)=>{
   frame=Model.stepFrame(frame,raw,dt);active=!!frame;return frame;
  }});
})(window);

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ../../engine/afds/autothrottle-speed-servo-v1.js?v=AT-SPEED-0001&amp;afds=CH4-UNIFIED-20261216 */
try{
/* B737 Classic A/T SPEED servo — training-only deterministic controller.
 * MCP remains sole owner of A/T ARM, speed window and thrust mode.
 * ISN-18 remains sole engine N1/N2/EGT/fuel dynamics owner.
 * Values/rates are illustrative, NOT certified CFM56-3B-1 or AFM schedules.
 */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737AutothrottleSpeedServoV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const VERSION='B737_AT_SPEED_SERVO_0001';
 const Speed=globalThis.B737McpFCOMCh4NumericV1||(typeof module==='object'&&typeof require==='function'?require('./mcp-fcom-ch4-numeric-v1.js'):null);
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const finite=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
 const ENGINES=['engine1','engine2'];
 const IDLE_N1=32,FULL_N1=97;
 function holdN1(iasKt,vsFpm=0){
  if(!finite(iasKt,0,450)||!finite(vsFpm,-6000,6000))throw RangeError('INVALID_FLIGHT_VECTOR');
  // Consistent with the surrogate speed plant, NOT a CFM56 chart.
  return clamp(42+.105*iasKt+.0002*iasKt*iasKt+3*vsFpm/1000,IDLE_N1,92);
 }
 function throttleForN1(n1){
  return Math.pow(clamp((n1-IDLE_N1)/(FULL_N1-IDLE_N1),0,1),1/1.12);
 }
 function resolveN1Limit(root,phase,engine){
  const n=engine==='engine2'?2:1;
  const packet=root.B737PerformanceEngineV07?.coupledLimits?.(phase);
  const rec=root.B737ManualN1LiveV1?.getState?.()?.[n];
  if(packet?.valid===true&&finite(packet.atLimitPct,32,120))
   return {pct:packet.atLimitPct,source:'PERFORMANCE'};
  if(rec?.automaticSource==='FMC'&&finite(rec.automaticPct,32,120))
   return {pct:rec.automaticPct,source:'FMC'};
  // No chart for this profile: explicitly marked training estimate, never
  // a manual N1 reference (pulling that knob must NOT change A/T).
  const fallback=phase==='TO'||phase==='GA'?97:92;
  return {pct:fallback,source:'TRAINING_ESTIMATE'};
 }
 function n1Feedback(engine,limit,dt=.2){
  if(!finite(engine?.n1Percent,0,120)||!finite(engine?.throttle,0,1)||!finite(limit,32,120))return null;
  const err=limit-engine.n1Percent;
  return clamp(engine.throttle+clamp(err*.025*dt,-.22*dt,.22*dt),0,1);
 }
 function initial(){
  return {schema:VERSION,active:false,reason:'NOT_ACTIVE',integral:0,throttle:0,
   targetKt:null,iasKt:null,errorKt:null,demandN1:null,energyDemandVsFpm:null,engineCount:0,revision:0};
 }
 function step(previous,input){
  if(previous?.schema!==VERSION)throw TypeError('INVALID_SERVO_STATE');
  const dt=input?.dtSec;
  if(!finite(dt,0,1))throw RangeError('INVALID_DT');
  const m=input.mcp||{},flight=input.flight||{},engines=input.engines||{};
  const out={...previous,revision:previous.revision+1,active:false,reason:'NOT_ACTIVE',
   targetKt:null,iasKt:null,errorKt:null,demandN1:null,energyDemandVsFpm:null,engineCount:0,commands:[]};
  const deactivated=(reason)=>{out.reason=reason;out.integral=0;return out;};
  if(m.power!==true)return deactivated('MCP_NOT_POWERED');
  if(m.controls?.atArm!==true)return deactivated('AT_NOT_ARMED');
  const fmc=m.modes?.thrust==='FMC_SPD'&&m.modes?.vertical==='VNAV'&&m.fmcGuidance?.vertical===true;
  if(m.togaActive||m.earlyTakeoffThrustInhibit||(m.modes?.vertical==='LVL_CHG'&&m.capture?.pitch!=='ALT_ACQ')||(m.modes?.thrust!=='SPEED'&&!fmc))return deactivated('AT_SPEED_NOT_ENGAGED');
  const requested=fmc?m.fmcGuidance.targetKt:Speed?.targetIas(m,flight);
  const target=Number.isFinite(m.speedLimit?.effectiveCommandKt)&&Math.abs(m.speedLimit.selectedCasKt-requested)<1?m.speedLimit.effectiveCommandKt:requested;
  if(!finite(target,80,450))return deactivated('IAS_MACH_TARGET_UNAVAILABLE');
  if(flight.airborne===false)return deactivated('ON_GROUND_SPEED_SERVO_INHIBITED');
  if(input.inhibited===true)return deactivated('MANUAL_OVERRIDE');
  if(input.paused===true)return deactivated('SCENARIO_PAUSED');
  if(!finite(flight.iasKt,0,450)||!finite(flight.vsFpm??0,-6000,6000))
   return deactivated('MEASURED_AIRSPEED_UNAVAILABLE');
  const running=ENGINES.filter(id=>engines[id]?.running===true&&
   finite(engines[id]?.n1Percent,0,120)&&finite(engines[id]?.throttle,0,1));
  out.targetKt=target;out.iasKt=flight.iasKt;out.errorKt=out.targetKt-out.iasKt;
  out.engineCount=running.length;
  if(!running.length)return deactivated('NO_RUNNING_ENGINES');
  const fresh=previous.active===true&&previous.engineCount===running.length;
  let integral=fresh?previous.integral:0;
  const kp=.75,ki=.006;
  // V/S owns pitch, A/T SPEED owns thrust. Anticipate the selected rate
   // when CMD pitch is actually coupled; waiting for measured V/S can
   // deadlock the plant at level-flight thrust before the climb begins.
   // ALT ACQ, CWS, TO/GA and F/D-only operation keep measured-rate feedforward.
   const selectedVS=m.modes?.vertical==='VS'&&/^CMD_[AB]$/.test(m.modes?.autopilot||'')&&
    m.axisControl?.pitch==='CMD'&&!m.capture?.pitch&&
    (flight.verticalAuthority==='MCP_VS'||flight.target?.verticalAuthority==='MCP_VS')&&
    finite(m.values?.verticalSpeed,-5000,5000);
   const energyDemandVs=selectedVS?m.values.verticalSpeed:(flight.vsFpm??0);
   out.energyDemandVsFpm=energyDemandVs;
   let feedforward=holdN1(out.iasKt,energyDemandVs);
  // Invert the live training energy model, not the obsolete speed polynomial.
  const plant=flight.propulsion;
  if(plant?.calibrated===false&&finite(plant.dragN,0,1e7)&&finite(plant.thrustN,1,1e7)&&
     finite(plant.massKg,30000,75000)){
   const n1=running.map(id=>engines[id].n1Percent);
   const normalized=n1.reduce((sum,n)=>sum+Math.pow(clamp((n-22)/78,0,1),1.25),0);
   const velocity=Math.max((flight.tasKt??flight.iasKt)*.514444,35);
   const required=Math.max(0,plant.dragN+plant.massKg*9.80665*energyDemandVs*.3048/60/velocity);
   if(normalized>.01)feedforward=clamp(22+78*Math.pow(required/(plant.thrustN/normalized*running.length),.8),IDLE_N1,92);
  }
  // Anti-windup: integrate only where the N1 range permits correction,
  // or when the error would move the demand back into the permitted range.
  const limit=finite(input.n1LimitPct,IDLE_N1,120)?input.n1LimitPct:92;
  const unsaturated=feedforward+kp*out.errorKt+ki*integral;
  const wouldWindup=unsaturated>limit&&out.errorKt>0||unsaturated<IDLE_N1&&out.errorKt<0;
  if(!wouldWindup)integral=clamp(integral+dt*out.errorKt,-300,300);
  const n1=clamp(feedforward+kp*out.errorKt+ki*integral,IDLE_N1,limit);
  const required=throttleForN1(n1);
  const measured=running.reduce((sum,id)=>sum+engines[id].throttle,0)/running.length;
  const baseline=fresh?previous.throttle:measured;
  // Training motorized-thrust-lever rate limit; engine N1 then follows
  // the independent ISN-18 response dynamics.
  const command=Math.min(throttleForN1(limit),clamp(required,baseline-.22*dt,baseline+.22*dt));
  out.active=true;out.reason=running.length<2?'AT_SPEED_SINGLE_ENGINE_TRAINING':'AT_SPEED_ACTIVE';
  out.integral=integral;out.throttle=clamp(command,0,1);out.demandN1=n1;
  out.commands=running.map(engine=>({engine,throttle:out.throttle}));
  return out;
 }
 return Object.freeze({VERSION,initial,step,holdN1,throttleForN1,resolveN1Limit,n1Feedback});
});


}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ./autothrottle-unified-v1.js?v=FLT-UI-SLIM-0001&amp;afds=CH4-UNIFIED-20261216 */
try{
/* Unified A/T SPEED -> shared ISN-18 ENG 1+2 -> flight speed feedback v1.
 * The MCP mode core is authoritative. Never energize a stopped engine or
 * manufacture indications. Instructor RUNNING preset requires explicit click.
 */
(function(win){
 'use strict';
 const Servo=win.B737AutothrottleSpeedServoV1,VERSION='UNIFIED_AT_ENGINE_BRIDGE_0001';
 if(!Servo){win.console?.error('A/T servo dependency missing');return;}
 const doc=win.document,by=id=>doc.getElementById(id);
 let state=Servo.initial(),last=0,manualOverride=false,overrideUntil=0,errors=[],lastCommands={};
 const clone=x=>JSON.parse(JSON.stringify(x));
 function activeMode(m){
  return m?.power===true&&m.controls?.atArm===true&&!m.togaActive&&!m.earlyTakeoffThrustInhibit&&(m.modes?.vertical!=='LVL_CHG'||m.capture?.pitch==='ALT_ACQ')&&(m.modes?.thrust==='SPEED'||m.modes?.thrust==='FMC_SPD'&&m.fmcGuidance?.vertical===true);
 }
 function getSources(){
  const mcp=win.B737McpAFDSBridgeV1?.getOutput?.()||null;
  const scenario=win.B737UnifiedFlightScenarioV1;
  const status=scenario?.getDiagnostics?.();
  const flight=status?.active===true?scenario.getState?.():null;
  const owner=win.B737ISNCockpitV1;
  // Keep idle-window overhead negligible: ISN ECU snapshots contain large
  // diagnostics trees and are only required when A/T can run or panel is open.
  const needEngines=activeMode(mcp)||mcp?.power===true&&mcp.controls?.atArm===true&&!mcp.togaActive&&['N1','RETARD'].includes(mcp.modes?.thrust);
  const propulsion=needEngines?owner?.getPropulsionSnapshot?.():null;
  const chain=needEngines&&!propulsion?owner?.getStartState?.():null;
  const ecu=needEngines&&!propulsion?owner?.getECUState?.():null;
  const engines={};
  for(const n of [1,2]){
   const id='engine'+n;
   engines[id]=propulsion?.engines?.[id]?
    {...propulsion.engines[id]}:
    {running:chain?.phase?.[id]==='RUNNING',
     n1Percent:ecu?.engines?.[id]?.n1Percent??null,
     throttle:chain?.runningEnvelope?.throttle?.[id]??null};
  }
  // When the Scenario Lab is not running, accept only a VALID ADC source.
  // The external producer remains responsible for moving IAS in that case.
  const network=win.B737UnifiedAvionicsNetworkV1;
  const adc=!flight&&activeMode(mcp)?network?.getSignal?.('airdata.adc1'):null;
  const airGround=!flight&&activeMode(mcp)?network?.getSignal?.('aircraft.airground'):null;
  const ias=Number.isFinite(flight?.iasKt)?flight.iasKt:
   adc?.quality==='VALID'?(adc.value?.iasKt??adc.value?.casKt):null;
  const airborne=flight?flight.airborne:
   airGround?.quality==='VALID'&&airGround.value?.onGround===true?false:null;
  return {mcp,flight:{iasKt:ias,vsFpm:flight?.vsFpm??0,airborne,pressureAltitudeFt:flight?.altitudeFt??adc?.value?.pressureAltitudeFt,
    tasKt:flight?.tasKt,propulsion:flight?.propulsion,verticalAuthority:flight?.target?.verticalAuthority},
   engines,scenarioActive:status?.active===true,paused:status?.paused===true,
   ecu,owner};
 }
 function notify(){
  win.dispatchEvent(new CustomEvent('b737:autothrottle-speed-state',{detail:clone(state)}));
 }
 // N1 and RETARD share the same engine owner but never the speed servo.
 function levelChange(src,dt){
  const m=src.mcp,phase=m?.modes?.thrust==='RETARD'?'DESCENT':'CLIMB';
  if(m?.power!==true||m.controls?.atArm!==true||m.togaActive||m.earlyTakeoffThrustInhibit||m.dualApproach?.retard||
    !['N1','RETARD'].includes(m.modes?.thrust)||src.paused||manualOverride)return;
  if(phase==='DESCENT'&&m.modes?.vertical!=='LVL_CHG'&&m.modes?.vertical!=='VNAV')return;
  const commands=[];
  for(const [engine,e] of Object.entries(src.engines)){
   if(!e.running)continue;
   const limit=Servo.resolveN1Limit(win,'CLB',engine);
   const value=phase==='DESCENT'?0:Servo.n1Feedback(e,limit.pct,dt);
   if(value===null)continue;
   const result=src.owner?.levelChangeThrottleCommand?.({engine,value,phase,controller:'B737_LVLCHG_CH4_TRAINING'});
   if(result?.accepted){
    commands.push({engine,throttle:value,limitPct:phase==='CLIMB'?limit.pct:null,limitSource:limit.source});
    doc.dispatchEvent(new CustomEvent('b737:throttle-state',{detail:{engine:Number(engine.at(-1)),percent:value*100,source:'A/T '+(phase==='CLIMB'?'N1':'RETARD'),visualOnly:true}}));
   }
  }
  state={...state,active:commands.length>0,reason:'AT_'+phase,commands};
 }
 function tick(){
  const now=performance.now();
  const dt=last?Math.min(.5,Math.max(0,(now-last)/1000)):.2;
  last=now;
  const src=getSources();
  if(now>=overrideUntil)manualOverride=false;
  if(!activeMode(src.mcp)||manualOverride||src.paused)lastCommands={};
  try{
   const limits=Object.keys(src.engines).filter(id=>src.engines[id].running).map(id=>Servo.resolveN1Limit(win,'CLB',id).pct);
   state=Servo.step(state,{dtSec:dt,mcp:src.mcp,flight:src.flight,
    engines:src.engines,paused:src.paused,inhibited:manualOverride,
    n1LimitPct:limits.length?Math.min(...limits):undefined});
   if(state.active){
    if(typeof src.owner?.autoThrottleCommand!=='function'){
     state={...state,active:false,reason:'ISN18_THROTTLE_INTERFACE_MISSING',commands:[]};
    }else for(const command of state.commands){
     if(Math.abs(command.throttle-(lastCommands[command.engine]??-1))<.008&&Math.abs(command.throttle-(src.engines[command.engine]?.throttle??-1))<.008)continue;
     const result=src.owner.autoThrottleCommand({
      engine:command.engine,value:command.throttle,controller:Servo.VERSION});
     if(result?.accepted!==true){
      state={...state,active:false,reason:result?.reason||'ENGINE_THROTTLE_REJECTED',commands:[]};
      break;
     }
     lastCommands[command.engine]=command.throttle;
     const number=command.engine==='engine1'?1:2;
     // This is a photo sprite only. The real ECU has already accepted the
     // continuous throttle; visually it is quantized to five photo stages.
     doc.dispatchEvent(new CustomEvent('b737:throttle-state',{detail:{
      engine:number,percent:command.throttle*100,source:'A/T SPEED',visualOnly:true}}));
    }
   }else levelChange(src,dt);
  }catch(error){
   const message=String(error?.message||error);
   if(errors.at(-1)!==message){errors.push(message);if(errors.length>12)errors.shift();}
   state={...state,active:false,reason:'A/T_COMMAND_ERROR: '+message,commands:[]};
  }
  notify();
 }
 function manualIntervention(event){
  const d=event?.detail;
  if(![1,2].includes(d?.engine)&&!['engine1','engine2'].includes(d?.engine))return;
  if(!Number.isFinite(d.percent)&&!Number.isFinite(d.throttle))return;
  if(win.B737McpAFDSBridgeV1?.getOutput?.()?.controls?.atArm===true){manualOverride=true;overrideUntil=performance.now()+800;}
 }
 doc.addEventListener('b737:throttle-position',manualIntervention);
 win.addEventListener('b737:manual-engine-throttle',manualIntervention);
 const publicApi=Object.freeze({
  getState:()=>clone(state),getDiagnostics:()=>({version:VERSION,manualOverride,errors:[...errors]}),
  tickForTest:tick,resetManualOverride:()=>{manualOverride=false;overrideUntil=0;lastCommands={};},
  version:VERSION
 });
 win.B737UnifiedAutothrottleV1=publicApi;
 function boot(){
  win.setInterval(tick,200);
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot,{once:true});
 else boot();
})(window);


}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ../../engine/instruments/flight-dynamics-gauge-model-v1.js?v=FLIGHT-GAUGE-0001 */
try{
/* Unified B737 Classic flight-to-gauge source mapping, instructor scenario only.
 * Stateless, testable; not a replacement for air data, baro compensation or
 * certified instrument calibration. Dial geometry based on existing photo
 * needle reference: upper pointer 0 deg, IVSI 0 FPM at 9 o'clock (-90deg).
 */
(function(root,factory){'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737FlightDynamicsGaugesV1=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const VERSION='FLIGHT_DYNAMICS_GAUGES_0001';
 const VSI_TICKS=Object.freeze([[0,0],[500,25],[1000,42],[2000,58],[4000,75],[6000,90]]);
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const finite=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
 function altimeterAngle(ft){
  if(!finite(ft,-2000,65000))throw RangeError('ALTIMETER_ALTITUDE');
  // Hundred-foot needle, one clockwise revolution per 1000 ft.
  return ((ft%1000)+1000)%1000*360/1000;
 }
 function interpolate(x,points){
  const v=clamp(x,points[0][0],points.at(-1)[0]);
  for(let i=1;i<points.length;i++)if(v<=points[i][0]){
   const a=points[i-1],b=points[i];return a[1]+(v-a[0])/(b[0]-a[0])*(b[1]-a[1]);
  }
  return points.at(-1)[1];
 }
 function ivsiAngle(fpm){
  if(!finite(fpm,-10000,10000))throw RangeError('IVSI_FPM');
  return -90+Math.sign(fpm)*interpolate(Math.abs(fpm),VSI_TICKS);
 }
 function sample(frame){
  if(!frame||frame.schema!=='B737_FLIGHT_SCENARIO_STATE_V1'||
   !finite(frame.altitudeFt,-2000,65000)||!finite(frame.iasKt,0,450)||
   !finite(frame.vsFpm,-10000,10000))throw TypeError('INVALID_FLIGHT_INSTRUMENT_SOURCE');
  const altitudeFt=frame.altitudeFt,iasKt=frame.iasKt,vsFpm=frame.vsFpm;
  return Object.freeze({schema:VERSION,source:'UNIFIED_FLIGHT_SCENARIO',
   quality:'TRAINING_SIMULATED',revision:frame.revision,
   altitudeFt,standbyAltitudeFt:altitudeFt,indicatedSpeedKt:iasKt,verticalSpeedFpm:vsFpm,
   altimeterNeedleDeg:altimeterAngle(altitudeFt),standbyNeedleDeg:altimeterAngle(altitudeFt),
   ivsiNeedleDeg:ivsiAngle(vsFpm),
   airspeedPointerKt:clamp(iasKt,60,400),airspeedBelowScale:iasKt<60,
   note:'SIM MSL WITH STANDARD BARO ASSUMPTION; PHOTO NEEDLES UNCALIBRATED'});
 }
 return Object.freeze({VERSION,altimeterAngle,ivsiAngle,sample,VSI_TICKS});
});

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ./flight-instrument-dynamics-v1.js?v=FLT-UI-SLIM-0001 */
try{
/* Unified flight dynamics -> CAPT/FO analog primary flight instruments.
 * Drives existing physical needle APIs (no competing SVG layer or pixel drift).
 * Standby barometric model is independent source, with diagnostic readout until
 * its center-panel mechanical needle registration is photographically verified.
 * Scenario feed is explicitly TRAINING, never an operational sensor.
 */
(function(win){
 'use strict';
 const Model=win.B737FlightDynamicsGaugesV1;
 if(!Model){win.console?.error('Flight dynamics gauge mapping dependency absent');return;}
 const doc=win.document,VERSION='UNIFIED_FLIGHT_GAUGE_BRIDGE_0001';
 const by=id=>doc.getElementById(id);
 let last=null,active=false,previous=null,latest=null,queued=false,paints=0,error=null;
 let accumulatedAltitudeAngle=null;
 const stations=['captain','firstOfficer'];
 const clone=x=>x===null?null:JSON.parse(JSON.stringify(x));
 const validApi=()=>typeof win.B737UnifiedFlightNeedles?.setAngle==='function'&&
  typeof win.B737UnifiedAirspeedPointers?.setAirspeedKts==='function';
 function capture(){
  if(previous||!validApi())return;
  const fn=win.B737UnifiedFlightNeedles,air=win.B737UnifiedAirspeedPointers;
  previous={angles:fn.getAngles(),airspeed:air.getValues()};
 }
 function draw(sample){
  if(!sample||!validApi())return false;
  capture();
  const fn=win.B737UnifiedFlightNeedles,asi=win.B737UnifiedAirspeedPointers;
  const first=accumulatedAltitudeAngle===null;
  if(first)accumulatedAltitudeAngle=sample.altimeterNeedleDeg;
  else{
   const previousWrapped=((accumulatedAltitudeAngle%360)+360)%360;
   const smallestDelta=((sample.altimeterNeedleDeg-previousWrapped+540)%360)-180;
   accumulatedAltitudeAngle+=smallestDelta;
  }
  for(const station of stations){
   if(typeof fn.setContinuousAngle==='function'){
    fn.setContinuousAngle(station,'altimeter',accumulatedAltitudeAngle,{instant:first});
    fn.setContinuousAngle(station,'verticalSpeed',sample.ivsiNeedleDeg,{instant:first});
   }else{
    fn.setAngle(station,'altimeter',sample.altimeterNeedleDeg);
    fn.setAngle(station,'verticalSpeed',sample.ivsiNeedleDeg);
   }
   asi.setAirspeedKts(sample.airspeedPointerKt,station);
  }
  last=sample;active=true;paints++;
  win.dispatchEvent(new CustomEvent('b737:standby-altimeter-sample',{detail:{
   schema:'B737_STANDBY_ALTIMETER_SAMPLE_V1',
   quality:'TRAINING_SIMULATED',source:sample.source,
   altitudeFt:sample.standbyAltitudeFt,needleAngleDeg:sample.standbyNeedleDeg,
   standardBaroAssumption:true,physicalDialRegistration:'PENDING_VERIFIED_GEOMETRY'
  }}));
  return true;
 }
 function schedule(frame){
  latest=frame;
  if(queued)return;
  queued=true;
  win.requestAnimationFrame(()=>{
   queued=false;
   const current=latest;latest=null;
   if(!current)return;
   try{
    if(!draw(Model.sample(current)))error='GAUGE_NOT_READY';
    else error=null;
   }catch(e){error=String(e?.message||e);win.console?.warn('Flight gauge bridge',e);}
  });
 }
 function stopped(){
  latest=null;active=false;last=null;accumulatedAltitudeAngle=null;
  if(previous&&validApi()){
   const fn=win.B737UnifiedFlightNeedles,asi=win.B737UnifiedAirspeedPointers;
   try{
    for(const station of stations){
     for(const key of ['altimeter','verticalSpeed'])
      if(Number.isFinite(previous.angles?.[station]?.[key])){
       const angle=previous.angles[station][key];
       if(typeof fn.setContinuousAngle==='function')
        fn.setContinuousAngle(station,key,angle,{instant:true});
       else fn.setAngle(station,key,angle);
      }
     if(Number.isFinite(previous.airspeed?.[station]?.airspeedKts))
      asi.setAirspeedKts(previous.airspeed[station].airspeedKts,station);
    }
   }catch(e){error='RESTORE: '+String(e?.message||e);}
  }
  previous=null;
  win.dispatchEvent(new CustomEvent('b737:standby-altimeter-sample',{detail:{
   schema:'B737_STANDBY_ALTIMETER_SAMPLE_V1',quality:'UNKNOWN',
   source:'SCENARIO_STOPPED',altitudeFt:null,physicalDialRegistration:'PENDING_VERIFIED_GEOMETRY'
  }}));
 }
 win.addEventListener('b737:flight-scenario-state',event=>{
  if(event.detail?.schema==='B737_FLIGHT_SCENARIO_STATE_V1')schedule(event.detail);
 });
 win.addEventListener('b737:flight-scenario-stopped',stopped);
 win.addEventListener('b737:flight-scenario-loaded',()=>{latest=null;last=null;active=false;accumulatedAltitudeAngle=null;});
 function mount(){
  // An active scenario can predate this deferred bundle; attach without
  // requiring a second LOAD press.
  const scn=win.B737UnifiedFlightScenarioV1;
  if(scn?.getDiagnostics?.()?.active===true){
   const snap=scn.getState?.();if(snap)schedule(snap);
  }
 }
 win.addEventListener('b737:cockpit-mounted',mount);
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mount,{once:true});
 else mount();
 win.B737UnifiedFlightGaugeBridgeV1=Object.freeze({
  VERSION,getState:()=>({active,sample:clone(last),paints,error,previousCaptured:!!previous,
   registration:{altimeter:['captain','firstOfficer'],airspeed:['captain','firstOfficer'],
    ivsi:['captain','firstOfficer'],standbyAltimeter:'DATA_ONLY_PENDING_DIAL_REGISTRATION'}}),
  update:frame=>draw(Model.sample(frame)),stop:stopped,mount
 });
})(window);

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ../../engine/fmc/trajectory-performance-v2.js?v=FMC-CORE-20261217 */
try{
/* Source-controlled training performance data: FCOM 2016 PI.11/21/31, FPPM v0.5. No operational use. */
(function(root){const data={"737-300/22000":{"source":"FlySepehran B737 FCOM300-400-500Print.pdf, 2016-12-16","pages":{"lrc":408,"optimum":407,"descent":413,"oei":447},"lrc":[[21000,62000,81.1,0.698,317,1499],[23000,62000,82.2,0.718,313,1479],[25000,62000,83.3,0.734,308,1452],[27000,62000,84.3,0.744,299,1419],[29000,62000,85.2,0.745,287,1372],[31000,62000,86.4,0.745,275,1337],[33000,62000,88.2,0.745,263,1329],[35000,62000,91,0.744,251,1356],[21000,58000,79.7,0.682,309,1413],[23000,58000,81,0.703,306,1396],[25000,58000,82.1,0.722,302,1376],[27000,58000,83.1,0.737,296,1348],[29000,58000,84.1,0.744,287,1313],[31000,58000,85.1,0.745,275,1271],[33000,58000,86.3,0.745,263,1244],[35000,58000,88.4,0.745,251,1244],[37000,58000,92.3,0.742,239,1293],[21000,54000,78.1,0.665,301,1328],[23000,54000,79.5,0.685,298,1311],[25000,54000,80.7,0.707,295,1295],[27000,54000,81.8,0.725,291,1274],[29000,54000,82.8,0.74,285,1248],[31000,54000,83.8,0.745,275,1211],[33000,54000,84.8,0.745,263,1174],[35000,54000,86.3,0.745,251,1154],[37000,54000,89,0.745,240,1169],[21000,50000,76.5,0.646,292,1244],[23000,50000,77.8,0.667,289,1227],[25000,50000,79.1,0.688,287,1210],[27000,50000,80.4,0.709,284,1195],[29000,50000,81.5,0.728,280,1175],[31000,50000,82.5,0.741,274,1150],[33000,50000,83.4,0.745,263,1114],[35000,50000,84.5,0.745,251,1081],[37000,50000,86.5,0.745,240,1073],[21000,46000,74.9,0.625,282,1160],[23000,46000,76.1,0.647,280,1144],[25000,46000,77.4,0.668,278,1128],[27000,46000,78.7,0.689,276,1112],[29000,46000,79.9,0.71,273,1098],[31000,46000,81,0.729,269,1079],[33000,46000,82.1,0.742,262,1055],[35000,46000,83,0.745,251,1021],[37000,46000,84.5,0.745,240,997],[21000,42000,72.9,0.603,271,1077],[23000,42000,74.2,0.624,270,1062],[25000,42000,75.5,0.646,268,1046],[27000,42000,76.8,0.667,266,1029],[29000,42000,78.1,0.688,264,1015],[31000,42000,79.3,0.71,261,1003],[33000,42000,80.5,0.729,257,985],[35000,42000,81.5,0.743,250,963],[37000,42000,82.8,0.745,240,936],[21000,38000,70.8,0.579,260,994],[23000,38000,72.2,0.599,259,981],[25000,38000,73.5,0.621,257,964],[27000,38000,74.7,0.643,256,948],[29000,38000,76,0.664,254,934],[31000,38000,77.4,0.686,252,921],[33000,38000,78.6,0.709,249,910],[35000,38000,79.8,0.728,245,894],[37000,38000,81.2,0.742,239,878],[21000,34000,68.4,0.553,248,912],[23000,34000,69.8,0.573,247,898],[25000,34000,71.2,0.593,246,884],[27000,34000,72.5,0.615,244,866],[29000,34000,73.8,0.637,243,852],[31000,34000,75.1,0.659,241,840],[33000,34000,76.5,0.682,239,829],[35000,34000,77.7,0.705,237,818],[37000,34000,79.2,0.725,233,809]],"maximum":[[10,64000,30800,32300],[10,62000,31500,33000],[10,60000,32200,33700],[10,58000,32900,34400],[10,56000,33700,35200],[10,54000,34400,35900],[10,52000,35200,36700],[10,50000,36100,37000],[10,48000,36900,37000],[10,46000,37000,37000],[10,44000,37000,37000],[15,64000,30800,32300],[15,62000,31500,33000],[15,60000,32200,33700],[15,58000,32900,34400],[15,56000,33700,35200],[15,54000,34400,35900],[15,52000,35200,36700],[15,50000,36100,37000],[15,48000,36900,37000],[15,46000,37000,37000],[15,44000,37000,37000],[20,64000,30800,32300],[20,62000,31500,33000],[20,60000,32200,33700],[20,58000,32900,34400],[20,56000,33700,35200],[20,54000,34400,35900],[20,52000,35200,36700],[20,50000,36100,37000],[20,48000,36900,37000],[20,46000,37000,37000],[20,44000,37000,37000]],"descent":[[25000,79,18],[27000,86,19],[29000,92,20],[31000,98,21],[33000,105,22],[35000,111,23],[37000,116,23]],"oei":[[10,64000,9500],[15,64000,7200],[20,64000,4900],[10,60000,12300],[15,60000,10200],[20,60000,7900],[10,56000,15200],[15,56000,13200],[20,56000,11000],[10,52000,18000],[15,52000,16200],[20,52000,14100],[10,48000,20900],[15,48000,19200],[20,48000,17400],[10,44000,24000],[15,44000,22300],[20,44000,20600],[10,40000,27000],[15,40000,25600],[20,40000,24000],[10,36000,30000],[15,36000,28800],[20,36000,27500],[10,32000,33200],[15,32000,32200],[20,32000,31000]],"antiIceFt":1400,"wingAntiIceFt":5300},"737-400/23500":{"source":"FlySepehran B737 FCOM300-400-500Print.pdf, 2016-12-16","pages":{"lrc":522,"optimum":521,"descent":525,"oei":559},"lrc":[[21000,66000,82.7,0.713,324,1610],[23000,66000,83.8,0.73,319,1581],[25000,66000,84.7,0.742,311,1547],[27000,66000,85.6,0.745,300,1498],[29000,66000,86.6,0.745,287,1457],[31000,66000,88,0.745,275,1433],[33000,66000,90.2,0.745,263,1437],[21000,62000,81.5,0.698,317,1525],[23000,62000,82.6,0.718,313,1502],[25000,62000,83.6,0.734,308,1473],[27000,62000,84.6,0.744,299,1439],[29000,62000,85.4,0.745,287,1391],[31000,62000,86.5,0.745,275,1357],[33000,62000,88.2,0.745,263,1341],[35000,62000,90.9,0.744,251,1363],[21000,58000,80.2,0.682,309,1440],[23000,58000,81.3,0.703,306,1420],[25000,58000,82.4,0.722,302,1397],[27000,58000,83.4,0.737,296,1369],[29000,58000,84.3,0.744,287,1331],[31000,58000,85.2,0.745,275,1289],[33000,58000,86.4,0.745,263,1261],[35000,58000,88.3,0.745,251,1253],[37000,58000,92.2,0.742,239,1301],[21000,54000,78.8,0.665,301,1356],[23000,54000,79.9,0.685,298,1336],[25000,54000,81.1,0.707,295,1317],[27000,54000,82.1,0.725,291,1294],[29000,54000,83.2,0.74,285,1267],[31000,54000,84,0.745,275,1228],[33000,54000,85,0.745,263,1191],[35000,54000,86.3,0.745,251,1168],[37000,54000,88.8,0.745,240,1175],[21000,50000,77.2,0.646,292,1270],[23000,50000,78.4,0.667,289,1253],[25000,50000,79.6,0.688,287,1233],[27000,50000,80.7,0.709,284,1216],[29000,50000,81.8,0.728,280,1194],[31000,50000,82.8,0.741,274,1167],[33000,50000,83.6,0.745,263,1130],[35000,50000,84.6,0.745,251,1098],[37000,50000,86.5,0.745,240,1085],[21000,46000,75.5,0.625,282,1184],[23000,46000,76.7,0.647,280,1168],[25000,46000,77.9,0.668,278,1151],[27000,46000,79.1,0.689,276,1132],[29000,46000,80.3,0.71,273,1117],[31000,46000,81.3,0.729,269,1096],[33000,46000,82.3,0.742,262,1071],[35000,46000,83.2,0.745,251,1035],[37000,46000,84.6,0.745,240,1012],[21000,42000,73.6,0.603,271,1098],[23000,42000,74.9,0.624,270,1084],[25000,42000,76.1,0.646,268,1068],[27000,42000,77.4,0.667,266,1050],[29000,42000,78.5,0.688,264,1034],[31000,42000,79.7,0.71,261,1020],[33000,42000,80.8,0.729,257,1000],[35000,42000,81.8,0.743,250,978],[37000,42000,83,0.745,240,949],[21000,38000,71.6,0.579,260,1012],[23000,38000,72.8,0.599,259,1000],[25000,38000,74.1,0.621,257,984],[27000,38000,75.4,0.643,256,967],[29000,38000,76.6,0.664,254,953],[31000,38000,77.8,0.686,252,939],[33000,38000,79,0.709,249,925],[35000,38000,80.1,0.728,245,908],[37000,38000,81.5,0.742,239,892]],"maximum":[[10,68000,29500,31000],[10,66000,30100,31700],[10,64000,30800,32300],[10,62000,31500,33000],[10,60000,32200,33700],[10,58000,32900,34400],[10,56000,33700,35200],[10,54000,34400,35900],[10,52000,35200,36700],[10,50000,36100,37000],[10,48000,36900,37000],[10,46000,37000,37000],[10,44000,37000,37000],[15,68000,29500,31000],[15,66000,30100,31700],[15,64000,30800,32300],[15,62000,31500,33000],[15,60000,32200,33700],[15,58000,32900,34400],[15,56000,33700,35200],[15,54000,34400,35900],[15,52000,35200,36700],[15,50000,36100,37000],[15,48000,36900,37000],[15,46000,37000,37000],[15,44000,37000,37000],[20,68000,29500,31000],[20,66000,30100,31700],[20,64000,30800,32300],[20,62000,31500,33000],[20,60000,32200,33700],[20,58000,32900,34400],[20,56000,33700,35200],[20,54000,34400,35900],[20,52000,35200,36700],[20,50000,36100,37000],[20,48000,36900,37000],[20,46000,37000,37000],[20,44000,37000,37000]],"descent":[[21000,66,15],[23000,72,16],[25000,78,18],[27000,85,18],[29000,91,19],[31000,97,20],[33000,103,21],[35000,109,22],[37000,114,23]],"oei":[[10,68000,9000],[15,68000,6800],[20,68000,4700],[10,66000,10400],[15,66000,8100],[20,66000,6000],[10,64000,11900],[15,64000,9500],[20,64000,7300],[10,62000,13300],[15,62000,11000],[20,62000,8700],[10,60000,14800],[15,60000,12500],[20,60000,10100],[10,58000,16300],[15,58000,13900],[20,58000,11600],[10,56000,17800],[15,56000,15500],[20,56000,13100],[10,54000,19200],[15,54000,17000],[20,54000,14600],[10,52000,20600],[15,52000,18600],[20,52000,16300],[10,50000,21900],[15,50000,20100],[20,50000,17900],[10,48000,23300],[15,48000,21600],[20,48000,19500],[10,46000,24700],[15,46000,23100],[20,46000,21200],[10,44000,26100],[15,44000,24700],[20,44000,22900],[10,42000,27400],[15,42000,26200],[20,42000,24700],[10,40000,28800],[15,40000,27700],[20,40000,26300],[10,38000,30200],[15,38000,29300],[20,38000,27900]],"antiIceFt":1400,"wingAntiIceFt":4800},"737-500/20000":{"source":"FlySepehran B737 FCOM300-400-500Print.pdf, 2016-12-16","pages":{"lrc":624,"optimum":623,"descent":627,"oei":661},"lrc":[[21000,64000,82,0.706,320,1537],[23000,64000,83,0.724,316,1513],[25000,64000,84,0.739,310,1484],[27000,64000,84.8,0.744,300,1443],[29000,64000,85.7,0.745,287,1392],[31000,64000,87,0.745,275,1368],[33000,64000,89.2,0.745,263,1378],[21000,60000,80.6,0.69,313,1451],[23000,60000,81.8,0.711,310,1433],[25000,60000,82.8,0.728,305,1409],[27000,60000,83.8,0.741,298,1381],[29000,60000,84.6,0.745,287,1336],[31000,60000,85.5,0.745,275,1292],[33000,60000,87.1,0.745,263,1280],[35000,60000,89.7,0.745,251,1298],[21000,56000,79.2,0.674,305,1367],[23000,56000,80.4,0.694,302,1348],[25000,56000,81.6,0.715,299,1331],[27000,56000,82.6,0.732,294,1308],[29000,56000,83.6,0.743,287,1280],[31000,56000,84.3,0.745,275,1234],[33000,56000,85.4,0.745,263,1198],[35000,56000,87.2,0.745,252,1195],[37000,56000,90.7,0.744,240,1227],[21000,52000,77.7,0.656,296,1283],[23000,52000,78.9,0.676,294,1266],[25000,52000,80.1,0.697,291,1248],[27000,52000,81.3,0.718,288,1231],[29000,52000,82.3,0.734,283,1209],[31000,52000,83.2,0.744,275,1180],[33000,52000,84,0.745,263,1136],[35000,52000,85.2,0.745,251,1109],[37000,52000,87.6,0.745,240,1118],[21000,48000,76,0.636,287,1199],[23000,48000,77.3,0.657,285,1183],[25000,48000,78.5,0.678,283,1166],[27000,48000,79.7,0.699,280,1150],[29000,48000,80.9,0.72,277,1134],[31000,48000,81.9,0.736,271,1112],[33000,48000,82.8,0.744,263,1082],[35000,48000,83.6,0.745,251,1043],[37000,48000,85.3,0.745,240,1028],[21000,44000,74.1,0.614,277,1115],[23000,44000,75.5,0.636,275,1100],[25000,44000,76.8,0.657,273,1084],[27000,44000,78,0.678,271,1067],[29000,44000,79.2,0.7,269,1053],[31000,44000,80.4,0.72,265,1038],[33000,44000,81.4,0.737,260,1018],[35000,44000,82.3,0.744,251,990],[37000,44000,83.4,0.745,240,958],[21000,40000,72.1,0.591,266,1031],[23000,40000,73.5,0.612,264,1018],[25000,40000,74.8,0.633,263,1003],[27000,40000,76.1,0.655,261,986],[29000,40000,77.4,0.677,259,971],[31000,40000,78.6,0.699,257,959],[33000,40000,79.7,0.72,253,945],[35000,40000,80.7,0.737,248,927],[37000,40000,82,0.744,240,905],[21000,36000,69.8,0.566,254,948],[23000,36000,71.2,0.586,253,936],[25000,36000,72.6,0.607,252,922],[27000,36000,73.9,0.629,250,905],[29000,36000,75.3,0.651,249,891],[31000,36000,76.5,0.673,247,879],[33000,36000,77.8,0.696,244,867],[35000,36000,78.9,0.718,241,855],[37000,36000,80.3,0.735,237,842]],"maximum":[[10,64000,30800,32300],[10,62000,31500,33000],[10,60000,32200,33700],[10,58000,32900,34400],[10,56000,33700,35200],[10,54000,34400,35900],[10,52000,35200,36700],[10,50000,36100,37000],[10,48000,36900,37000],[10,46000,37000,37000],[10,44000,37000,37000],[15,64000,30800,32300],[15,62000,31500,33000],[15,60000,32200,33700],[15,58000,32900,34400],[15,56000,33700,35200],[15,54000,34400,35900],[15,52000,35200,36700],[15,50000,36100,37000],[15,48000,36900,37000],[15,46000,37000,37000],[15,44000,37000,37000],[20,64000,30800,31400],[20,62000,31500,32300],[20,60000,32200,33300],[20,58000,32900,34200],[20,56000,33700,35200],[20,54000,34400,35900],[20,52000,35200,36700],[20,50000,36100,37000],[20,48000,36900,37000],[20,46000,37000,37000],[20,44000,37000,37000]],"descent":[[21000,67,15],[23000,73,17],[25000,79,18],[27000,85,19],[29000,91,20],[31000,97,21],[33000,104,21],[35000,110,22],[37000,115,23]],"oei":[[10,64000,5200],[15,64000,3000],[20,64000,800],[10,62000,6700],[15,62000,4700],[20,62000,3400],[10,60000,11500],[15,60000,6100],[20,60000,5600],[10,58000,12900],[15,58000,10700],[20,58000,7600],[10,56000,14400],[15,56000,12200],[20,56000,10000],[10,54000,15900],[15,54000,13800],[20,54000,11600],[10,52000,17200],[15,52000,15300],[20,52000,13200],[10,50000,17900],[15,50000,16900],[20,50000,14800],[10,48000,18700],[15,48000,17800],[20,48000,16500],[10,46000,19600],[15,46000,18600],[20,46000,17600],[10,44000,20800],[15,44000,19500],[20,44000,18500],[10,42000,22500],[15,42000,20700],[20,42000,19400],[10,40000,24200],[15,40000,22500],[20,40000,20700],[10,38000,25900],[15,38000,24300],[20,38000,22500],[10,36000,27700],[15,36000,26100],[20,36000,24500]],"antiIceFt":3700,"wingAntiIceFt":8700}};const api=(function makePerformance(root,db){
 "use strict";
 const f=Number.isFinite,clamp=(x,l,h)=>Math.max(l,Math.min(h,x)),rad=Math.PI/180;
 const models={"737-300":{rating:20000,ref:"737-300/22000"},"737-300W":{rating:20000,ref:"737-300/22000"},"737-400":{rating:22000,ref:"737-400/23500"},"737-500":{rating:20000,ref:"737-500/20000"},"737-500W":{rating:18500,ref:"737-500/20000"}};
 const bracket=(arr,x)=>{const a=[...new Set(arr)].sort((a,b)=>a-b);if(!f(x)||!a.length||x<a[0]||x>a.at(-1))return null;if(a.includes(x))return [x,x];const i=a.findIndex(v=>v>x);return [a[i-1],a[i]]};
 const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
 function line(rows,x,axis=0,out=[1]){const b=bracket(rows.map(v=>v[axis]),x);if(!b)return null;const p=rows.find(v=>v[axis]===b[0]),q=rows.find(v=>v[axis]===b[1]);const aa=out.map(i=>p[i]),bb=out.map(i=>q[i]);if(!aa.every(f)||!bb.every(f))return null;return b[0]===b[1]?aa:mix(aa,bb,(x-b[0])/(b[1]-b[0]));}
 function grid(rows,x,y,out){const b=bracket(rows.map(v=>v[0]),x);if(!b)return null;const a=line(rows.filter(v=>v[0]===b[0]),y,1,out),c=line(rows.filter(v=>v[0]===b[1]),y,1,out);if(!a||!c)return null;return b[0]===b[1]?a:mix(a,c,(x-b[0])/(b[1]-b[0]));}
 let fppm=null;
 function fppmRows(){const v=root.B737PerfTablesV05;if(!v)return null;if(fppm?.raw===v)return fppm;return fppm={raw:v,lrc:v.cruise.map(r=>[r[1],r[2],r[3],r[6],r[5],r[7]]),maximum:v.optimum.filter(r=>r[5]===1.3).map(r=>[Number(r[1]),r[2],r[3],r[6]]),oei:v.oei_ceiling.filter(r=>r[1]==="LRC"&&r[2]==="MCT").map(r=>[r[4],r[3],r[5]]),climb:v.climb_slice.filter(r=>r[3]===60000).map(r=>[r[1],r[2],r[6],r[4],r[5]])};}
 function make(input={}){
  const selected=root.B737AircraftProfileStore?.get?.(),model=input.model??selected?.aircraftModel??null;
  const spec=models[model],rating=input.rating??root.B737PerformanceEngineV07?.selectedRating?.(model)??spec?.rating??null;
  const raw=fppmRows(),key=model+"/"+rating,exact=db[key]??null,ref=exact??db[spec?.ref]??null,nativeFppm=key==="737-400/22000"&&!!raw;
  const perf= nativeFppm?raw:ref;
  const isa=f(input.isa)?input.isa:0,ci=f(input.ci)?clamp(input.ci,0,200):0,weight=f(input.weightKg)?input.weightKg:55000;
  const engines=input.engines===1?1:2,wind=f(input.windKt)?input.windKt:0,windFrom=f(input.windFromDeg)?input.windFromDeg:0;
  const source= nativeFppm?"FPPM_737_400_22K_V05":exact?"FCOM_"+key:ref?"TRAINING_PROXY_"+spec.ref:"GENERIC_TRAINING_MODEL";
  const lrcCache=new Map();
  function lrc(alt,mass){if(!perf?.lrc||!f(alt)||!f(mass))return null;const h=Math.round(alt/100)*100,w=Math.round(mass/50)*50,k=h+"/"+w;if(lrcCache.has(k))return lrcCache.get(k);const a=grid(perf.lrc,h,w,[2,3,4,5]);const v=a?{n1:a[0],mach:a[1],iasKt:a[2],fuelFlowPerEngineKgHr:a[3],source,native:!!exact||nativeFppm}:null;if(lrcCache.size>512)lrcCache.clear();lrcCache.set(k,v);return v;}
  function altitudeLimits(mass=weight){const m=perf?.maximum?grid(perf.maximum,Math.max(10,isa),mass,[2,3]):null;let oei=null;
   if(perf?.oei){const r=grid(perf.oei,Math.max(10,isa),mass,[2]);if(r){const corr=input.wingAI&&input.engineAI?(nativeFppm?5200:ref?.wingAntiIceFt):input.engineAI?(nativeFppm?1400:ref?.antiIceFt):0;oei=f(corr)?Math.max(0,r[0]-corr):null;}}
   return {optimumAltitudeFt:m?.[0]??null,maximumOperatingAltitudeFt:m?.[1]??null,engineOutCeilingFt:oei,certifiedCeilingFt:37000,source,native:!!exact||nativeFppm,marginG:1.3};
  }
  const climbCache=new Map();
  function climbRef(ft,out){const key=ft+"/"+out;if(climbCache.has(key))return climbCache.get(key);const v=climbRefUncached(ft,out);climbCache.set(key,v);return v;}
  function climbRefUncached(ft,out){
   const rows=raw?.climb?.filter(r=>f(r[out]));if(!rows?.length)return null;
   const temp=clamp(isa,Math.min(...rows.map(r=>r[0])),Math.max(...rows.map(r=>r[0])));
   // Below the first usable cumulative point, explicitly use a training continuation.
   const lo=Math.max(...bracket(rows.map(r=>r[0]),temp).map(t=>Math.min(...rows.filter(r=>r[0]===t).map(r=>r[1]))));
   if(ft<lo){const r=grid(rows,temp,lo,[out]);return r?r[0]*Math.max(0,ft)/lo:null;}
   return grid(rows,temp,ft,[out])?.[0]??null;
  }
  const climbScale=clamp((weight/60000)*(22000/(rating||22000))*(engines===1?2:1),.6,3);
  function climbAirNm(ft){const h=clamp(ft,0,37000),v=climbRef(h,2);return (f(v)?v:h/340)*climbScale;}
  function descentAirNm(ft){const h=clamp(ft,0,37000),rows=ref?.descent;if(!rows?.length)return h/350;const first=rows[0];return h<first[0]?h*first[1]/first[0]:line(rows,h,0,[1])?.[0]??h/350;}
  function windFactor(course,phase){const tas=phase==="CLIMB"?330:370,head=wind*Math.cos((windFrom-course)*rad),cross=wind*Math.sin((windFrom-course)*rad);return clamp((Math.sqrt(Math.max(0,tas*tas-cross*cross))-head)/tas,.5,1.7);}
  function fuelFlow(phase,ft,cas,mach,mass){if(engines===1){const eo=root.B737QrhOeiV1,side=input.failedSide;const r=phase==="CRUISE"&&eo?.evaluate(eo.runtimeContext(side,{variant:eo.variant({model,rating}),massKg:mass,isa,altitudeFt:ft}));return {kgHr:r?.lrc?.fuelKgHr??null,source:r?.lrc?"QRH_OEI_LRC":"QRH_OEI_FLOW_UNAVAILABLE"};}const l=phase==="CRUISE"?lrc(ft,mass):null;let v=null,kind="";
   if(phase==="CRUISE"&&l){const ratio=clamp(cas/l.iasKt,.75,1.25);v=l.fuelFlowPerEngineKgHr*engines*(1+.65*Math.max(0,ratio-1)+1.4*(ratio-1)**2);kind=l.source+(Math.abs(ratio-1)>.01?":OFF_LRC_TRAINING_CORRECTION":":LRC");}
   else if(phase==="CLIMB"&&raw){const lo=Math.max(1500,ft-3000),hi=Math.min(37000,ft+3000),t1=climbRef(lo,3),t2=climbRef(hi,3),b1=climbRef(lo,4),b2=climbRef(hi,4);if([t1,t2,b1,b2].every(f)&&t2>t1&&b2>b1){v=(b2-b1)/(t2-t1)*60*clamp(mass/60000,.65,1.4)*(engines/2);kind="FPPM_400_22K_60T_CLIMB_DERIVATIVE_TRAINING";}}
   if(!f(v)||v<=0){const wf=clamp(mass/55000,.65,1.5);v=(phase==="CLIMB"?3800:phase==="DESCENT"?1250:2450+2*ci)*wf*(engines/2);kind=phase==="DESCENT"?"IDLE_DESCENT_TRAINING_MODEL":"PHASE_FUEL_TRAINING_MODEL";}
   return {kgHr:v,source:kind};
  }
  function speed(phase,ft,course,mass,base){if(base?.source==="MANUAL"||base?.source==="LRC")return base.targetKt;if(phase==="CRUISE"){const l=lrc(ft,mass);if(l){const value=l.iasKt+(ci/200-.4)*18;return clamp(value,base?.bounds?.min??180,base?.bounds?.max??340);}}return f(base?.targetKt)?base.targetKt:null;}
  function tripAltitude(total,startFt,endFt){if(!f(total)||total<=0)return null;const lim=altitudeLimits(),cap=Math.min(37000,lim.maximumOperatingAltitudeFt??37000);let best=null;
   for(let h=10000;h<=cap;h+=1000){const climb=Math.max(0,climbAirNm(h)-climbAirNm(startFt)),des=Math.max(0,descentAirNm(h)-descentAirNm(endFt));if(climb+des>total)continue;const l=lrc(h,weight),gs=l?Math.max(120,450*l.mach/.745-wind*.2):370,cruise=total-climb-des,time=climb/310+cruise/gs+des/310,kg=climb/310*fuelFlow("CLIMB",h/2,250,.6,weight).kgHr+cruise/gs*fuelFlow("CRUISE",h,l?.iasKt??280,l?.mach??.74,weight).kgHr+des/310*fuelFlow("DESCENT",h/2,250,.6,weight).kgHr,cost=kg+ci*12*time;if(!best||cost<best.cost)best={altitudeFt:h,cost};}
   return best?.altitudeFt??null;}
  return Object.freeze({model,rating,source,native:!!exact||nativeFppm,engines,climbAirNm,descentAirNm,windFactor,lrc,altitudeLimits,fuelFlow,speed,tripAltitude,provenance:{model,rating,source,lrcPages:nativeFppm?[129]:ref?.pages?.lrc?[ref.pages.lrc]:[],optimumPages:nativeFppm?[121]:ref?.pages?.optimum?[ref.pages.optimum]:[],descentSource:ref?.source??"TRAINING_MODEL",descentPage:ref?.pages?.descent??null,climbSource:raw?"FPPM_737_400_22K_60T_SCALED_TRAINING":"TRAINING_MODEL",certification:"SIMULATION_ONLY",assumptions:["CLEAN_AIRCRAFT","CI_SPEED_CORRECTION_TRAINING","DESCENT_FUEL_TRAINING",...(!exact&&!nativeFppm?["NON_NATIVE_VARIANT_PROXY"]:[])]}});
 }
 return Object.freeze({make,grid,line,data:db});
})(root,data);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737TrajectoryPerformanceV2=api;})(typeof globalThis==='object'?globalThis:null);

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
})();
