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
test('executed cost index drives distinct CLB/CRZ/DES and valid VNAV geometry',()=>{
 const results=[0,50,100,200].map(ci=>{
  const p={...plan,performance:{...perf,CI:String(ci)}};
  const below=command(frame(9999),p),at=command(frame(10000),p),clb=command(frame(15000),p),crz=command(frame(24000),p);
  assert.ok(below.guidance.targetKt<=250);
  assert.equal(clb.guidance.phase,'CLIMB');
  assert.equal(crz.guidance.phase,'CRUISE');
  assert.equal(clb.guidance.targetKt,at.guidance.targetKt);
  assert.equal(crz.guidance.targetKt,crz.forecast.economyCruise.iasKt);
  assert.equal(clb.guidance.speedSource,'ECON_CLIMB_TRAINING');
  assert.equal(crz.guidance.speedSource,'SHARED_ECON_TRAINING');
  assert.equal(clb.forecast.climbSpeedSchedule.costIndex,ci);
  assert.equal(clb.forecast.climbSpeedSchedule.quality,'TRAINING_ESTIMATE');
  assert.equal(clb.forecast.phaseSpeeds.CLIMB,clb.guidance.targetKt);
  assert.equal(clb.forecast.economyCruise.mach,crz.forecast.economyCruise.mach);
  return Object.values(clb.forecast.phaseSpeeds);
 });
 for(const [i,p] of results.slice(1).entries())assert.ok(p.every((s,j)=>s>results[i][j]),JSON.stringify(results));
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
test('computed pressure crossover is continuous and tighter IAS constraints override scheduled Mach',()=>{
 const p={...perf,CRZ_ALT:'FL350'},d=Fmc.perfInputs(p,5000), shared=Fmc.sharedEconomy(p,d,260);
 const q=Fmc.phaseSpeed(p,d,'CLIMB',22000,260,leg,shared).climbSchedule;
 const h=q.crossoverPressureAltitudeFt;
 const low=Fmc.phaseSpeed(p,d,'CLIMB',h-10,260,leg,shared);
 const high=Fmc.phaseSpeed(p,d,'CLIMB',h+10,260,leg,shared);
 const constrained=Fmc.phaseSpeed(p,d,'CLIMB',32000,260,{...leg,speed:210},shared);
 const manual={...p,CLB_SPEED:'291/.735'},manualLow=Fmc.phaseSpeed(manual,d,'CLIMB',27600,260,leg,shared),
 manualHigh=Fmc.phaseSpeed(manual,d,'CLIMB',27800,260,leg,shared);
 assert.equal(low.speedMode,'IAS');assert.equal(low.targetKt,q.iasKt);assert.equal(high.speedMode,'MACH');assert.equal(high.targetMach,q.mach);
 assert.ok(Math.abs(high.targetKt-low.targetKt)<=1);
 assert.equal(high.targetKt,Math.round(Fmc.casAtMach(q.mach,h+10)));
 assert.equal(constrained.speedMode,'IAS');assert.equal(constrained.targetMach,null);
 assert.equal(manualLow.targetKt,291);assert.equal(manualLow.speedMode,'IAS');
 assert.equal(manualHigh.targetMach,.735);assert.equal(manualHigh.source,'MANUAL');
 assert.equal(Fmc.crossoverAltitudeFt(291,.735),27725);
 assert.equal(Fmc.crossoverAltitudeFt(291,.73),27378);
 assert.equal(Fmc.crossoverAltitudeFt(291,.74),28068);
 const live=command(frame(31000),{...plan,performance:p},{...mcp,values:{altitude:35000}});
 assert.equal(live.guidance.phase,'CLIMB');assert.equal(live.guidance.targetMach,q.mach);
});
test('500/18.5K no longer inherits the 20K CRZ proxy in climb; LRC and CRZ estimate retain distinct provenance',()=>{
 const original=globalThis.B737AircraftProfileStore;
 const oldRating=globalThis.B737PerformanceEngineV07;
 globalThis.B737AircraftProfileStore={get:()=>({aircraftModel:'737-500',engineVariant:'18.5K'})};
 globalThis.B737PerformanceEngineV07={selectedRating:()=>18500};
 try{
  const p={...perf,CRZ_ALT:'FL330'},d=Fmc.perfInputs(p,5000);
  const c=Fmc.phaseSpeed(p,d,'CLIMB',16000,260,leg),r=Fmc.phaseSpeed(p,d,'CRUISE',33000,260,leg);
  assert.equal(c.climbSchedule.costIndex,50);assert.equal(c.economy,null);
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

test('descent guidance uses ECON above the speed transition, normal 240 below, and retains active Mach only when eligible',()=>{
 const p={...perf,CI:'100',CRZ_ALT:'FL350',DES_MODE:'SPEED'},d=Fmc.perfInputs(p,5000);
 const at=(ft,extra={})=>Fmc.phaseSpeed({...p,...extra},d,'DESCENT',ft,260,leg);
 assert.equal(at(9999).targetKt,240);
 assert.equal(at(9999,{DES_REST:'210/12000'}).targetKt,210);
 assert.equal(at(9999,{DES_SPEED:'249'}).targetKt,249);
 assert.equal(at(14000,{DES_SPEED:'280'}).source,'MANUAL');
 const f=frame(34000),settled={...plan,performance:p};
 const g=Fmc.vertical(settled,leg,f,{...mcp,values:{altitude:18000}},0,80,5000,{...conditions,wasDescending:true,forecast:{complete:false,guidance:null}});
 assert.equal(g.speedSource,'ECON_DESCENT_TRAINING');
 assert.equal(g.targetMach,at(34000).targetMach);
 const limited=Fmc.vertical(settled,leg,f,{...mcp,values:{altitude:18000},speedLimit:{upperLimitComplete:true,maximumSpeedKt:220}},0,80,5000,{...conditions,wasDescending:true,forecast:{complete:false,guidance:null}});
 assert.equal(limited.targetKt,220);assert.equal(limited.targetMach,null);
});
test('eligible CMD VNAV uses the computed CAS; ALT HOLD does not issue FMC speed command',()=>{
 const FCC=require('../engine/afds/fcc-flight-guidance-v1.js');
 const air={...frame(15000),schema:'B737_FLIGHT_SCENARIO_STATE_V1'},p={...plan,performance:{...perf,CI:'120'}};
 const cmd={...mcp,controls:{fd:{left:true,right:true}},flightDirectorBarsRetracted:false,
  modes:{autopilot:'CMD_A',lateral:'HDG_SEL',vertical:'VNAV',thrust:'N1'},
  axisControl:{pitch:'CMD',roll:'CMD'},bankAngleLimit:20,nav:{loc:false,gs:false}};
 const guided=command(air,p,cmd).guidance;
 const nav={...guided,fmcVerticalValid:guided.valid,vnavEngage:guided.engage,vnavMode:guided.mode,vertical:{phase:guided.phase}};
 const s=FCC.evaluate(FCC.createState(),cmd,air,nav);
 assert.equal(s.status,'COUPLED_CMD');
 assert.deepEqual(s.actions.find(a=>a.type==='SPEED'),{type:'SPEED',value:guided.targetKt});
 const hold=FCC.evaluate(FCC.createState(),{...cmd,modes:{...cmd.modes,vertical:'ALT_HLD'}},air,nav);
 assert.equal(hold.actions.some(a=>a.type==='SPEED'),false);
});
