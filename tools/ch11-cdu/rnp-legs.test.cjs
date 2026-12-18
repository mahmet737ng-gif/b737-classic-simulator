'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {formatAccuracy,enterAccuracy}=require('./rnp-legs.cjs');
const fmc=require('../../engine/integration/avionics-fmc-computer-v1.js');
test('manual RNP overrides default and DELETE restores it without altering ANP',()=>{
 const state={active:{},scratch:'.30',fmcPageInputs:{navigationAccuracy:{rnpNm:1,anpNm:.09}}};
 const core={addMessage:(state,msg)=>state.message=msg};
 assert.equal(formatAccuracy(state),'1.00/0.09NM');
 assert.equal(enterAccuracy(state,core),true);
 assert.equal(state.active.RNP_MANUAL_NM,'0.30');
 assert.equal(formatAccuracy(state),'0.30/0.09NM');
 state.scratch='0';enterAccuracy(state,core);
 assert.equal(state.message,'INVALID ENTRY');
 assert.equal(state.active.RNP_MANUAL_NM,'0.30');
 state.scratch='DELETE';enterAccuracy(state,core);
 assert(!Object.hasOwn(state.active,'RNP_MANUAL_NM'));
 assert.equal(formatAccuracy(state),'1.00/0.09NM');
});
test('only healthy, explicitly accurate position source can report ANP',()=>{
 const signals={
  'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},
  'aircraft.airground':{onGround:true},
  'navigation.gps1':{fixValid:true,lat:35,lon:51},
 };
 const project=()=>fmc.project({read:topic=>signals[topic]?
  {topic,quality:'VALID',origin:'TRAINING_SCENARIO',value:signals[topic]}:{topic,quality:'UNKNOWN',value:null}});
 assert.deepEqual(project().navigationAccuracy,{rnpNm:1,anpNm:null,rnpSource:'TRAINING_PHASE_DEFAULT',anpSource:null,status:'UNKNOWN'});
 signals['navigation.gps1'].anpNm=.11;
 assert.deepEqual(project().navigationAccuracy,{rnpNm:1,anpNm:.11,rnpSource:'TRAINING_PHASE_DEFAULT',anpSource:'navigation.gps1',status:'WITHIN_RNP'});
 signals['navigation.gps1'].fixValid=false;
 assert.equal(project().navigationAccuracy.anpNm,null);
 signals['electrical.fmcFeeds'].failed=true;
 assert.deepEqual(project().navigationAccuracy,{rnpNm:null,anpNm:null,status:'UNKNOWN'});
});
test('active training without estimated ANP shows a labeled sample only on LEGS',()=>{
 const signals={'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},'aircraft.airground':{onGround:true},
  'navigation.gps1':{fixValid:true,lat:35,lon:51}};
 const bus={read:topic=>signals[topic]?{topic,quality:'VALID',origin:'TRAINING_SCENARIO',value:signals[topic]}:{topic,quality:'UNKNOWN',value:null}};
 let active=true;
 const host={B737UnifiedFlightScenarioV1:{getDiagnostics:()=>({active}),getState:()=>({phase:'GROUND_READY'})}};
 function check(expect) {
  const previous=globalThis.B737UnifiedFlightScenarioV1;
  let snapshot;
  try {globalThis.B737UnifiedFlightScenarioV1=host.B737UnifiedFlightScenarioV1;snapshot=fmc.project(bus);}
  finally {if(previous===undefined)delete globalThis.B737UnifiedFlightScenarioV1;else globalThis.B737UnifiedFlightScenarioV1=previous;}
  const input={navigationAccuracy:snapshot.navigationAccuracy,anpSampleEligible:snapshot.anpSampleEligible};
  assert.equal(formatAccuracy({fmcPageInputs:input}),expect);
  return snapshot;
 }
 const sample=check('1.00/0.30NM SAMPLE');
 assert.equal(sample.navigationAccuracy.anpNm,null);
 assert.notEqual(sample.navigationAccuracy.status,'WITHIN_RNP');
 active=false;check('1.00/--.--NM');
 active=true;signals['navigation.gps1'].anpNm=.23;check('1.00/0.23NM');
 signals['navigation.gps1'].anpNm=null;check('1.00/--.--NM');
 delete signals['navigation.gps1'].anpNm;
 signals['navigation.gps1'].anpQuality='INVALID';check('1.00/--.--NM');
});
