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
test('real predictor uses one economically selected target in climb and cruise; cap changes at 10000',()=>{
 const below=command(frame(9999)),at=command(frame(10000)),clb=command(frame(15000)),crz=command(frame(24000));
 assert.equal(below.guidance.targetKt,250);
 assert.equal(clb.guidance.phase,'CLIMB');
 assert.equal(crz.guidance.phase,'CRUISE');
 assert.ok(clb.guidance.targetKt>250);
 assert.equal(clb.guidance.targetKt,at.guidance.targetKt);
 assert.equal(clb.guidance.targetKt,crz.guidance.targetKt);
 assert.equal(clb.guidance.targetKt,clb.forecast.economyCruise.iasKt);
 assert.equal(clb.guidance.speedSource,'SHARED_ECON_TRAINING');
 assert.equal(crz.guidance.speedSource,'SHARED_ECON_TRAINING');
 assert.equal(clb.forecast.phaseSpeeds.CLIMB,clb.forecast.phaseSpeeds.CRUISE);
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
test('the same ECON pair transitions from IAS to Mach when above its crossover',()=>{
 const d=Fmc.perfInputs(perf,5000), shared=Fmc.sharedEconomy(perf,d,260);
 const low=Fmc.phaseSpeed(perf,d,'CLIMB',15000,260,leg,shared);
 const high=Fmc.phaseSpeed(perf,d,'CRUISE',32000,260,leg,shared);
 assert.equal(low.speedMode,'IAS');assert.equal(high.speedMode,'MACH');
 assert.equal(high.targetKt,Math.round(Fmc.casAtMach(shared.mach,32000)));
 assert.ok(high.targetKt<low.targetKt);
});
