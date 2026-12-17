'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../engine/ch11-performance-pages-v1');
test('RTE DATA wind modification is shared via existing pending state, propagates downpath, and is inhibited outside cruise',()=>{
 const s={active:{ORIGIN:'OIII',DEST:'OIMM',CRZ_WIND:'000/0'},pending:{},routeActivated:true,routeRevision:3,scratch:'270/50',fmcPageInputs:{trainingPerformance:{quality:'TRAINING_ESTIMATE',origin:'OIII',dest:'OIMM',routeRevision:3}}};
 const all=[{ident:'A'},{ident:'B'},{ident:'C'}],core={addMessage(s,m){s.message=m;}};
 api.routeWindEdit(s,all,all[0],{phase:'CRUISE'},core);
 assert.equal(s.pending.CRZ_WIND_AT_OIII_OIMM_A,'270/50');assert.equal(api.routeWind(s,all,all[1],{phase:'CRUISE'}).text,'270°/50');assert.equal(api.routeWind(s,all,all[2],{phase:'DESCENT'}),null);
 assert.equal(api.routeWind(s,[...all,{ident:'A'}],all[0],{phase:'CRUISE'}),null);
});
