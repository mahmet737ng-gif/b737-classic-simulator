'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {project,readAttitude,banks,SPIN,SETTLE}=require('../../panel-mosaic-lab/cockpit/standby-attitude-v1.js');
test('battery, spin-up, accuracy, cage and power loss use separate states',()=>{
 const s={since:1000,power:true,pitch:9,roll:25,held:false};
 assert.equal(project(s,1000+SPIN-1).gyroFlag,true);
 assert.equal(project(s,1000+SPIN-1).visible,false);
 assert.equal(project(s,1000+SPIN).gyroFlag,false);
 assert.equal(project(s,1000+SPIN).visible,true);
 assert.equal(project(s,1000+SETTLE-1).reliable,false);
 const ready=project(s,1000+SETTLE);
 assert.deepEqual([ready.reliable,ready.pitch,ready.roll],[true,9,25]);
 const cage=project({...s,held:true},1000+SETTLE);
 assert.deepEqual([cage.caged,cage.pitch,cage.roll,cage.reliable],[true,0,0,false]);
 const lost=project({...s,power:false,since:null},1000+SETTLE);
 assert.deepEqual([lost.gyroFlag,lost.visible],[true,false]);
 assert.equal(project({...s,pitch:null},1000+SETTLE).gyroFlag,true);
 assert.deepEqual(banks,[-60,-45,-30,-20,-10,0,10,20,30,45,60]);
});
test('a mechanical ball remains parked on loss of power and never tracks invalid data',()=>{
 const s={since:null,power:false,pitch:-12,roll:60,held:false,lastPitch:9,lastRoll:25};
 const p=project(s,100000000);
 assert.deepEqual([p.gyroFlag,p.reliable,p.visible,p.pitch,p.roll],[true,false,false,9,25]);
 const cold=project({...s,lastPitch:null,lastRoll:null},0);
 assert.deepEqual([cold.gyroFlag,cold.pitch,cold.roll],[true,0,0]);
});
test('both raw and smoothed scenario frames supply native pitch and bank',()=>{
 const frame={schema:'B737_FLIGHT_SCENARIO_STATE_V1',pitchDeg:9,bankDeg:25};
 assert.deepEqual(readAttitude(frame),{pitch:9,roll:25});
 assert.deepEqual(readAttitude({...frame,presentationSource:'UNIFIED'}),{pitch:9,roll:25});
 assert.equal(readAttitude({...frame,bankDeg:181}),null);
 assert.equal(readAttitude({pitchDeg:9,bankDeg:25}),null);
});
test('Pages mounts the same standalone module once and adds no image mutations',()=>{
 const overlay=require('./overlay.cjs'),entry='panel-mosaic-lab/cockpit/index.html';
 const bytes=new Map([[entry,Buffer.from('<head></head><body></body>')]]);
 overlay.install({bytes,root:path.resolve(__dirname,'../..')});
 assert.equal(bytes.size,2);
 assert.ok(String(bytes.get(entry)).includes(overlay.tag));
 assert.ok(String(bytes.get(overlay.modulePath)).includes('B737StandbyAttitudeV1'));
 assert.throws(()=>overlay.install({bytes,root:path.resolve(__dirname,'../..')}));
});
