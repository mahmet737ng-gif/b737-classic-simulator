'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const solver=require('../engine/fmc/trajectory-predictor-v1.js');
const {create}=require('../engine/afds/fmc-training-guidance-v1.js');
const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{}}};
function session(fuel){
 const to={ident:'DIRECT1',lat:35.65,lon:51.4};
 return {routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII',TO1:to.ident,FUEL:fuel,ZFW:'47',RESERVES:'5.0',CRZ_ALT:'FL250',CI:'30'},
  activeNavFixEvidence:{TO1:to,ORIGIN:{lat:36.23,lon:59.65,elevationFt:3263},DEST:{lat:35.686,lon:51.314,elevationFt:3962}}};
}
const conditions={power:true,preflight:true,positionValid:false,fuelKg:null,variation:4};
test('executed 6t fuel, 5t reserve and verified exit/destination yield only the reserve warning before IRS or live fuel data',()=>{
 const s=session('6.0'),r=create().evaluate(s,source,null,null,conditions);
 assert.equal(r.reason,'GROUND_ADVISORY_ONLY');
 assert.equal(r.performance.quality,'TRAINING_ESTIMATE');
 assert.equal(r.performance.progressInput.fuel,'EXECUTED_PERF_FUEL');
 assert(r.performance.remainingFuelRawKg>3000&&r.performance.remainingFuelRawKg<4000);
 assert.deepEqual(r.performance.reserveWarnings,['USING RSV FUEL']);
 assert.equal(r.vnavEngage,false);
 const live=create().evaluate(s,source,null,null,{...conditions,fuelKg:10000});
 assert.equal(live.performance.progressInput.fuel,'LIVE_FUEL_SUMMATION');
 assert.deepEqual(live.performance.reserveWarnings,[]);
 assert.equal(create().evaluate(session(''),source,null,null,conditions).performance,undefined);
 const pending=session('');pending.pending={FUEL:'6.0'};
 assert.equal(create().evaluate(pending,source,null,null,conditions).performance,undefined);
});
test('Boeing Classic: 900 kg threshold and RESERVES compare independently, strictly below',()=>{
 assert.deepEqual(solver.fuelWarnings(900,5000),['USING RSV FUEL']);
 assert.deepEqual(solver.fuelWarnings(899,5000),['INSUFFICIENT FUEL','USING RSV FUEL']);
 assert.deepEqual(solver.fuelWarnings(5000,5000),[]);
 assert.deepEqual(solver.fuelWarnings(null,5000),[]);
});
