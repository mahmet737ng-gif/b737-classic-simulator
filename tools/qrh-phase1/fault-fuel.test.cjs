'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const api=require('./fault-fuel.js');
const {FuelNetwork}=require('../../engine/integration/isn-09-12-runtime-v1.js');
const {Controller,PUMPS,TRAINING}=require('../../engine/systems/classic-fuel-system-v1.js');
const P='qrh06-fuel-pump-low-pressure',X='qrh06-crossfeed-selector-inoperative';
function fixture(center=0){
 const network=new FuelNetwork({initialFuelKg:{main1:3500,main2:3500,center}}),c=new Controller({fuel:network});
 const raw=Object.fromEntries(Object.keys(PUMPS).map(id=>[id,{switchOn:!id.includes('.center'),operating:!id.includes('.center'),failed:false}]));
 const get=()=>({fuel:{...network.get(),system:c.get(raw)},engines:Object.fromEntries(['engine1','engine2'].map(id=>[id,{fuelPath:network.supply(id,c.effectivePumps(raw))}]))});
 const calls=[],w={B737ISNCockpitV1:{getECUState:get,fuelTrainerAction:a=>{assert.equal(a.instructor,true);calls.push(a);if(a.type==='CROSSFEED_FAILURE')c.setCrossfeedFailure(a.active);else if(a.type==='PUMP_FAILURE')raw[a.id].failed=a.active;else assert.fail('Unexpected owner command');return {accepted:true};}}};
 return {network,c,raw,w,calls,get,step:ms=>c.advance(ms,raw,{batteryPowered:true,onGround:false})};
}
test('ATA28 boost pump fails physically, aft path retains fuel supply',()=>{
 const f=fixture(),p=api.capability(f.w,P);assert.equal(p.get(),false);p.set();assert.equal(p.get(),true);assert.equal(p.observe().forward.operating,false);assert.equal(p.observe().forward.commandedOn,true);assert.equal(p.observe().aft.operating,true);assert.equal(p.observe().engine1Feed.reason,'OWN_MAIN_PUMP_FEED');assert.equal(p.observe().engine2Feed.reason,'OWN_MAIN_PUMP_FEED');assert.equal(f.get().fuel.system.lamps['fuel-1-fwd'],true);assert.equal(f.get().fuel.system.caution.masterCaution,false);
});
test('boost pump removes motive flow from an already-active center scavenge path',()=>{
 const f=fixture(100);f.raw['fuel.centerLeftPump'].switchOn=true;f.step(100);f.raw['fuel.centerLeftPump'].switchOn=false;f.step(100);assert.ok(f.get().fuel.system.scavenge.flowKgHr>0);api.capability(f.w,P).set();const q=f.network.tanks.center;f.step(1000);assert.equal(f.get().fuel.system.scavenge.flowKgHr,0);assert.equal(f.network.tanks.center,q);
});
test('latched valve blocks real opposite-tank supply only on crew OPEN',()=>{
 const f=fixture(),ok=fixture(),x=api.capability(f.w,X);assert.equal(x.get(),false);assert.equal(x.latent,true);x.set();assert.equal(x.get(),true);assert.equal(f.get().fuel.system.valves.crossfeed.lamp,'OFF');for(const y of [ok,f]){y.network.setTank('main2',0);y.c.commandCrossfeed('OPEN');y.step(TRAINING.crossfeedTravelMs+250);}assert.equal(ok.get().engines.engine2.fuelPath.reason,'OTHER_MAIN_CROSSFEED');assert.equal(f.get().engines.engine2.fuelPath.available,false);assert.equal(f.get().fuel.crossfeed,'CLOSED');assert.equal(f.get().fuel.system.valves.crossfeed.lamp,'BRIGHT_BLUE');assert.equal(x.get(),true);
});
test('unknown baseline, incorrect owner, or unrelated tank leak cannot masquerade as confirmed',()=>{
 const f=fixture();f.raw['fuel.main1FwdPump'].switchOn=false;const p=api.capability(f.w,P);assert.equal(p.get(),undefined);assert.deepEqual(p.set(),{accepted:false});assert.equal(f.calls.length,0);assert.equal(api.capability(null,P).kind,'OWNER_NOT_READY');assert.equal(api.capability(f.w,'qrh06-fuel-leak-engine').kind,'INSTRUCTOR_ONLY');assert.equal(api.capability(f.w,'qrh06-minimum-fuel-operation'),null);
});
