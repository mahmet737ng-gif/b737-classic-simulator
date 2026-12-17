'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../engine/ch11-performance-pages-v1');
function fixture(){return {page:'DES',routeActivated:true,routeRevision:3,active:{ORIGIN:'OIII',DEST:'OIMM'},pending:{},scratch:'',fmcPageInputs:{flightPhase:{phase:'DESCENT'},airData:{pressureAltitudeFt:9000},motion:{gsKt:240,verticalSpeedFpm:-1200},trainingPerformance:{quality:'TRAINING_ESTIMATE',origin:'OIII',dest:'OIMM',routeRevision:3,endOfDescent:{altitudeFt:1000},guidance:{verticalDeviationFt:125},phaseSpeeds:{DESCENT:260},waypoints:[{ident:'FIXA',constraint:'230/4000A',distanceNm:20,eta:'1250Z'}]}}};}
test('DES exposes derived E/D, next constraint, vertical deviation, target speed and bearing from matching route',()=>{
 const s=fixture(),v=api.view(s);assert.equal(v.title,'ACT ECON PATH DES');assert.equal(v.rows[0].valueL,'1000');assert.equal(v.rows[0].valueR,'230/4000A');assert.equal(v.rows[1].valueL,'260');assert.equal(v.rows[3].valueL,'125HI');assert.match(v.rows[3].valueR,/2\.8 2\.4 1000/);
 s.fmcPageInputs.trainingPerformance.routeRevision=2;assert.equal(api.view(s).rows[0].valueL,'');assert.equal(api.view(s).rows[3].valueL,'');
});
test('new LSK positions use existing core fields; forecast navigation and erase preserve unrelated pending data',()=>{
 const s=fixture(),c={field(st,f){st.pending[f.field]=st.scratch;},addMessage(st,m){st.message=m},choose(st,p,k){st.page=k;}};
 s.scratch='250';assert.equal(api.invoke(s,{},'LSK_L2',c),true);assert.equal(s.pending.DES_SPEED,'250');
 s.pending.CI='40';api.invoke(s,{},'LSK_R6',c);assert.deepEqual(s.pending,{CI:'40'});
 api.invoke(s,{},'LSK_L6',c);assert.equal(s.page,'DES_FORECAST');
});
