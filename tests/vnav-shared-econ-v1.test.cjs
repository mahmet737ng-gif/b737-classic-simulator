'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const repo=process.env.ECON_REPO||join(__dirname,'..');
const Fmc=require(process.env.ECON_GUIDANCE||join(repo,'engine/afds/fmc-training-guidance-v1.js'));
require(join(repo,'engine/fmc/trajectory-performance-v2.js'));
require(join(repo,'engine/fmc/trajectory-predictor-v1.js'));
require(join(repo,'engine/efis/classic-flap-speed-profile-v1.js'));
globalThis.B737AircraftProfileStore={get:()=>({aircraftModel:'737-300',engineVariant:'20K'})};
const perf={GW_CG:'54/20',FUEL:'5',CI:'50',RESERVES:'2',CRZ_ALT:'FL240'};
const fix=(ident,lat,lon)=>({type:'FIX',kind:'RTE',ident,lat,lon});
const origin=fix('OIMM',36.2,59.7),destination=fix('OIII',35.7,51.3),leg={...fix('SIM1',36,55),from:origin};
const frame=(ft)=>({altitudeFt:ft,radioAltitudeFt:ft-3000,airborne:true,lat:36.1,lon:59.6,trueHeadingDeg:260,gsKt:285,iasKt:240,flapActual:0});
const plan={origin:'OIMM',dest:'OIII',revision:1,performance:perf,legs:[leg],destinationPoint:destination};
const conditions={fuelKg:5000,variation:0,engines:2,utcMs:1000,n1Ready:true};
const mcp={power:true,values:{altitude:24000}};
function command(f,p=plan,m=mcp){
 const forecast=Fmc.routeForecast(p,0,f,conditions);
 return {forecast,guidance:Fmc.vertical(p,p.legs[0],f,m,0,50,5000,{...conditions,forecast})};
}
test('real predictor separates the published CLB fallback from CRZ ECON and switches at 10000',()=>{
 const below=command(frame(9999)),at=command(frame(10000)),clb=command(frame(15000)),crz=command(frame(24000));
 assert.equal(below.guidance.targetKt,250);
 assert.equal(clb.guidance.phase,'CLIMB');
 assert.equal(crz.guidance.phase,'CRUISE');
 assert.equal(at.guidance.targetKt,280);
 assert.equal(clb.guidance.targetKt,280);
 assert.equal(crz.guidance.targetKt,crz.forecast.economyCruise.iasKt);
 assert.equal(clb.guidance.speedSource,'FCTM_CLASSIC_CLB_FALLBACK');
 assert.equal(crz.guidance.speedSource,'SHARED_ECON_TRAINING');
 assert.equal(clb.forecast.phaseSpeeds.CLIMB,280);
 assert.equal(clb.forecast.phaseSpeeds.CRUISE,crz.forecast.economyCruise.iasKt);
 assert.equal(clb.forecast.climbSpeedSchedule.quality,'PUBLISHED_FMC_DATA_UNAVAILABLE');
 assert.equal(clb.forecast.economyCruise.mach,crz.forecast.economyCruise.mach);
});
test('pilot CLB and CRZ targets stay separate, VFE uses actual flaps, and tighter restrictions win',()=>{
 const p={...plan,performance:{...perf,CLB_SPEED:'280',CRZ_SPEED:'302'}};
 assert.equal(command(frame(15000),p).guidance.targetKt,280);
 assert.equal(command(frame(24000),p).guidance.targetKt,302);
 const dedicated={...plan,performance:{...perf,CLB_MODE:'MAX_ANGLE'}};
 assert.equal(command(frame(15000),dedicated).guidance.speedSource,'MAX_ANGLE_TRAINING');
 const hard={...plan,legs:[{...leg,speed:210}]};
 assert.equal(command(frame(15000),hard).guidance.targetKt,210);
 const restricted={...plan,performance:{...perf,CLB_REST:'230/12000'}};
 assert.equal(command(frame(10500),restricted).guidance.targetKt,230);
 assert.equal(command({...frame(15000),flapActual:5,flapLever:0}).guidance.targetKt,225);
 assert.equal(command({...frame(15000),flapActual:3,flapLever:0}).guidance.targetKt,225);
 assert.equal(command(frame(15000),plan,{...mcp,speedLimit:{upperLimitComplete:true,maximumSpeedKt:213}}).guidance.targetKt,213);
});
test('CLB reference and a manually entered IAS/Mach pair use real computed crossover',()=>{
 const p={...perf,CRZ_ALT:'FL350'},d=Fmc.perfInputs(p,5000), shared=Fmc.sharedEconomy(p,d,260);
 const low=Fmc.phaseSpeed(p,d,'CLIMB',29800,260,leg,shared);
 const high=Fmc.phaseSpeed(p,d,'CLIMB',30000,260,leg,shared);
 const constrained=Fmc.phaseSpeed(p,d,'CLIMB',32000,260,{...leg,speed:210},shared);
 const manual={...p,CLB_SPEED:'291/.735'},manualLow=Fmc.phaseSpeed(manual,d,'CLIMB',27600,260,leg,shared),
 manualHigh=Fmc.phaseSpeed(manual,d,'CLIMB',27800,260,leg,shared);
 assert.equal(low.speedMode,'IAS');assert.equal(low.targetKt,280);assert.equal(high.speedMode,'MACH');assert.equal(high.targetMach,.74);
 assert.equal(high.targetKt,Math.round(Fmc.casAtMach(.74,30000)));
 assert.equal(low.climbSchedule.crossoverPressureAltitudeFt,29855);
 assert.equal(constrained.speedMode,'IAS');assert.equal(constrained.targetMach,null);
 assert.equal(manualLow.targetKt,291);assert.equal(manualLow.speedMode,'IAS');
 assert.equal(manualHigh.targetMach,.735);assert.equal(manualHigh.source,'MANUAL');
 assert.equal(Fmc.crossoverAltitudeFt(291,.735),27725);
 assert.equal(Fmc.crossoverAltitudeFt(291,.73),27378);
 assert.equal(Fmc.crossoverAltitudeFt(291,.74),28068);
 const live=command(frame(31000),{...plan,performance:p},{...mcp,values:{altitude:35000}});
 assert.equal(live.guidance.phase,'CLIMB');assert.equal(live.guidance.targetMach,.74);
});
test('500/18.5K no longer inherits the 20K CRZ proxy in climb; LRC and CRZ estimate retain distinct provenance',()=>{
 const original=globalThis.B737AircraftProfileStore;
 const oldRating=globalThis.B737PerformanceEngineV07;
 globalThis.B737AircraftProfileStore={get:()=>({aircraftModel:'737-500',engineVariant:'18.5K'})};
 globalThis.B737PerformanceEngineV07={selectedRating:()=>18500};
 try{
  const p={...perf,CRZ_ALT:'FL330'},d=Fmc.perfInputs(p,5000);
  const c=Fmc.phaseSpeed(p,d,'CLIMB',16000,260,leg),r=Fmc.phaseSpeed(p,d,'CRUISE',33000,260,leg);
  assert.equal(c.targetKt,280);assert.equal(c.economy,null);
  assert.equal(r.economy.referenceSource,'TRAINING_PROXY_737-500/20000');
  const lrc=Fmc.phaseSpeed({...p,CRZ_MODE:'LRC'},d,'CRUISE',33000,260,leg);
  assert.equal(lrc.source,'LRC');assert.equal(lrc.targetKt,263);assert.equal(lrc.economy,null);
 }finally{globalThis.B737AircraftProfileStore=original;globalThis.B737PerformanceEngineV07=oldRating;}
});
test('engine out never substitutes the normal Classic schedule',()=>{
 const f=frame(20000),p={...plan,performance:{...perf,CRZ_ALT:'FL330'}},c={...conditions,engines:1,failedSide:'RIGHT'};
 assert.equal(Fmc.routeForecast(p,0,f,c).climbSpeedSchedule,undefined);
 assert.equal(Fmc.vertical(p,p.legs[0],f,mcp,0,50,5000,c).reason,'ENGINE_OUT_ADVISORY_MANUAL_VERTICAL_MODE');
});
