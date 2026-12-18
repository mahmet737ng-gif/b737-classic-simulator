'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cduN1Message}=require('./overlay.cjs');
const {resolveN1Limit}=require('../../engine/afds/autothrottle-speed-servo-v1.js');
const good={valid:true,mode:'R-TO',atLimitPct:91.997};
const bad={valid:false,reason:'ASSUMED_TEMP_NOT_AVAILABLE'};
const root={B737ManualN1LiveV1:{getState:()=>({1:{automaticSource:'FMC',automaticPct:99,pulled:true}})}};
test('explicit invalid FMC packet triggers degraded limit, not a stale or manual CDU display',()=>{
 assert.deepEqual(resolveN1Limit(root,'TO','engine1',{packet:bad,measuredN1:28}),
 {pct:97,source:'TRAINING_ESTIMATE',degraded:true,reason:'ASSUMED_TEMP_NOT_AVAILABLE'});
 assert.deepEqual(resolveN1Limit(root,'TO','engine1',{packet:good,measuredN1:28}),
 {pct:91.997,source:'PERFORMANCE',degraded:false,reason:null});
});
test('N1 below 18 is per engine and must be measured, not inferred from absence',()=>{
 assert.equal(resolveN1Limit(root,'TO','engine1',{packet:good,measuredN1:17.99}).reason,'MEASURED_N1_BELOW_18_PERCENT');
 for(const n of [undefined,null,18,28])assert.equal(resolveN1Limit(root,'TO','engine2',{packet:good,measuredN1:n}).degraded,false);
});
test('different CDU data conditions do not imply the same fault',()=>{
 assert.equal(cduN1Message('ASSUMED_TEMP_NOT_AVAILABLE'),'NO SEL TEMP DATA');
 assert.equal(cduN1Message('ASSUMED_TEMP_OUTSIDE_ENVELOPE'),'INVALID ENTRY');
 assert.equal(cduN1Message('DEPARTURE_LOCATION_MISMATCH'),'CHECK ORIGIN');
});
