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
