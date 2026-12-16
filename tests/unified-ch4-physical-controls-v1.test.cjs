'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
const html=read('panel-mosaic-lab/cockpit/index.html');
for(const part of [
 'classic-toga-ch4-v1.js','toga-unified-ch4-v1.js',
 'lvlchg-thrust-servo-ch4-v1.js','manual-n1-live-v1.js',
 'fuel-used-physical-ch7-v1.js','mcp-afds-bridge-v1.js',
 'engine-indication-live-v2.js'])assert.ok(html.includes(part),'Missing live '+part);
const png=fs.readFileSync(__dirname+'/../panel-mosaic-lab/cockpit/assets/manual-n1-raster-20261119.png');
assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Manual N1 physical control must be PNG');
assert.ok(read('panel-mosaic-lab/cockpit/throttle-levers.js').includes('b737:toga-request'));
assert.ok(read('panel-mosaic-lab/cockpit/fuel-used-physical-ch7-v1.js').includes('pointercancel'));
assert.ok(read('panel-mosaic-lab/cockpit/smiths-fuel-quantity-v1.js').includes('Math.floor(Math.max(0, raw) / 20) * 20'));
const fuelReset=read('panel-mosaic-lab/cockpit/engine-indication-live-v2.js');
assert.ok(fuelReset.includes('fuelResetDueAt=now+1500')&&fuelReset.includes('fuelResetZeroUntil=now+4500'),'owner-approved 1.5s hold and 3s roll to zero');
assert.ok(read('panel-mosaic-lab/cockpit/manual-n1-live-v1.js').includes('atInfluenced:false'));
// The previous independent LVL CHG servo is now a read-only status adapter.
const Servo=require('../engine/afds/autothrottle-speed-servo-v1.js');
let m={power:true,controls:{atArm:true},modes:{vertical:'LVL_CHG',thrust:'RETARD'}};
let state={reason:'AT_DESCENT',commands:[{engine:'engine1',throttle:0}]};
let commands=0,intervals=0;
const win={
 document:{readyState:'loading',getElementById:()=>null,addEventListener:()=>{}},
 addEventListener:()=>{},setInterval:()=>{intervals++;},
 B737McpAFDSBridgeV1:{getOutput:()=>m},
 B737UnifiedAutothrottleV1:{getState:()=>state},
 B737ISNCockpitV1:{levelChangeThrottleCommand:()=>{commands++;}}
};
vm.runInNewContext(read('panel-mosaic-lab/cockpit/lvlchg-thrust-servo-ch4-v1.js'),{window:win,console});
const view=win.B737LevelChangeThrustCh4V1;
view.tickForTest();
assert.equal(view.getState().reason,'AT_DESCENT');
assert.equal(view.getState().commands.length,1);
assert.equal(commands,0,'Read-only compatibility adapter must never actuate engines');
assert.equal(intervals,0,'No second throttle servo interval');
const limits={B737ManualN1LiveV1:{getState:()=>({1:{automaticSource:'FMC',automaticPct:88,targetPct:95,pulled:true}})}};
assert.equal(Servo.resolveN1Limit(limits,'CLB','engine1').pct,88,'Manual N1 bug must not influence A/T');
// Exercise the actual unified A/T bridge; it is now the sole LVL CHG servo.
{
 let clock=1000,tick,requests=[];
 const engines={engine1:{running:true,n1Percent:80,throttle:.55},engine2:{running:true,n1Percent:80,throttle:.57}};
 const live={power:true,controls:{atArm:true},modes:{vertical:'LVL_CHG',thrust:'RETARD'},values:{speed:240},speedDisplayMode:'IAS'};
 const w={document:{readyState:'complete',getElementById:()=>null,dispatchEvent(){},addEventListener(){}},
  B737AutothrottleSpeedServoV1:Servo,B737McpAFDSBridgeV1:{getOutput:()=>live},
  B737ManualN1LiveV1:{getState:()=>({1:{automaticSource:'FMC',automaticPct:88,targetPct:95},2:{automaticSource:'FMC',automaticPct:89}})},
  B737UnifiedFlightScenarioV1:{getState:()=>({airborne:true,iasKt:240,altitudeFt:10000,vsFpm:-1000}),getDiagnostics:()=>({active:true})},
  B737ISNCockpitV1:{getPropulsionSnapshot:()=>({engines}),levelChangeThrottleCommand:r=>{requests.push(r);return {accepted:true};}},
  addEventListener(){},dispatchEvent(){},setInterval:fn=>{tick=fn;}
 };
 vm.runInNewContext(read('panel-mosaic-lab/cockpit/autothrottle-unified-v1.js'),{window:w,CustomEvent:function(){},performance:{now:()=>clock},console});
 tick();assert.equal(requests.length,2);assert.ok(requests.every(x=>x.phase==='DESCENT'&&x.value===0));
 requests=[];live.modes.thrust='N1';clock+=200;tick();
 assert.equal(requests.length,2);assert.ok(requests.every(x=>x.value>.5&&x.value<.65&&x.phase==='CLIMB'));
 requests=[];live.togaActive=true;clock+=200;tick();assert.equal(requests.length,0,'TOGA exclusively owns the thrust lease');
}
// Regression: both RUNNING engines must accept TO/GA thrust before the
// command is considered accepted. An ECU rejection must be retried without creating a
// second engine plant or overriding THR HLD after 84 kt.
{
 const Toga=require('../engine/afds/classic-toga-ch4-v1.js');
 const MCP=require('../engine/afds/mcp-mode-core-v1.js');
 let mcp=MCP.initialState();mcp.electrical.mcpPower=true;mcp.autoThrottleArm=true;mcp.fd={left:true,right:true};mcp.values.speed=140;
 const send=(type,extra={})=>{mcp=MCP.transition(mcp,{type,confirmed:true,source:'SIMULATED_FCC',...extra});return MCP.output(mcp);};
 let clock=1000,togaTick,secondEngineReady=false;
 const attempts={engine1:0,engine2:0},listeners={};
 const flight={phase:'GROUND_READY',airborne:false,iasKt:0,radioAltitudeFt:0,trueHeadingDeg:270};
 const coreWin={
  B737ClassicTogaCH4V1:Toga, B737AutothrottleSpeedServoV1:Servo,
  document:{getElementById:()=>null,dispatchEvent(){}},
  B737AircraftProfileStore:{get:()=>({aircraftModel:'737-300'})},
  B737UnifiedFlightScenarioV1:{
   getState:()=>flight,getDiagnostics:()=>({active:true}),
   command:({type})=>{assert.equal(type,'TAKEOFF_ROLL');flight.phase='TAKEOFF_ROLL';return flight;}
  },
  B737McpAFDSBridgeV1:{getOutput:()=>MCP.output(mcp),
   beginToga:(dualApGA,singleEngine,phase)=>send('TOGA_ENGAGED',{dualApGA,singleEngine,phase}),
   updateTogaStatus:sample=>send('TOGA_STATUS',sample),releaseToga:()=>send('TOGA_RELEASE')},
  B737ISNCockpitV1:{
   getStartState:()=>({phase:{engine1:'RUNNING',engine2:'RUNNING'}}),
   getPropulsionSnapshot:()=>({engines:{
    engine1:{running:true,n1Percent:22,throttle:0},
    engine2:{running:true,n1Percent:22,throttle:0}}}),
   togaThrottleCommand:({engine,value})=>{
    assert.ok(value>0&&value<=1);attempts[engine]++;
    return engine==='engine2'&&!secondEngineReady?
     {accepted:false,reason:'TEST_ECU_REJECT'}:{accepted:true};
   }
  },
  addEventListener:(type,handler)=>{(listeners[type]??=[]).push(handler);},
  dispatchEvent:(e)=>{for(const fn of listeners[e.type]??[])fn(e);},
  setInterval:(fn)=>{togaTick=fn;},console:{warn(){}}
 };
 class TestEvent{constructor(type,options={}){this.type=type;this.detail=options.detail;}}
 vm.runInNewContext(read('panel-mosaic-lab/cockpit/toga-unified-ch4-v1.js'),
  {window:coreWin,CustomEvent:TestEvent,performance:{now:()=>clock},console});
 const api=coreWin.B737UnifiedTOGACh4V1;
 assert.equal(api.press('TEST').phase,'TO');
 assert.equal(flight.phase,'TAKEOFF_ROLL');
 assert.equal(attempts.engine1,1);
 assert.equal(attempts.engine2,1);
 assert.match(api.getDiagnostics().thrustFeedback,/TEST_ECU_REJECT/);
 secondEngineReady=true;clock+=150;togaTick();
 assert.equal(attempts.engine2,2,'the rejected running engine must be retried');
 assert.equal(attempts.engine1,2,'same shared ECU owner receives idempotent retry');
 assert.match(api.getDiagnostics().thrustFeedback,/APPLIED_TO_1_2/);
 clock+=150;togaTick();
 assert.equal(attempts.engine2,3,'N1 feedback servo continues tracking until THR HLD');
 flight.iasKt=90;clock+=150;togaTick();
 assert.equal(api.getState().atMode,'THR HLD');
 assert.equal(attempts.engine2,3,'THR HLD must prohibit new thrust-servo commands');
}
console.log('PASS Unified CH4 physical controls: PNG, T/O G/A, both fuel used switches, 20kg Smiths and source-gated LVL CHG live servo');
