'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const fmc=require('../avionics-fmc-computer-v1');
const message='CHECK FMC FUEL QUANTITY';
function poweredNetwork(){
 const map=new Map([
  ['electrical.fmcFeeds',{FMC1:{feed:'PRESENT'}}],
  ['aircraft.airground',{onGround:false}],
  ['fuel.quantity',{totalKg:6000,source:'ATA28_QUANTITY_INDICATION_OWNER'}]
 ].map(([topic,value])=>[topic,{topic,quality:'VALID',origin:'TRAINING_SCENARIO',value}]));
 let stamp=0,last=null;const callbacks=new Map();
 const net={read:topic=>map.get(topic)??{topic,quality:'UNKNOWN',value:null},subscribe:(topic,fn)=>(callbacks.set(topic,fn),()=>callbacks.delete(topic)),
  producer:owner=>({publish:(topic,value)=>{assert.equal(owner,'FMC');assert.equal(topic,'fmc.computed');last={quality:'VALID',value};}})};
 const connected=fmc.connect(net,{monotonicNow:()=>stamp});
 function set(topic,value,quality='VALID'){map.set(topic,{topic,quality,origin:'TRAINING_SCENARIO',value});callbacks.get(topic)?.();}
 function fuel(kg,quality='VALID',source='ATA28_QUANTITY_INDICATION_OWNER'){set('fuel.quantity',{totalKg:kg,source},quality);}
 function tick(ms){stamp=ms;connected.refresh();return last;}
 return {net,fuel,tick,set,connected};
}
test('in-flight summed fuel decrease must strictly exceed 675 kg and persist 120 s',()=>{
 const exact=poweredNetwork();exact.tick(250);exact.fuel(5325);assert.deepEqual(exact.tick(130000).value.alerts,[]);
 const h=poweredNetwork();h.tick(250);h.fuel(5324.99);
 assert.deepEqual(h.tick(120249).value.alerts,[]);
 const record=h.tick(120250);
 assert.deepEqual(record.value.alerts,[message]);assert.deepEqual(fmc.pageInputs(record,{routeActivated:false}).alerts,[message]);
 // An active, unrelated fuel warning does not need an executed navigation route.
 assert.deepEqual(fmc.pageInputs({...record,value:{...record.value,alerts:[message,'INSUFFICIENT FUEL']}},{routeActivated:false}).alerts,[message]);
});
test('refuel, gradual consumption, transient rebound, stale/unverified measurement or FMC outage does not create a false warning',()=>{
 for(const bad of [
  h=>h.set('aircraft.airground',{onGround:true}),
  h=>h.fuel(5000,'STALE'),
  h=>h.fuel(5000,'VALID','ISN09_12_SIMULATED_TANKS_NOT_A_VERIFIED_FUEL_SUMMATION_UNIT'),
  h=>h.set('electrical.fmcFeeds',{FMC1:{feed:'ABSENT'},FMC2:{feed:'ABSENT'}}),
  h=>h.fuel(5900)
 ]){
  const h=poweredNetwork();h.tick(100);h.fuel(5100);h.tick(45000);bad(h);
  assert.deepEqual(h.tick(135000).value.alerts,[]);
 }
 const h=poweredNetwork();
 for(let i=1;i<=10;i++){h.tick(i*20000);h.fuel(6000-i*120);}
 assert.deepEqual(h.tick(340000).value.alerts,[]);
});
test('invalid, unverified, or malformed fuel quantity is not presented as valid',()=>{
 const h=poweredNetwork();
 for(const x of [undefined,NaN,null,-1,'6000']){
  h.fuel(x);const data=h.connected.getState();assert.equal(data.fuel.totalKg,null);assert.notEqual(data.fuel.quality,'VALID');
 }
 h.fuel(6000,'VALID','ISN09_12_SIMULATED_TANKS_NOT_A_VERIFIED_FUEL_SUMMATION_UNIT');
 assert.notEqual(h.connected.getState().fuel.quality,'VALID');
 h.fuel(0);assert.equal(h.connected.getState().fuel.totalKg,0);
});
test('native CAPT and FO CDU telemetry presents CHECK FMC FUEL QUANTITY without a route and without interrupting an entry',()=>{
 const js=fs.readFileSync(path.join(__dirname,'../../../panel-mosaic-lab/cockpit/cdu-fmc-telemetry-v1.js'),'utf8');
 for(const seat of ['CAPT','FO']){
  const h=poweredNetwork();h.tick(100);h.fuel(5100);const projection=h.tick(120100);
  const frames=[],listeners=[],subs={};
  const loc={origin:'https://test.invalid',search:'?seat='+seat},state={routeActivated:false,seat,page:'PROG',scratch:'240',message:''};
  const parent={B737AvionicsFmcComputerV1:fmc,postMessage(){},
   B737UnifiedAvionicsNetworkV1:{getSignal:k=>k==='fmc.computed'?projection:h.net.read(k),subscribe:(t,cb)=>(subs[t]=cb,()=>{})}};
  const window={addEventListener:(type,fn)=>{if(type==='message')listeners.push(fn);}};
  const context={window,parent,state,location:loc,URLSearchParams,update(){},core:{lights:()=>({})},
   document:{documentElement:{dataset:{}},addEventListener(){},getElementById:()=>null},performance:{now:()=>2000},
   setInterval:()=>1,setTimeout:()=>1,requestAnimationFrame:fn=>(frames.push(fn),frames.length)};
  vm.runInNewContext(js,context);
  listeners.forEach(fn=>fn({source:parent,origin:loc.origin,data:{type:'b737:fmc-cdu-power',seat,feed:'PRESENT'}}));
  const tick=()=>{subs['fmc.computed']();while(frames.length)frames.shift()();};
  tick();assert.equal(state.scratch,'240');assert.equal(state.message,'');
  state.scratch='';tick();assert.equal(state.message,message);
  assert.equal(window.B737CduFmcTelemetryV1.snapshot().alertingMessage,message);
  state.message='';tick();assert.equal(state.message,'');
 }
});
test('if an instructor flight is active the confirmation follows its elapsed flight time, not tab wall time; landing clears',()=>{
 let time=0;
 globalThis.B737UnifiedFlightScenarioV1={getDiagnostics:()=>({active:true}),getState:()=>({elapsedSec:time})};
 try{
  const h=poweredNetwork();time=5;h.tick(100);h.fuel(5000);
  assert.deepEqual(h.tick(200000).value.alerts,[]);
  time=124.999;assert.deepEqual(h.tick(200001).value.alerts,[]);
  time=125;assert.deepEqual(h.tick(200002).value.alerts,[message]);
  h.fuel(null,'INVALID');assert.deepEqual(h.tick(200003).value.alerts,[message]);
  h.set('aircraft.airground',{onGround:true});assert.deepEqual(h.tick(200004).value.alerts,[]);
 }finally{delete globalThis.B737UnifiedFlightScenarioV1;}
});
