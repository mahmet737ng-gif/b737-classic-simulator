'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const engine=require('../engine/efis/classic-speed-tape-engine-v1.js');
const tape=require('../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const cue=(s,patch={})=>engine.transition(s,{type:'TRAINING_MANEUVER_CUES',
 source:engine.TRAINING_CUE_SOURCE,active:true,airborne:true,massKg:55000,
 flapsPosition:15,retractionPhase:true,spoilerFraction:0,...patch});
const adc=s=>engine.transition(s,{type:'ADC',valid:true,casKt:196,timeMs:10});
test('approved 55 t calibration, actual flap travel and independent clean cue',()=>{
 let s=adc(engine.initialState());
 for(const [flapsPosition,target,value] of [[40,5,175],[5.01,5,175],[5,1,195],
  [2,1,195],[1,0,220],[.01,0,220]]){
  s=cue(s,{flapsPosition});const v=engine.view(s);
  assert.equal(v.maneuverTargetFlap,target);near(v.marks.retractKt,value);
  assert.equal(v.marks.flapsUpKt,null);
 }
 s=cue(s,{flapsPosition:0,massKg:65000,spoilerFraction:1});
 const v=engine.view(s);near(v.marks.flapsUpKt,220*Math.sqrt(65/55));
 assert.equal(v.marks.retractKt,null);assert.equal(v.maneuverCueSource,engine.TRAINING_CUE_SOURCE);
 assert.equal(v.speedProtection.minimumKt,null);
});
test('F phase gate, invalid data, spoiler allowance and confirmed limit priority',()=>{
 const s=adc(engine.initialState());
 near(engine.view(cue(s,{massKg:45000,spoilerFraction:.5})).marks.retractKt,175*Math.sqrt(45/55)+2);
 assert.equal(engine.view(cue(s,{retractionPhase:false})).marks.retractKt,null);
 assert.equal(engine.view(cue(s,{airborne:false,flapsPosition:0})).marks.flapsUpKt,null);
 assert.equal(engine.view(cue(engine.initialState())).marks.retractKt,null);
 assert.throws(()=>cue(s,{massKg:NaN}),/INVALID_TRAINING_CUE_MASS/);
 let v=cue(s);
 v=engine.transition(v,{type:'CONFIG',flapsPosition:15,inFlight:true,phase:'TAKEOFF'});
 v=engine.transition(v,{type:'LIMITS',valid:true,flapRetractionKt:182});
 assert.equal(engine.view(v).marks.retractKt,182);
 assert.equal(engine.view(v).maneuverCueSource,null);
});
test('cockpit adapter routes live mass, flap, go-around and speedbrake to both tapes',()=>{
 const root=new EventTarget(),doc=new EventTarget();root.document=doc;
 const dispatch=(where,type,detail)=>where.dispatchEvent(new CustomEvent(type,{detail}));
 root.B737ClassicSpeedTapeEngineV1=engine;
 const layers={};root.B737UnifiedEADIStage1={registerLayer(seat,_name,draw){layers[seat]=draw;},requestPaint(){}};
 const brake={get:()=>0,stops:[{key:'ARMED',t:.1},{key:'FLIGHT_DETENT',t:.6}]};root.B737SpeedbrakeLever=brake;
 let scenario={phase:'INITIAL_CLIMB',airborne:true,massKg:55000,flapActual:5};
 let toga=null;
 root.B737UnifiedFlightScenarioV1={getDiagnostics:()=>({active:!!scenario}),getState:()=>scenario};
 root.B737UnifiedTOGACh4V1={getState:()=>toga};
 root.B737UnifiedAvionicsNetworkV1={getSignal:()=>null};
 assert.ok(tape.bind(root));
 for(const seat of ['CAPT','FO'])tape.observe(seat,{type:'TRAINING_CAS',origin:'TRAINING_SCENARIO',casKt:198,timeMs:1});
 const both=(f,dot)=>{for(const seat of ['CAPT','FO']){const m=tape.getView(seat).marks;
  assert.equal(m.retractKt,f);assert.equal(m.flapsUpKt,dot);}};
 both(195,null);
 scenario={...scenario,flapActual:.1};dispatch(root,'b737:flight-scenario-state',scenario);both(220,null);
 scenario={...scenario,flapActual:0};dispatch(root,'b737:flight-scenario-state',scenario);both(null,220);
 scenario={...scenario,flapActual:5};dispatch(root,'b737:flight-scenario-state',scenario);both(null,null);
 scenario={...scenario,flapActual:0};dispatch(root,'b737:flight-scenario-state',scenario);
 const circles=[],labels=[];
 const ctx=new Proxy({}, {get:(o,k)=>k in o?o[k]:(...a)=>{
  if(k==='arc')circles.push(a);if(k==='fillText')labels.push(a[0]);},set:(o,k,v)=>(o[k]=v,true)});
 layers.CAPT(ctx);layers.FO(ctx);assert.equal(circles.filter(a=>a[2]===10).length,2);
 scenario={...scenario,phase:'FINAL_APPROACH',flapActual:15};dispatch(root,'b737:flight-scenario-state',scenario);both(null,null);
 toga={phase:'GA',targetSpeedKt:160};dispatch(root,'b737:toga-mode',toga);both(175,null);
 layers.CAPT(ctx);layers.FO(ctx);assert.equal(labels.filter(x=>x==='F').length,2);
 brake.get=()=>.6;dispatch(doc,'b737:speedbrake-position',{});both(179,null);
 scenario=null;dispatch(root,'b737:flight-scenario-stopped',{});both(null,null);
});
