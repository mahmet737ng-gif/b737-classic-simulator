'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../engine/ch11-performance-pages-v1');
test('CRZ uses one shared page, STEP pending only with valid cruise forecast, and hides STEP near TOD',()=>{
 const s={page:'CRZ',routeActivated:true,routeRevision:1,active:{ORIGIN:'OIII',DEST:'OIMM',CRZ_ALT:'FL310'},pending:{},scratch:'FL350',fmcPageInputs:{flightPhase:{phase:'CRUISE'},trainingPerformance:{quality:'TRAINING_ESTIMATE',origin:'OIII',dest:'OIMM',routeRevision:1,topOfDescent:{distanceNm:250},optimumAltitudeFt:34000,maximumOperatingAltitudeFt:36000,phaseSpeeds:{CRUISE:280}}}};
 const core={addMessage(s,m){s.message=m},choose(s,p,k){s.page=k;}};
 api.invoke(s,{},'LSK_R1',core);assert.equal(s.pending.CRZ_STEP,'FL350');assert.equal(api.view(s).rows[0].valueR,'FL350');
 assert.equal(s.active.CRZ_STEP,undefined);api.invoke(s,{},'LSK_L6',core);assert.deepEqual(s.pending,{});
 s.fmcPageInputs.trainingPerformance.topOfDescent.distanceNm=80;assert.equal(api.view(s).rows[0].labelR,'');
});
