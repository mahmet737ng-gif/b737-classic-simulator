'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const solver=require('../engine/fmc/trajectory-predictor-v1.js');
test('OIMM ORDO1A constraint-shaped fixture: lift-off retains advisory LEGS speeds without enabling a conflicted profile',()=>{
 const b={legs:[{ident:'(3670)',segmentNm:1,courseTrueDeg:310,constraint:'----/3670A'},
  {ident:'(6000)',segmentNm:.2,courseTrueDeg:305,constraint:'----/6000A'},
  {ident:'MSD',segmentNm:1,courseTrueDeg:60,constraint:'220/9000A'},
  {ident:'ORDOB',segmentNm:12,courseTrueDeg:180}],
  startPoint:{lat:36.23,lon:59.65},startFt:3400,endFt:0,crz:24000,gw:53000,fuelKg:5600,ci:25,
  origin:'OIMM',dest:'OIII',complete:false};
 const onGround=solver.solve({...b,onGround:true}),airborne=solver.solve({...b,onGround:false});
 assert.equal(onGround.waypoints.length,4);
 assert.equal(airborne.quality,'UNABLE');assert.equal(airborne.advisory,true);assert.equal(airborne.ready,false);
 assert.equal(airborne.reason,'ALTITUDE_CONSTRAINT_UNREACHABLE');assert.deepEqual(airborne.profile,[]);
 assert.equal(airborne.destination,null);assert.equal(airborne.waypoints.find(p=>p.ident==='MSD').predictedIasKt,220);
 assert.deepEqual(airborne.waypoints.map(p=>p.ident),onGround.waypoints.map(p=>p.ident));
 assert(airborne.waypoints.every(p=>Number.isFinite(p.predictedIasKt)&&p.altitudeFt===undefined&&p.eta===undefined));
});
