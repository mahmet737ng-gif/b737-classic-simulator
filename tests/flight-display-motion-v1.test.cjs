'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Motion=require('../engine/instruments/flight-display-motion-v1.js');
const Flight=require('../engine/flight/flight-scenario-core-v1.js');
const sample=()=>Flight.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
 altitudeFt:5000,speedKt:200,vsFpm:0,headingDeg:359,bankDeg:0});
test('initial scenario snaps to real display measurement, no 0-to-5000 climb animation',()=>{
 const f=sample(),x=Motion.stepFrame(null,f,0);
 assert.equal(x.altitudeFt,5000);assert.equal(x.iasKt,200);
 assert.equal(x.trueHeadingDeg,359);
});
test('presented IAS altitude VS pitch and roll interpolate without instantaneous display jump',()=>{
 const f=sample(),p=Motion.stepFrame(null,f,0),q=Motion.stepFrame(p,{
  ...f,revision:f.revision+1,elapsedSec:f.elapsedSec+.1,iasKt:250,
  altitudeFt:6000,vsFpm:3500,pitchDeg:10,bankDeg:25},.033);
 for(const [field,limit] of [['iasKt',18],['altitudeFt',200],['vsFpm',650],
 ['pitchDeg',3.4],['bankDeg',6]]){
  assert.ok(Math.abs(q[field]-p[field])<=limit*.033+1e-7,
   field+' broke rate limit: '+q[field]+' -> '+p[field]);
 }
 assert.ok(q.altitudeFt>p.altitudeFt&&q.altitudeFt<6000);
 assert.ok(q.iasKt>p.iasKt&&q.iasKt<250);
});
test('heading presentation follows 359-to-000 shortest circular path',()=>{
 const p=Motion.stepFrame(null,sample(),0);
 const q=Motion.stepFrame(p,{...sample(),revision:2,elapsedSec:.1,trueHeadingDeg:1},.04);
 assert.ok(q.trueHeadingDeg>359||q.trueHeadingDeg<2);
 assert.ok(Math.min(q.trueHeadingDeg,360-q.trueHeadingDeg)<2);
});
test('changing to a new scenario origin resets smoothing rather than drifting from previous airport',()=>{
 const f=sample(),p=Motion.stepFrame(null,f,0);
 const q=Motion.stepFrame(p,{...f,icao:'OISS',revision:1,elapsedSec:0,
  altitudeFt:12000,iasKt:230},.035);
 assert.equal(q.altitudeFt,12000);assert.equal(q.iasKt,230);
});
test('same-airport new scenario generation snaps photo instruments to initial IAS and altitude',()=>{
 const first=sample(),p=Motion.stepFrame(null,first,0);
 const next={...first,scenarioGeneration:first.scenarioGeneration+1,revision:1,elapsedSec:0,
  altitudeFt:12000,iasKt:145};
 const q=Motion.stepFrame(p,next,.033);
 assert.equal(q.altitudeFt,12000);assert.equal(q.iasKt,145);
});
test('source invalidity cannot be filled with synthetic airspeed',()=>{
 assert.equal(Motion.stepFrame(null,{schema:'INVALID',iasKt:200},.05),null);
 assert.equal(Motion.stepValue(200,null,.05),200);
});

test('same-airport generation reset snaps immediately when display delta is zero',()=>{
 const first=sample(),prior=Motion.stepFrame(null,first,0);
 const next={...first,scenarioGeneration:first.scenarioGeneration+1,revision:1,
  elapsedSec:0,altitudeFt:14000,iasKt:155};
 const presented=Motion.stepFrame(prior,next,0);
 assert.equal(presented.altitudeFt,14000);assert.equal(presented.iasKt,155);
});


test('paused same-airport scenario load publishes a fresh presentation frame',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,
  '../panel-mosaic-lab/cockpit/flight-display-motion-unified-v1.js'),'utf8');
 const listeners={},queue=[],events=[];
 let raw=null,paused=true;
 class TestCustomEvent{constructor(type,options){this.type=type;this.detail=options?.detail;}}
 const win={
  document:{hidden:false},
  B737FlightDisplayMotionV1:Motion,
  B737UnifiedFlightScenarioV1:{
   getDiagnostics:()=>({active:raw!==null,paused}),
   getState:()=>raw
  },
  addEventListener:(name,fn)=>{listeners[name]=fn;},
  requestAnimationFrame:fn=>queue.push(fn),
  dispatchEvent:event=>events.push(event),
  console
 };
 vm.runInNewContext(source,{window:win,CustomEvent:TestCustomEvent,console});
 const publish=state=>{
  raw=state;
  listeners['b737:flight-scenario-state']();
  assert.equal(queue.length,1,'scenario event schedules one presentation tick');
  queue.shift()(100);
 };
 const first=sample();
 publish(first);
 let frames=events.filter(e=>e.type==='b737:flight-presentation-frame');
 assert.equal(frames.length,1);
 assert.equal(frames[0].detail.frame.altitudeFt,5000);
 assert.equal(frames[0].detail.frame.iasKt,200);
 const next=Flight.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:14000,speedKt:155,vsFpm:0,headingDeg:359});
 publish(next);
 frames=events.filter(e=>e.type==='b737:flight-presentation-frame');
 assert.equal(frames.length,2,'paused handover publishes the new generation immediately');
 assert.equal(frames[1].detail.frame.scenarioGeneration,next.scenarioGeneration);
 assert.equal(frames[1].detail.frame.altitudeFt,14000);
 assert.equal(frames[1].detail.frame.iasKt,155);
 assert.equal(queue.length,0,'paused scenario does not start a continuous animation loop');
});
