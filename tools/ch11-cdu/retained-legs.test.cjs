'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {retainedLegPlan}=require('../../engine/afds/fmc-training-guidance-v1.js');
test('qualified normal forecast stays display-only at OEI and follows the executed leg sequence',()=>{
 const plan={legs:[{ident:'ORDOR'},{ident:'VOSUL'},{ident:'SBZ'}]};
 const forecast={quality:'TRAINING_ESTIMATE',waypoints:[{index:0,ident:'ORDOR',lat:36,lon:59,predictedIasKt:240,altitudeFt:10000},{index:1,ident:'VOSUL',lat:35,lon:58,predictedIasKt:260,altitudeFt:15000}, {index:2,ident:'SBZ',lat:35,lon:57}]};
 const oei={quality:'QRH_OEI_ADVISORY',waypoints:[]};
 assert.deepEqual(retainedLegPlan(plan,forecast,0).map(x=>x.ident),['ORDOR','VOSUL']);
 const later={quality:'TRAINING_ESTIMATE',waypoints:[{index:1,ident:'VOSUL',lat:35,lon:58,altitudeFt:16000}]};
 retainedLegPlan(plan,later,1);
 const rows=retainedLegPlan(plan,oei,1);
 assert.deepEqual(rows.map(x=>x.ident),['VOSUL']);
 assert.equal(rows[0].predictedIasKt,260);assert.equal(rows[0].altitudeFt,16000);
 assert.deepEqual(oei.waypoints,[]);
 assert.deepEqual(retainedLegPlan({...plan},oei,0),[]);
 assert.deepEqual(retainedLegPlan(plan,oei,2),[]);
});
test('retained-forecast adapter patches exact pinned LEGS source',()=>{
 const src=require('node:child_process').execFileSync('git',['-C',process.env.EHSI_PIN_REPO||process.cwd(),'show','159b868108df49f598c8c1ab620c610ad0f845e2:runtime/fast-unified/cdu-standalone-v6/engine/ch11-route-pages-v1.js'],{encoding:'utf8'});
 const patched=require('./retained-legs.cjs').installRoute(src);
 const vm=require('node:vm'),ctx={module:{exports:{}}};
 vm.runInNewContext(patched,ctx);
 const source=ctx.module.exports;
 const st={page:'LEGS',routeActivated:true,routeRevision:3,pending:{},stagedRoute:{},
  active:{ORIGIN:'OIMM',DEST:'OIII',TO1:'ORDOR',TO2:'VOSUL'},
  navFixEvidence:{TO1:{ident:'ORDOR',lat:36,lon:59},TO2:{ident:'VOSUL',lat:35,lon:58}},
  fmcPageInputs:{trainingPerformance:{quality:'QRH_OEI_ADVISORY',waypoints:[]},sequence:{
   origin:'OIMM',dest:'OIII',routeRevision:3,activeIdent:'VOSUL',
   retainedLegPlan:[{ident:'ORDOR',lat:36,lon:59,predictedIasKt:240,altitudeFt:10000},
    {ident:'VOSUL',lat:35,lon:58,predictedIasKt:260,altitudeFt:15000}]
  }}};
 let rows=source.view(st).rows;
 assert.equal(rows[0].valueL,'VOSUL');assert.equal(rows[0].valueR,'260/15000');assert.equal(rows[0].labelR,'PLAN');
 st.active.LEG_CONSTRAINT_OIMM_OIII_1_VOSUL='220/9000A';
 rows=source.view(st).rows;assert.equal(rows[0].valueR,'220/9000A');assert.equal(rows[0].labelR,'');
 st.active.LEG_CONSTRAINT_OIMM_OIII_1_VOSUL='';st.fmcPageInputs.sequence.routeRevision=2;
 assert.ok(source.view(st).rows.every(x=>x?.labelR!=='PLAN'));
 assert.match(patched,/\?retainedLabel:''/);
});
