'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {project,planKey}=require('../avionics-fmc-computer-v1');
test('FMC publishes only fresh predictions from the matching EXECuted route',()=>{
 const session={routeActivated:true,routeRevision:7,active:{ORIGIN:'OIII',DEST:'OIMM'}};
 const key=planKey(session);
 const live={observedAtMs:Date.now(),sequence:{origin:'OIII',dest:'OIMM',routeRevision:7,planKey:key},fmcTrackValid:true,fmcVerticalValid:true,vertical:{phase:'CLIMB'},performance:{origin:'OIII',dest:'OIMM',routeRevision:7,quality:'TRAINING_ESTIMATE',topOfDescentNm:100}};
 const map={'irs.left':{positionValid:true,lat:35,lon:51},'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},'crew.flightplan':{active:true,origin:'OIII',dest:'OIMM',routeRevision:7,planKey:key},'mcp.state':{verticalMode:'VNAV',lateralMode:'LNAV'},'aircraft.airground':{onGround:false},'fmc.guidance':live};
 const network={read:topic=>({topic,quality:map[topic]?'VALID':'UNKNOWN',value:map[topic],origin:'TRAINING_SCENARIO'})};
 globalThis.B737UnifiedFmc={snapshot:()=>session};
 // The raw legacy getter is not an authoritative data source.
 globalThis.B737UnifiedFccFlightV1={getFmcGuidance:()=>{throw Error('direct FCC bypass');}};
 try{
  let r=project(network);assert.equal(r.trainingPerformance.topOfDescentNm,100);assert.equal(r.flightPhase.verticalPhase,'CLIMB');assert.equal(r.guidance.canCommandAircraft,false);
  live.sequence.routeRevision=6;r=project(network);assert.equal(r.trainingPerformance,null);assert.equal(r.guidance.sequence,null);
  live.sequence.routeRevision=7;live.sequence.planKey='OLD';assert.equal(project(network).trainingPerformance,null);
  live.sequence.planKey=key;live.observedAtMs=Date.now()-3000;assert.equal(project(network).trainingPerformance,null);
  live.observedAtMs=Date.now();delete map['fmc.guidance'];assert.equal(project(network).trainingPerformance,null);
  map['fmc.guidance']=live;map['electrical.fmcFeeds'].failed=true;assert.equal(project(network).trainingPerformance,null);
 }finally{delete globalThis.B737UnifiedFmc;delete globalThis.B737UnifiedFccFlightV1;}
});
