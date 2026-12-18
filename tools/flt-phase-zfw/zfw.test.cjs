'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {resolveWeight}=require('./overlay.cjs');
const limits=[47600,58000];
test('FLT PHASE ZFW uses actual fuel once and rejects conflicting PERF entries',()=>{
 assert.deepEqual(resolveWeight(43000,null,6500,limits),{zeroFuelWeightKg:43000,massKg:49500});
 assert.deepEqual(resolveWeight(null,'43.2',6500,limits),{zeroFuelWeightKg:43200,massKg:49700});
 assert.equal(resolveWeight(null,'',null,null),null);
 assert.throws(()=>resolveWeight(44000,'43.2',6500,limits),/differs/);
 assert.throws(()=>resolveWeight(47700,null,6500,limits),/exceeds/);
 assert.throws(()=>resolveWeight(47600,null,12000,limits),/Gross weight/);
 assert.throws(()=>resolveWeight(43000,null,null,limits),/Actual tank fuel/);
 assert.throws(()=>resolveWeight(43000,null,6500,null),/No verified/);
});
