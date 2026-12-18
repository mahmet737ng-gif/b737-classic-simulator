'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fmc=require('../avionics-fmc-computer-v1');
const guidance=require('../../afds/fmc-training-guidance-v1');
const predictor=require('../../fmc/trajectory-predictor-v1');
require('../../fmc/trajectory-performance-v2');
globalThis.B737AircraftProfileStore={get:()=>({aircraftModel:'737-500',engineVariant:'20K'})};

const origin='OIII',dest='OIMM';
const source={origin,destination:dest,connected:true};
function session(degrees,{rev=1,active={},evidence=true}={}){
 return {routeActivated:true,routeRevision:rev,active:{ORIGIN:origin,DEST:dest,TO1:'TEST1',ZFW:'43.0',RESERVES:'2.0',CI:'40',CRZ_ALT:'FL310',...active},activeNavFixEvidence:{
  ORIGIN:{lat:35,lon:51,elevationFt:3962},
  ...(evidence?{TO1:{ident:'TEST1',lat:35,lon:51+degrees/2}}:{}),
  DEST:{lat:35,lon:51+degrees,elevationFt:3263}
 }};
}
const c={power:true,positionValid:false,preflight:true,engines:2,fuelKg:6000,utcMs:Date.now()};
const run=(s,x={},trainer=guidance.create())=>trainer.evaluate(s,source,null,null,{...c,...x});

test('FCOM 11.32.5 compares raw kg: strict reserve and 900kg, independent and prioritized',()=>{
 for(const [remaining,reserves,warnings] of [
  [2000,2000,[]],[1999.99,2000,['USING RSV FUEL']],[900,2000,['USING RSV FUEL']],
  [899.99,2000,['INSUFFICIENT FUEL','USING RSV FUEL']],[840,null,['INSUFFICIENT FUEL']],
  [840,800,['INSUFFICIENT FUEL']],[NaN,2000,[]]
 ])assert.deepEqual(predictor.fuelWarnings(remaining,reserves),warnings);
});

test('EXEC preflight calculates from departure without IRS alignment or moving aircraft',()=>{
 const t=guidance.create(), short=run(session(7),{},t), middle=run(session(19,{rev:2}),{},t), long=run(session(24,{rev:3}),{},t);
 for(const g of [short,middle,long]){
  assert.equal(g.reason,'GROUND_ADVISORY_ONLY');
  assert.equal(g.fmcTrackValid,false);
  assert.equal(g.fmcVerticalValid,false);
  assert.equal(g.performance.complete,true);
  assert.equal(g.performance.performanceData.source,'FCOM_737-500/20000');
  for(const phase of ['CLIMB','CRUISE','DESCENT'])assert.ok(g.performance.profile.some(p=>p.phase===phase));
  assert.equal(g.performance.remainingFuelRawKg,6000-g.performance.requiredFuelKg);
 }
 assert.ok(short.performance.requiredFuelKg<4000);
 assert.ok(middle.performance.requiredFuelKg>4000&&middle.performance.requiredFuelKg<5100);
 assert.ok(long.performance.requiredFuelKg>5100);
 assert.deepEqual(short.performance.reserveWarnings,[]);
 assert.deepEqual(middle.performance.reserveWarnings,['USING RSV FUEL']);
 assert.deepEqual(long.performance.reserveWarnings,['INSUFFICIENT FUEL','USING RSV FUEL']);
});

test('forecast responds to wind, CI, filed altitude, live fuel and executed changes, not MOD',()=>{
 const t=guidance.create(),s=session(12),normal=run(s,{},t).performance,
  modified=run({...s,pending:{CRZ_ALT:'FL230',CI:'180'}},{},t).performance;
 assert.equal(modified.requiredFuelKg,normal.requiredFuelKg);
 const exec=run(session(12,{rev:2,active:{CRZ_ALT:'FL230',CI:'180',CRZ_WIND:'090/55'}}),{},t).performance;
 assert.equal(exec.crz,23000);assert.equal(exec.ci,180);
 assert.notEqual(exec.requiredFuelKg,normal.requiredFuelKg);
 assert.ok(exec.requiredFuelKg>run(session(12,{rev:3,active:{CRZ_ALT:'FL230',CI:'180',CRZ_WIND:'270/55'}}),{},t).performance.requiredFuelKg);
 assert.notEqual(run(session(12,{rev:4,active:{CI:'180'}}),{},t).performance.requiredFuelKg,normal.requiredFuelKg);
 assert.notEqual(run(s,{fuelKg:5000},t).performance.remainingFuelRawKg,normal.remainingFuelRawKg);
 assert.equal(run({...s,routeActivated:false},{},t).performance,undefined);
 assert.equal(run(s,{fuelKg:null},t).performance,undefined);
 assert.notEqual(run(session(12,{rev:6,evidence:false}),{},t).performance?.complete,true);
 const noReserve=run(session(24,{rev:5,active:{RESERVES:''}}),{},t).performance;
 assert.ok(noReserve.requiredFuelKg>5100);
 assert.deepEqual(noReserve.reserveWarnings,['INSUFFICIENT FUEL']);
});

