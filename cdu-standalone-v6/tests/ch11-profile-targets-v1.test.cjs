'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const pages=require('../engine/ch11-performance-pages-v1.js');
const root=path.resolve(__dirname,'../..');
function fixture(phase='CLIMB'){
 const p={quality:'TRAINING_ESTIMATE',origin:'OIMM',dest:'OIII',routeRevision:3,complete:true,
  phaseSpeeds:{CLIMB:279,CRUISE:279,DESCENT:265},
  topOfClimb:{label:'T/C',distanceNm:32,eta:'17:40'},
  topOfDescent:{label:'T/D',distanceNm:140,eta:'18:20'},endOfDescent:{altitudeFt:3962}};
 const s={page:'CLB',active:{ORIGIN:'OIMM',DEST:'OIII',CRZ_ALT:'FL300'},pending:{},routeActivated:true,routeRevision:3,
  fmcPageInputs:{routeMatches:true,trainingPerformance:p,flightPhase:{phase},guidance:{effectiveSpeedPhase:phase,effectiveTargetKt:249},
  turbulenceReference:{source:'QRH_REV06_CALCULATOR',n1Pct:81.3}}};
 return {s,p};
}
test('both the live target and planned targets retain their distinct phase and executed-route provenance',()=>{
 const {s,p}=fixture();
 assert.equal(pages.view({...s,page:'CLB'}).rows[0].valueR,'249');
 assert.equal(pages.view({...s,page:'CLB'}).rows[1].valueR,'17:40/32NM');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[1].valueL,'279');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[3].valueR,'17:40/32NM');
 assert.equal(pages.view({...s,page:'DES'}).rows[1].valueL,'265');
 s.fmcPageInputs.guidance={effectiveSpeedPhase:'CRUISE',effectiveTargetKt:275,effectiveTargetMach:.73};
 s.fmcPageInputs.flightPhase.phase='CRUISE';
 assert.equal(pages.view({...s,page:'CRZ'}).rows[1].valueL,'.730');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[1].valueR,'18:20/140NM');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[2].valueL,'81.3/81.3%');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[3].valueR,'');
 s.fmcPageInputs.routeMatches=false;
 assert.equal(pages.view({...s,page:'CRZ'}).rows[1].valueL,'279');
 s.fmcPageInputs.routeMatches=true;
 s.fmcPageInputs.guidance=null;
 p.quality='UNABLE';p.advisory=true;
 assert.equal(pages.view({...s,page:'CLB'}).rows[0].valueR,'279');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[1].valueR,'');
 s.pending.CRZ_ALT='FL260';
 assert.equal(pages.view({...s,page:'CRZ'}).rows[1].valueL,'');
});
test('failed-side prompt reflects observed OEI, not the current preview selection',()=>{
 const {s}=fixture('CRUISE');
 s.engineOutSide='RT';s.fmcPageInputs.engineOut={actualSide:'LT'};
 s.fmcPageInputs.trainingPerformance={quality:'QRH_OEI_ADVISORY',complete:true,actualFailedSide:'LT',fuelAtDestinationKg:3350};
 assert.equal(pages.view({...s,page:'CRZ'}).rows[3].valueL,'3.4');
 assert.equal(pages.view({...s,page:'CRZ'}).rows[4].valueR,'LT ENG OUT>');
});
test('TURB N1 uses only the same variant source row and does not invent an altitude band',()=>{
 const {build}=require('../../tools/ch11-cdu/qrh-oei-build.cjs');
 const vm=require('node:vm');const box={structuredClone};vm.runInNewContext(build(root),box);
 const table=box.B737QrhNormalV1;
 const match=table.turbulence('737-300@20000',{altFt:30000,massKg:46000});
 assert.equal(match.n1Pct,81);assert.deepEqual([...match.pages],[598]);
 const wing=table.turbulence('737-300W@20000',{altFt:30000,massKg:32000});
 assert.equal(wing.n1Pct,78);assert.deepEqual([...wing.pages],[424]);
 assert.equal(table.turbulence('737-300@20000',{altFt:29000,massKg:46000}),null);
 assert.equal(table.turbulence('737-300@20000',{altFt:30000,massKg:60000}),null);
 assert.equal(table.turbulence('737-400@22000',{altFt:30000,massKg:46000}),null);
});
