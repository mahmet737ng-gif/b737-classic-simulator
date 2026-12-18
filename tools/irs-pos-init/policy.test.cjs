'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),policy=require('../../engine/ch11/irs-pos-init-policy-v1.js');
const p={lat:35.4,lon:51.4},q={lat:36.4,lon:59.4};
const align={mode:'ALIGN',phase:'ALIGNING',powered:true,positionValid:true,position:q};
const nav={...align,mode:'NAV',phase:'NAV_READY'};
const typed={initialized:true,enteredPosition:p,entrySource:'FMC'};
const evidence=(L,R,rl,rr)=>policy.evidence({units:{L,R}},{units:{L:rl,R:rr}});
test('ALIGN and NAV-in-alignment suppress position, irrespective of stale valid flag',()=>{
 for(const u of [align,{...align,mode:'NAV'},{...align,phase:'ALIGN_READY'},{...nav,powered:false},{...nav,position:{lat:91,lon:1}},{...nav,mode:'ATT'}])assert.equal(policy.navPosition(u),null);
 assert.deepEqual(policy.navPosition(nav),q);
 assert.deepEqual(evidence(align,nav,{},typed),{required:true,reference:null},'healthy other IRU cannot initialize or fill 4R');
});
test('4R accepts only current explicit FMC input or complete ISDU pair and empties in NAV',()=>{
 assert.deepEqual(evidence(align,null,typed,null),{required:false,reference:p});
 assert.deepEqual(evidence(align,align,{...typed,entrySource:'ISDU'},{...typed,entrySource:'ISDU'}),{required:false,reference:p});
 for(const r of [{...typed,initialized:false},{...typed,entrySource:'EFIS_INSTRUCTOR_PRESET'},{entryPending:{lat:35.4}},{initialized:true,enteredPosition:p},null]){
  assert.deepEqual(evidence(align,null,r,null),{required:true,reference:null});
 }
 assert.deepEqual(evidence(align,align,typed,{...typed,enteredPosition:q}),{required:true,reference:null});
 assert.deepEqual(evidence(nav,nav,typed,typed),{required:false,reference:null});
 assert.deepEqual(evidence({...align,powered:false},null,typed,null),{required:false,reference:null});
});