test('central FMC projects current preflight warning and destination fuel to both CDU seats',()=>{
 const s=session(19),g=run(s),key=fmc.planKey(s);
 const map={'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},'crew.flightplan':{active:true,origin,dest,routeRevision:1,planKey:key},'fuel.quantity':{totalKg:6000},'aircraft.airground':{onGround:true},'fmc.guidance':{...g,observedAtMs:Date.now()}};
 const network={read:topic=>({topic,quality:map[topic]?'VALID':'UNKNOWN',value:map[topic],origin:'TRAINING_SCENARIO'})};
 globalThis.B737UnifiedFmc={snapshot:()=>s};
 const signal={quality:'VALID',value:fmc.project(network)};
 for(const seat of ['CAPT','FO']){
  const p=fmc.pageInputs(signal,{...s,seat});
  assert.deepEqual(p.alerts,['USING RSV FUEL']);
  assert.equal(p.predictions.tripFuelKg,g.performance.requiredFuelKg);
  assert.equal(p.predictions.fuelAtDestinationKg,g.performance.remainingFuelRawKg);
  assert.equal(p.guidance.canCommandAircraft,false);
 }
 assert.deepEqual(fmc.pageInputs(signal,{...s,active:{...s.active,CI:'41'}}).alerts,[]);
 map['fmc.guidance'].observedAtMs-=3000;
 assert.deepEqual(fmc.pageInputs({quality:'VALID',value:fmc.project(network)},s).alerts,[]);
 delete globalThis.B737UnifiedFmc;
});

test('actual CDU telemetry presents each queued forecast warning on the scratchpad without overwriting entry',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const js=fs.readFileSync(path.join(__dirname,'../../../panel-mosaic-lab/cockpit/cdu-fmc-telemetry-v1.js'),'utf8');
 for(const seat of ['CAPT','FO']){
  const s=session(24),g=run(s),key=fmc.planKey(s);
  const fixture={'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},'crew.flightplan':{active:true,origin,dest,routeRevision:1,planKey:key},'fuel.quantity':{totalKg:6000},'aircraft.airground':{onGround:true},'fmc.guidance':{...g,observedAtMs:Date.now()}};
  const signal=topic=>({topic,quality:fixture[topic]?'VALID':'UNKNOWN',value:fixture[topic],origin:'TRAINING_SCENARIO'});
  globalThis.B737UnifiedFmc={snapshot:()=>s};
  let projection=fmc.project({read:signal});
  delete globalThis.B737UnifiedFmc;
  const frames=[],listeners=[],subs={},renders=[];
  const loc={origin:'https://test.invalid',search:'?seat='+seat},state={...s,seat,page:'PROG',scratch:'240',message:''};
  const parent={B737AvionicsFmcComputerV1:fmc,B737UnifiedFmc:{snapshot:()=>s},postMessage(){},
   B737UnifiedAvionicsNetworkV1:{getSignal:k=>k==='fmc.computed'?{quality:'VALID',value:projection}:signal(k),subscribe:(t,cb)=>(subs[t]=cb,()=>{})}};
  const window={addEventListener:(type,fn)=>{if(type==='message')listeners.push(fn);}};
  const context={window,parent,state,location:loc,URLSearchParams,update:()=>renders.push(state.message),core:{lights:()=>({})},
   document:{documentElement:{dataset:{}},addEventListener(){},getElementById:()=>null},performance:{now:()=>2000},
   setInterval:()=>1,setTimeout:()=>1,requestAnimationFrame:fn=>(frames.push(fn),frames.length)};
  vm.runInNewContext(js,context);
  listeners.forEach(fn=>fn({source:parent,origin:loc.origin,data:{type:'b737:fmc-cdu-power',seat,feed:'PRESENT'}}));
  const tick=()=>{subs['fmc.computed']();while(frames.length)frames.shift()();};
  tick();assert.equal(state.scratch,'240');assert.equal(state.message,'');
  state.scratch='';tick();assert.equal(state.message,'INSUFFICIENT FUEL');
  state.message='';tick();assert.equal(state.message,'USING RSV FUEL');
  state.message='';tick();assert.equal(state.message,'');
  const owned=g.performance.requiredFuelKg;
  assert.ok(owned>5100);assert.ok(renders.includes('USING RSV FUEL'));
  projection={...projection,alerts:[]};tick();
  projection={...projection,alerts:['USING RSV FUEL']};tick();assert.equal(state.message,'USING RSV FUEL');
  projection={...projection,alerts:[]};tick();assert.equal(state.message,'');
 }
});
