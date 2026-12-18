'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cockpitRate}=require('./overlay.cjs');
test('only 1×, 2×, and 4× are available in an active standalone flight',()=>{
 for(const r of [1,2,4])assert.equal(cockpitRate(true,r,false),r);
 for(const r of [0,3,-2,10,NaN,'4'])assert.equal(cockpitRate(true,r,false),1);
 for(const r of [1,2,4]){
  assert.equal(cockpitRate(false,r,false),1);
  assert.equal(cockpitRate(true,r,true),1);
 }
});
