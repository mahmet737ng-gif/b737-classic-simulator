'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {create,retainedLegPlan}=require('../engine/afds/fmc-training-guidance-v1.js');
const row=(index,ident,altitudeFt)=>({index,ident,lat:36,lon:59-index*.2,altitudeFt,predictedIasKt:278});
test('native preflight ground advisory seeds retained speeds/altitudes; airborne blocked forecast cannot erase them',()=>{
 const keys='GROUND-AIRBORNE-SAME-EXEC';
 globalThis.B737AvionicsFmcComputerV1={planKey:()=>keys};
 const good=[row(0,'ORDO3',14000),row(1,'VOSUL',20000)];
 globalThis.B737TrajectoryPredictorV1={limits:()=>null,solve:o=>({quality:o.onGround?'TRAINING_ESTIMATE':'UNABLE',waypoints:o.onGround?good:good.map(r=>({...r,altitudeFt:undefined})),complete:false,ready:false,origin:o.origin,dest:o.dest,routeRevision:o.routeRevision})};
 try{
  const a={ORIGIN:'OIMM',DEST:'OIII',TO1:'ORDO3',TO2:'VOSUL',CRZ_ALT:'FL240',GW_CG:'53.0/20',CI:'40',RESERVES:'1.0'};
  const session={routeActivated:true,routeRevision:3,active:a,activeNavFixEvidence:{ORIGIN:{lat:36,lon:59.2,elevationFt:3263},TO1:good[0],TO2:good[1]}};
  const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{}}};
  const f=create(),opts={preflight:true,power:true,positionValid:false,fuelKg:5600,engines:2,variation:4};
  const ground=f.evaluate(session,source,null,null,opts);
  assert.equal(ground.reason,'GROUND_ADVISORY_ONLY');
  assert.deepEqual(ground.sequence.retainedLegPlan.map(r=>[r.predictedIasKt,r.altitudeFt]),[[278,14000],[278,20000]]);
  const air=f.evaluate(session,source,{lat:36,lon:59.18,airborne:true,altitudeFt:3400,trueHeadingDeg:270,gsKt:180,elapsedSec:5},null,{...opts,preflight:false,positionValid:true});
  assert.equal(air.sequence.planKey,ground.sequence.planKey);
  assert.equal(air.performance.quality,'UNABLE');
  assert.deepEqual(air.sequence.retainedLegPlan.map(r=>r.altitudeFt),[14000,20000]);
 }finally{delete globalThis.B737TrajectoryPredictorV1;delete globalThis.B737AvionicsFmcComputerV1;}
});
test('only separately solved verified prefix supplies altitude during downstream conflict',()=>{
 const plan={legs:[{ident:'ORDO3'},{ident:'VOSUL'},{ident:'SBZ'}]};
 const forecast={quality:'UNABLE',waypoints:[row(1,'VOSUL',20000),row(2,'SBZ',9000)]};
 assert.deepEqual(retainedLegPlan(plan,forecast,1),[]);
 forecast.progressPrefix={source:'VERIFIED_REACHABLE_PREFIX',waypoints:[row(1,'VOSUL',20000)]};
 assert.deepEqual(retainedLegPlan(plan,forecast,1).map(x=>x.ident),['VOSUL']);
 assert.deepEqual(retainedLegPlan({...plan},forecast,2),[]);
});
