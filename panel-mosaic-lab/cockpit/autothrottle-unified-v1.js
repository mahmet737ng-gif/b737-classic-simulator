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
  const needEngines=mcp?.power===true&&mcp.controls?.atArm===true;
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
  const airGround=!flight&&needEngines?network?.getSignal?.('aircraft.airground'):null;
  const ias=Number.isFinite(flight?.iasKt)?flight.iasKt:
   adc?.quality==='VALID'?(adc.value?.iasKt??adc.value?.casKt):null;
  const airborne=flight?flight.airborne:
   airGround?.quality==='VALID'&&airGround.value?.onGround===true?false:null;
  const inertial=needEngines?win.B737UnifiedEfisSources?.getIrsRouting?.()?.autothrottle:null;
  return {mcp,flight:{iasKt:ias,vsFpm:inertial?.verticalSpeedFpm??flight?.vsFpm??0,airborne,pressureAltitudeFt:flight?.altitudeFt??adc?.value?.pressureAltitudeFt,
    tasKt:flight?.tasKt,propulsion:flight?.propulsion,verticalAuthority:flight?.target?.verticalAuthority},
   engines,scenarioActive:status?.active===true,paused:status?.paused===true,
   ecu,owner};
 }
 let limitLamp;
 function projectLimitLamp(active,force=false){
  if(typeof win.B737CockpitLights?.setInputs!=='function')return;
  if(force||active!==limitLamp){
   win.B737CockpitLights.setInputs({atLimitDegradedN1:active});
   limitLamp=active;
  }
 }
 win.addEventListener('b737:cockpit-lights-ready',()=>projectLimitLamp(state.n1Limit?.degraded===true,true));
 function evaluateLimits(src){
  const m=src.mcp,running=Object.values(src.engines).some(e=>e.running===true);
  if(m?.power!==true||m.controls?.atArm!==true||!running)return {available:false,degraded:false,engines:{}};
  const toga=win.B737UnifiedTOGACh4V1?.getState?.();
  const phase=m.togaActive?(toga?.phase==='GA'?'GA':toga?.n1SelectedAfterArm?'CLB':'TO'):
   m.modes?.thrust==='N1'?'CLB':undefined;
  const packet=win.B737PerformanceEngineV07?.coupledLimits?.(phase);
  const fallbackPhase=phase??(src.flight.airborne===false||['TO','R-TO'].includes(packet?.mode)?'TO':packet?.mode==='G/A'?'GA':'CLB');
  const engines={};
  for(const [id,e] of Object.entries(src.engines)){
   if(!e.running&&!(Number.isFinite(e.n1Percent)&&e.n1Percent>=0&&e.n1Percent<18))continue;
   engines[id]=Servo.resolveN1Limit(win,phase,id,{packet,fallbackPhase,measuredN1:e.n1Percent});
  }
  return {available:true,phase:packet?.mode??fallbackPhase,degraded:Object.values(engines).some(e=>e.degraded),engines};
 }
 function notify(){
  projectLimitLamp(state.n1Limit?.degraded===true);
  win.dispatchEvent(new CustomEvent('b737:autothrottle-speed-state',{detail:clone(state)}));
 }
 // N1 and RETARD share the same engine owner but never the speed servo.
 function levelChange(src,dt,n1Limit){
  const m=src.mcp,phase=m?.modes?.thrust==='RETARD'?'DESCENT':'CLIMB';
  if(m?.power!==true||m.controls?.atArm!==true||m.togaActive||m.earlyTakeoffThrustInhibit||m.dualApproach?.retard||
    !['N1','RETARD'].includes(m.modes?.thrust)||src.paused||manualOverride)return;
  if(phase==='DESCENT'&&m.modes?.vertical!=='LVL_CHG'&&m.modes?.vertical!=='VNAV')return;
  const commands=[];
  for(const [engine,e] of Object.entries(src.engines)){
   if(!e.running)continue;
   const limit=n1Limit.engines[engine]??Servo.resolveN1Limit(win,'CLB',engine,{measuredN1:e.n1Percent});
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
  const rate=win.B737UnifiedFlightScenarioV1?.getRate?.()??1;
  const wallDt=last?Math.min(rate>1?.3:.5,Math.max(0,(now-last)/1000)):.2;
  const dt=Math.min(1,wallDt*rate);
  last=now;
  const src=getSources();
  if(now>=overrideUntil)manualOverride=false;
  if(!activeMode(src.mcp)||manualOverride||src.paused)lastCommands={};
  let n1Limit={available:false,degraded:false,engines:{}};
  try{
   n1Limit=evaluateLimits(src);
   const limits=Object.keys(src.engines).filter(id=>src.engines[id].running&&n1Limit.engines[id]).map(id=>n1Limit.engines[id].pct);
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
   }else levelChange(src,dt,n1Limit);
  }catch(error){
   const message=String(error?.message||error);
   if(errors.at(-1)!==message){errors.push(message);if(errors.length>12)errors.shift();}
   state={...state,active:false,reason:'A/T_COMMAND_ERROR: '+message,commands:[]};
  }
  state.n1Limit=n1Limit;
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

