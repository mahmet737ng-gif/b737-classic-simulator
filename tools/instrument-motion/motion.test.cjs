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
test('the qualified 10 Hz scenario pose moves glass between its 300 ms ADC samples',()=>{
 delete require.cache[require.resolve('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js')];
 const liveTape=require('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js');
 const engine=require('../../engine/efis/classic-speed-tape-engine-v1.js');
 let now=0,scene={schema:'B737_FLIGHT_SCENARIO_STATE_V1',paused:false,iasKt:197.8};
 const root={document:{addEventListener(){}},performance:{now:()=>now},addEventListener(){},
  B737UnifiedFlightScenarioV1:{getDisplayState:()=>scene},
  B737ClassicSpeedTapeEngineV1:engine,
  B737UnifiedEADIStage1:{registerLayer:()=>()=>{}}};
 liveTape.bind(root);
 const epoch=Date.now();
 const record=(casKt,source='FLIGHT_SCENARIO_V1_TRAINING')=>({quality:'VALID',
  origin:'SIMULATOR_TELEMETRY',receivedAtMs:epoch,value:{source,casKt}});
 liveTape.observeAdc('CAPT',record(197.8));
 liveTape.observeAdc('FO',record(170,'EXTERNAL_ADC2'));
 assert.equal(liveTape.getRenderView('CAPT').casKt,197.8);
 assert.equal(liveTape.getRenderView('FO').casKt,170);
 now=100;scene={...scene,iasKt:198.8};
 assert.equal(liveTape.getRenderView('CAPT').casKt,197.8);
 now=150;assert.equal(liveTape.getRenderView('CAPT').casKt,198.3);
 now=200;scene={...scene,iasKt:199.8};
 assert.equal(liveTape.getRenderView('CAPT').casKt,198.8);
 now=250;assert.equal(liveTape.getRenderView('CAPT').casKt,199.3);
 now=300;assert.equal(liveTape.getRenderView('CAPT').casKt,199.8,'settled at fast pose instead of jumping to old ADC');
 assert.equal(liveTape.getView('CAPT').casKt,197.8,'underlying ADC and its guards stay unchanged');
 assert.equal(liveTape.getRenderView('FO').casKt,170,'external FO receiver cannot read scenario IAS');
 assert.equal(liveTape.presentationCasSample(record(190),scene,epoch+1001),null);
 assert.equal(liveTape.presentationCasSample(record(182),scene,epoch),null);
 assert.equal(liveTape.presentationCasSample(record(198),{...scene,paused:true},epoch),null);
 assert.equal(liveTape.presentationCasSample({...record(198),quality:'INVALID'},scene,epoch),null);
 liveTape.observeAdc('CAPT',{quality:'INVALID'});
 assert.equal(liveTape.getRenderView('CAPT').casKt,null,'failed ADC cannot be backfilled by a valid scenario');
});
test('ADC-only tape interpolation follows the slower observation cadence without a 190ms plateau',()=>{
 const track=tape.createDisplayTrack({maxDurationMs:320});
 track.update(193,0);track.update(196,300);
 assert.equal(track.sample(450).value,194.5);
 assert.equal(track.sample(550).value,195.5);
 assert.equal(track.sample(600).value,196);
 assert.equal(track.update(199,600).value,196);
 assert.equal(track.sample(850).value,198.5);
});
test('a change after steady ADC speed rolls instead of snapping because unchanged samples keep cadence',()=>{
 const track=tape.createDisplayTrack({maxDurationMs:320});
 track.update(199,0,{sampleKey:0});
 for(let t=25;t<650;t+=25)
  track.update(199,t,{sampleKey:Math.floor(t/300)});
 assert.deepEqual(track.update(200,900,{sampleKey:3}),{value:199,moving:true});
 assert.equal(track.sample(1050).value,199.5);
 assert.equal(track.sample(1200).value,200);
});
test('expired stationary ADC reconnects without changing IAS or borrowing the other seat',()=>{
 delete require.cache[require.resolve('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js')];
 const live=require('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js');
 const engine=require('../../engine/efis/classic-speed-tape-engine-v1.js');
 const {createNetwork}=require('../../engine/runtime/avionics-data-network-v1.js');
 let now=Date.now()-4000;
 const bus=createNetwork({now:()=>now}),owner=bus.producer('ADC'),events=new Map(),layers={};
 const root={document:{addEventListener(){}},performance:{now:()=>now},B737ClassicSpeedTapeEngineV1:engine,
  B737UnifiedAvionicsNetworkV1:{getSignal:bus.read},addEventListener:(name,fn)=>events.set(name,fn),
  B737UnifiedEADIStage1:{registerLayer:(seat,_,fn)=>{layers[seat]=fn;return ()=>{};}}};
 for(const n of [1,2])bus.subscribe('airdata.adc'+n,rec=>events.get('b737:avionics-data')?.({detail:rec}),{replay:false});
 const publish=(n,cas,opts={})=>owner.publish('airdata.adc'+n,{casKt:cas,source:'FLIGHT_SCENARIO_V1_TRAINING',...opts},{origin:'SIMULATOR_TELEMETRY'});
 live.bind(root);
 publish(1,0);publish(2,144);
 assert.equal(live.getView('CAPT').casKt,0);
 assert.equal(live.getView('FO').casKt,144);
 now+=2250;
 assert.equal(bus.read('airdata.adc1').quality,'STALE');
 // Simulate the tape's timeout while no publisher is delivering changes.
 live.observeAdc('CAPT',bus.read('airdata.adc1'));
 assert.equal(live.getView('CAPT').casKt,null);
 const before=bus.getRevision();
 publish(1,0);
 assert.equal(bus.getRevision(),before+1,'STALE to VALID is an observation change, even when CAS is identical');
 assert.equal(live.getRenderView('CAPT').casKt,0);
 assert.equal(live.getRenderView('CAPT').lowSpeedDefault,true);
 assert.equal(live.getRenderView('FO').casKt,null,'do not recover FO from Captain ADC');
 now+=200;publish(1,0);
 assert.equal(bus.getRevision(),before+1,'healthy repeated packets still avoid wasting paints');
 publish(2,144);assert.equal(live.getRenderView('FO').casKt,144);
 publish(2,144,{powered:false});assert.equal(live.getRenderView('FO').casKt,null);
 assert.equal(live.getRenderView('FO').flags.SPD,true);
});
