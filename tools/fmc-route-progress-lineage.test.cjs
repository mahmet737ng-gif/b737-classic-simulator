'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const computer=require('../engine/integration/avionics-fmc-computer-v1.js');
const trainer=require('../engine/afds/fmc-training-guidance-v1.js');
require('../engine/fmc/trajectory-predictor-v1.js');
const fix={lat:36.224014,lon:59.657142,ident:'31R'},origin='OIMM',dest='OIII';
const session={routeActivated:true,routeRevision:3,active:{ORIGIN:origin,DEST:dest,FLIGHT:'SHI4311'},
 activeNavFixEvidence:{ORIGIN:fix,DEST:{lat:35.688,lon:51.310,ident:dest}}};
const g={type:'GAP',reason:'ROUTE_DISCONTINUITY'};
const o={lat:36.229,lon:59.651,altitudeFt:3450,elapsedSec:11,airborne:true,trueHeadingDeg:315,trueTrackDeg:315,vsFpm:660,iasKt:180,gsKt:180,tasKt:180};
const planKey=computer.planKey(session);
const s={connected:true,activeContext:{origin,destination:dest},activeRevision:1,
 active:{selections:{'SID@OIMM':{ident:'ORDO1A'}},geometries:{'SID@OIMM':{program:{version:'IRAN-ROUTE-PREVIEW-V2',input:{legs:[
  {Type:'ConstHdgtoAlt',Hdg_Crs_value:310,Altitude:3670},{Type:'ConstHdgtoAlt',Hdg_Crs_value:305,Altitude:6000},
  {Type:'Normal',Name:'MSD',Latitude:36.23116666666667,Longitude:59.65055556666667,Altitude:9000,Sp_Turn:'Right'},
 ]}}}}}};
test('ORDO1A with missing PERF has independently qualified distance to conditional (3670), and no guessed ETA or fuel',()=>{
 const forecast=trainer.create().evaluate(session,s,o,null,{power:true,positionValid:true,variation:5,utcMs:Date.now(),fuelKg:5900,engines:2});
 assert.equal(forecast.sequence.activeIdent,'(3670)');
 assert.equal(forecast.courseTrueDeg,315);
 assert.equal(forecast.distanceNm,null,'steering result unchanged');
 assert.equal(forecast.routeProgress.active.distanceNm,1);
 assert.ok(forecast.routeProgress.next.distanceNm>1&&forecast.routeProgress.next.ident==='(6000)');
 assert.equal(forecast.routeProgress.destination,null);
 assert.equal(forecast.routeProgress.active.eta,undefined);
 assert.equal(forecast.routeProgress.active.fuelKg,undefined);
 assert.equal(forecast.performance.origin,origin);
 assert.equal(forecast.performance.reason,'PERF_INIT_REQUIRED');
 assert.equal(forecast.performance.routeRevision,3);
 const unstable=trainer.create().evaluate(session,s,{...o,vsFpm:30},null,{power:true,positionValid:true,variation:5,fuelKg:5900,engines:2});
 assert.equal(unstable.routeProgress.active.distanceNm,null);
 assert.equal(unstable.routeProgress.next.ident,'(6000)');
 assert.equal(unstable.routeProgress.next.distanceNm,null);
});
test('fresh plan geometry can populate fixed distances but never bridge gaps, holds or unresolved terminators',()=>{
 const first={type:'FIX',index:0,ident:'FIXA',lat:36.3,lon:59.6},last={type:'FIX',index:1,ident:'RWY29L',lat:36.2,lon:59.1};
 const plan={origin,dest,revision:3,planKey,destinationPoint:last};
 const good=trainer.progressGeometry({...plan,legs:[first,last]},0,o);
 assert.ok(good.active.distanceNm>0&&good.next.distanceNm>good.active.distanceNm);
 assert.equal(good.destination.distanceNm,good.next.distanceNm);
 for(const legs of [[first,g,last],[{...first,hold:true},last],[{...first,type:'DME'},last],[first]]){
  const q=trainer.progressGeometry({...plan,legs},0,o);
  assert.equal(q.destination,null);
 }
 assert.equal(trainer.progressGeometry({...plan,legs:[first,last]},0,{...o,airborne:false}),null);
});
const record=(topic,value)=>({quality:'VALID',origin:'TRAINING_SCENARIO',topic,value});
test('both matching CDUs receive the same measured sources and geometry; old plans or guidance never inherit',()=>{
 const observedAtMs=Date.now();
 const projected=trainer.create().evaluate(session,s,o,null,{power:true,positionValid:true,variation:5,fuelKg:5900,engines:2});
 const net={read:t=>t==='electrical.fmcFeeds'?record(t,{FMC1:{feed:'PRESENT'}}):
  t==='navigation.gps1'?record(t,{lat:o.lat,lon:o.lon,fixValid:true,gsKt:180,trackDeg:315,windFromDeg:340,windKt:17}):
  t==='crew.flightplan'?record(t,{origin,dest,active:true,routeRevision:3,planKey}):
  t==='fuel.quantity'?record(t,{totalKg:5900}):
  t==='fmc.guidance'?record(t,{...projected,observedAtMs}):{topic:t,quality:'UNKNOWN'}};
 const computed=computer.project(net);
 assert.equal(computed.motion.windKt,17);
 assert.equal(computed.fuel.totalKg,5900);
 assert.equal(computed.guidance.routeProgress.active.distanceNm,1);
 assert.equal(computed.predictions.quality,'UNKNOWN');
 assert.deepEqual(computer.pageInputs(record('fmc.computed',computed),session),computer.pageInputs(record('fmc.computed',computed),{...session,pending:{RESERVES:'1.2'}}));
 assert.equal(computer.pageInputs(record('fmc.computed',computed),{...session,routeRevision:4}).guidance,null);
 const expired={read:t=>t==='fmc.guidance'?record(t,{...projected,observedAtMs:Date.now()-4000}):net.read(t)};
 assert.equal(computer.project(expired).guidance.routeProgress,null);
 assert.equal(computer.pageInputs({quality:'INVALID'},session),null);
});
test('pinned GPS publication transfers present wind/V/S, not a CRZ forecast or invented value',()=>{
 const {patchScenarioGpsPacket}=require('./flight-performance/overlay.cjs');
 const pinned="  const pos={lat:state.lat,lon:state.lon,gsKt:state.gsKt,trackDeg:state.trueTrackDeg,\n   fixValid:Number.isFinite(state.lat)&&Number.isFinite(state.lon),source:'FLIGHT_SCENARIO_V1_TRAINING'};";
 const packet=new Function('state',patchScenarioGpsPacket(pinned)+'\nreturn pos;');
 assert.deepEqual(packet({...o,windFromDeg:340,windKt:0}),{lat:o.lat,lon:o.lon,gsKt:180,trackDeg:315,fixValid:true,
  verticalSpeedFpm:660,windFromDeg:340,windKt:0,source:'FLIGHT_SCENARIO_V1_TRAINING'});
 assert.equal(packet({...o,lat:99}).fixValid,false);
 assert.equal(packet(o).windKt,undefined);
});
