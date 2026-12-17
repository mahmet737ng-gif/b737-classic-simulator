'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {project}=require('../avionics-fmc-computer-v1');
test('FMC publishes only fresh predictions from the matching EXECuted route',()=>{
 const map={'irs.left':{positionValid:true,lat:35,lon:51},'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},'crew.flightplan':{active:true,origin:'OIII',dest:'OIMM'},'mcp.state':{verticalMode:'VNAV',lateralMode:'LNAV'},'aircraft.airground':{onGround:false}};
 const network={read:topic=>({topic,quality:map[topic]?'VALID':'UNKNOWN',value:map[topic],origin:'TRAINING_SCENARIO'})};
 const live={observedAtMs:Date.now(),sequence:{origin:'OIII',dest:'OIMM',routeRevision:7},fmcTrackValid:true,fmcVerticalValid:true,vertical:{phase:'CLIMB'},performance:{origin:'OIII',dest:'OIMM',routeRevision:7,quality:'TRAINING_ESTIMATE',topOfDescentNm:100}};
 globalThis.B737UnifiedFmc={snapshot:()=>({routeActivated:true,routeRevision:7,active:{ORIGIN:'OIII',DEST:'OIMM'}})};
 globalThis.B737UnifiedFccFlightV1={getFmcGuidance:()=>live};
 try{
  let r=project(network);assert.equal(r.trainingPerformance.topOfDescentNm,100);assert.equal(r.flightPhase.verticalPhase,'CLIMB');assert.equal(r.guidance.canCommandAircraft,false);
  live.sequence.routeRevision=6;r=project(network);assert.equal(r.trainingPerformance,null);assert.equal(r.guidance.sequence,null);
  live.sequence.routeRevision=7;live.observedAtMs=Date.now()-3000;assert.equal(project(network).trainingPerformance,null);
  live.observedAtMs=Date.now();map['electrical.fmcFeeds'].failed=true;assert.equal(project(network).trainingPerformance,null);
 }finally{delete globalThis.B737UnifiedFmc;delete globalThis.B737UnifiedFccFlightV1;}
});
