'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fmc=require('../avionics-fmc-computer-v1');
const core=require('../../../cdu-standalone-v6/engine/cdu-engine.js');
require('../../../cdu-standalone-v6/engine/ch11-performance-pages-v1.js');
const routePages=require('../../../cdu-standalone-v6/engine/ch11-route-pages-v1.js');
const cduSession=require('../../../panel-mosaic-lab/cockpit/cdu-session.js');
const pages=require('../../../cdu-standalone-v6/data/page-definitions.json').pages;
const seat=()=>({...core.makeState('POS_SHIFT'),chapter11RoutePages:true,fmcOnGroundVerified:false});
const left={lat:35,lon:51,mode:'NAV',phase:'NAV_READY',powered:true,positionValid:true,magneticVariationDeg:4};
function setup(state,a={}){
 let leftIrs={...left},rightIrs={...left,lon:51.025},ground=false,elapsed=30;
 let radio=null;
 const old={B737UnifiedFmc:globalThis.B737UnifiedFmc,B737TrainingRadioPositionV1:globalThis.B737TrainingRadioPositionV1,
  B737IranRadioNavaidsV1:globalThis.B737IranRadioNavaidsV1,B737UnifiedFlightScenarioV1:globalThis.B737UnifiedFlightScenarioV1};
 globalThis.B737UnifiedFmc={snapshot:()=>state};
 globalThis.B737UnifiedFlightScenarioV1={getDiagnostics:()=>({active:true}),getState:()=>({elapsedSec:elapsed})};
 if(a.radio){
  globalThis.B737IranRadioNavaidsV1={STATIONS:{}};
  globalThis.B737TrainingRadioPositionV1={canUseFmcRadioPower:()=>true,solve:()=>radio??{fixComputed:false},
   locCorrection:()=>null};
 }
 const feeds={FMC1:{feed:'PRESENT'}},network={read(topic){
  const values={'irs.left':leftIrs,'irs.right':rightIrs,'aircraft.airground':{onGround:ground},'electrical.fmcFeeds':feeds};
  if(a.radio)values['navigation.gps1']={lat:35,lon:51,fixValid:true};
  const v=values[topic];return {topic,quality:v?'VALID':'UNKNOWN',value:v??null,origin:'TRAINING_SCENARIO'};
 }};
 function projection(s=state){
  const p=fmc.project(network);
  s.fmcPageInputs=fmc.pageInputs({quality:'VALID',value:p},s);s.fmcOnGroundVerified=ground;
  return p;
 }
 function restore(){for(const [k,v] of Object.entries(old))if(v===undefined)delete globalThis[k];else globalThis[k]=v;}
 return {projection,restore,leftIrs,rightIrs,setGround:x=>ground=x,setElapsed:x=>elapsed=x,setRadio:x=>radio=x,
  lossRight:()=>rightIrs=null,setPower:x=>feeds.FMC1.feed=x};
}
const press=(s,k)=>core.press(s,pages,'CDU_CAPT_'+k);
const view=s=>routePages.view(s);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' not near '+expected);
test('native POS SHIFT renders valid rows in current MAG/TRUE reference; ground and invalid source are blank',()=>{
 const s=seat(),h=setup(s);
 try{
  h.projection();
  assert.equal(view(s).title,'POS SHIFT');assert.equal(view(s).rows[1].centerLabel,'IRS (L)');
  assert.equal(view(s).rows[1].valueR,'086°/1.2NM>');assert.equal(view(s).rows[2].valueR,'');
  h.leftIrs.magneticVariationMode='TRUE';h.projection();assert.equal(view(s).rows[1].valueR,'090°/1.2NM>');
  h.rightIrs.phase='ALIGN';h.projection();assert.equal(view(s).rows[1].valueR,'');
  h.setGround(true);h.projection();assert.equal(view(s).rows[1].valueL,'');press(s,'LSK_L2');assert.equal(core.lights(s).EXEC,false);
 }finally{h.restore();}
});
test('native LSK freezes the shift, arms EXEC/CANCEL, and applies correction only to the FMC reference',()=>{
 const cap=seat(),fo=seat(),h=setup(cap),session=cduSession.create();
 const mount=s=>session.attach(s===cap?'CAPT':'FO',{read:()=>s,write:shared=>cduSession.apply(s,shared),refresh(){}});
 const capPort=mount(cap);mount(fo);
 try{
  const before=h.projection();h.projection(fo);
  const oldDraft=view(cap).rows[1].valueR;
  assert.equal(before.position.longitudeDeg,51);press(cap,'LSK_R2');capPort.publish();
  assert.equal(view(cap).rows[1].reverseR,true);assert.equal(view(cap).rows[5].valueR,'CANCEL>');
  assert.equal(core.lights(cap).EXEC,true);assert.equal(core.lights(fo).EXEC,true);
  h.rightIrs.lon=51.05;h.setElapsed(32);h.projection();
  assert.equal(view(cap).rows[1].valueR,oldDraft.slice(0,-1));
  assert.equal(h.projection().position.longitudeDeg,51);
  press(cap,'EXEC');capPort.publish();const after=h.projection();h.projection(fo);
  near(after.position.longitudeDeg,51.025);assert.equal(after.position.method,'CREW_POS_SHIFT');
  near(h.leftIrs.lon,51);near(h.rightIrs.lon,51.05);
  assert.match(view(cap).rows[3].fullLabel,/UPDATE COMPLETE/);assert.match(view(fo).rows[3].fullLabel,/UPDATE COMPLETE/);
  assert.equal(core.lights(cap).EXEC,false);assert.equal(view(cap).rows[5].valueR,'');
  h.leftIrs.lon=51.01;near(h.projection().position.longitudeDeg,51.035);
 }finally{h.restore();}
});
test('CANCEL leaves position unchanged, and an invalid source at EXEC cannot update',()=>{
 const s=seat(),h=setup(s);
 try{
  h.projection();press(s,'LSK_R2');press(s,'LSK_R6');
  assert.equal(core.lights(s).EXEC,false);assert.equal(h.projection().position.longitudeDeg,51);
  press(s,'LSK_R2');h.lossRight();h.projection();press(s,'EXEC');
  assert.equal(s.message,'KEY INACTIVE');assert.equal(s.posShiftApplied,undefined);assert.equal(h.projection().position.longitudeDeg,51);
 }finally{h.restore();}
});
test('usable RADIO position requires a qualified full fix, not a localizer or identifiers alone',()=>{
 const s=seat(),h=setup(s,{radio:true});
 try{
  h.setRadio({fixComputed:false,method:'LOC_CROSS_COURSE',left:{ident:'ILS'}});
  h.projection();assert.equal(view(s).rows[2].valueR,'');
  h.setRadio({fixComputed:true,method:'DME_DME',fix:{lat:35.02,lon:51},channels:[0,1]});
  h.projection();assert.equal(view(s).rows[2].valueR,'356°/1.2NM>');
  press(s,'LSK_R3');press(s,'EXEC');near(h.projection().position.latitudeDeg,35.02);
  h.setElapsed(0);assert.equal(h.projection().position.latitudeDeg,35);
 }finally{h.restore();}
});
