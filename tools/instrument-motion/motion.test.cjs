'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const tape=require('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js');
test('10 Hz CAS samples become intermediate frames without overshoot or invented values',()=>{
 const t=tape.createDisplayTrack();
 assert.equal(t.update(198,0).value,198);
 assert.equal(t.update(200,100).value,198);
 const marks=Array.from({length:7},(_,i)=>t.sample(100+i*100/6).value);
 assert.equal(marks[0],198);assert.equal(marks.at(-1),200);
 for(let i=1;i<marks.length;i++)assert.ok(marks[i]>marks[i-1]);
 assert.equal(tape.drumFrames(t.sample(175).value)[0].phase,.5);
 assert.equal(t.update(197.5,200).value,200);
 assert.equal(t.sample(250).value,198.75);
 assert.deepEqual(t.sample(300),{value:197.5,moving:false});
});
test('retargeting mid-flight starts from visible pose; pause, restoration and missing data snap',()=>{
 const t=tape.createDisplayTrack();
 t.update(100,0);t.update(102,100);
 assert.equal(t.sample(150).value,101);
 assert.equal(t.update(99,150).value,101);
 assert.equal(t.sample(175).value,100);
 assert.equal(t.update(99,200,{snap:true}).moving,false);
 assert.equal(t.update(400,220).value,400);
 assert.equal(t.update(null,221).value,null);
 assert.equal(t.update(114,240).value,114);
 assert.equal(t.update(116,850).value,116);
 t.reset();assert.equal(t.update(120,900).value,120);
});
test('the authoritative ADC view and V1 crossing are not interpolated',()=>{
 const engine=require('../../engine/efis/classic-speed-tape-engine-v1.js');
 let now=0,paint=0;
 const root={document:{addEventListener(){}},performance:{now:()=>now},addEventListener(){},
  B737ClassicSpeedTapeEngineV1:engine,
  B737UnifiedEADIStage1:{registerLayer:()=>()=>{},requestPaint:()=>paint++}};
 assert.equal(tape.bind(root),true);
 tape.observe('CAPT',{type:'FMC_TAKEOFF_REFERENCE',v1Kt:138});
 tape.observe('CAPT',{type:'ADC',valid:true,casKt:137,timeMs:1});
 tape.observe('FO',{type:'ADC',valid:true,casKt:148,timeMs:1});
 assert.equal(tape.getRenderView('CAPT').casKt,137);
 assert.equal(tape.getRenderView('FO').casKt,148);
 now=100;
 tape.observe('CAPT',{type:'ADC',valid:true,casKt:139,timeMs:101});
 assert.equal(tape.getView('CAPT').casKt,139);
 const v=tape.getRenderView('CAPT');assert.equal(v.casKt,137);
 assert.deepEqual(v.marks,tape.getView('CAPT').marks);
 now=150;assert.equal(tape.getRenderView('CAPT').casKt,138);
 assert.equal(tape.getRenderView('FO').casKt,148);
 tape.observe('CAPT',{type:'ADC',valid:false});
 assert.equal(tape.getRenderView('CAPT').casKt,null);
 assert.ok(paint>0);
});
