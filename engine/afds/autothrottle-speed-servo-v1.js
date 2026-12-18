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
 function resolveN1Limit(root,phase,engine,options={}){
 const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
 const n=engine==='engine2'?2:1;
 const packet=Object.hasOwn(options,'packet')?options.packet:root.B737PerformanceEngineV07?.coupledLimits?.(phase);
 const lowN1=finite(options.measuredN1,0,120)&&options.measuredN1<18;
 if(!lowN1&&packet?.valid===true&&finite(packet.atLimitPct,32,120))
  return {pct:packet.atLimitPct,source:'PERFORMANCE',degraded:false,reason:null};
 // An explicit invalid FMC schedule cannot be overwritten by a display bug
 // calculated for another phase. Old training labs may have no packet API.
 if(!lowN1&&!packet){
  const rec=root.B737ManualN1LiveV1?.getState?.()?.[n];
  if(rec?.automaticSource==='FMC'&&finite(rec.automaticPct,32,120))
   return {pct:rec.automaticPct,source:'FMC',degraded:false,reason:null};
 }
 const mode=phase??options.fallbackPhase;
 const fallback=mode==='TO'||mode==='GA'?97:92;
 return {pct:fallback,source:'TRAINING_ESTIMATE',degraded:true,
  reason:lowN1?'MEASURED_N1_BELOW_18_PERCENT':packet?.reason||'FMC_N1_LIMIT_INVALID'};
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

