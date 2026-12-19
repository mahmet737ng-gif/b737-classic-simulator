'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('./fault-pressure.js');
const plant=require('../../engine/systems/cabin-pressure-plant-v1.js');
const cfg=require('../../engine/config/aircraft-profile-v1.js');
const dc=require('../../engine/systems/dcpcs-v4.js');
const cpcs=require('../../engine/systems/cpcs-v5.js');
const {WarningEngine}=require('../../audio/warning-engine.js');
const ownerContext={B737DCPCSV4:dc,B737CPCSV5:cpcs,B737CabinPressurePlantV1:plant};
const env={aircraftAltitudeFt:30000,onGround:false,packsAvailable:true,bleedAirAvailable:true,unifiedAirflow:true};
const s=variant=>cfg.createPressurizationSession({...cfg.DEFAULTS,pressurization:variant},ownerContext);
function w(session,variant='DCPCS'){
 return {B737PressurizationIntegration:{getSelected:()=>variant,read:session.read,rapidLeakExercise:session.rapidLeakExercise,
  startRapidLeakExercise:()=>session.startRapidLeakExercise(30000)}};
}
test('exact QRH condition only; other causes and separately listed passenger oxygen are not hijacked',()=>{
 assert.equal(adapter.supports(adapter.ID),true);
 for(const id of ['qrh06-passenger-oxygen-on','qrh06-emergency-descent','qrh06-auto-fail-or-unscheduled-pressurization-change-digital']){
  assert.equal(adapter.capability(w(s('DCPCS')),id),null);
 }
 assert.equal(adapter.capability({},adapter.ID).kind,'OWNER_NOT_READY');
 assert.equal(adapter.capability(w(s('CPCS'),'CPCS'),adapter.ID).kind,'WRONG_FAMILY');
});
test('before step the pressure source is only armed; after real mass loss the cue qualifies',()=>{
 const session=s('DCPCS');
 const cap=adapter.capability(w(session),adapter.ID);
 assert.equal(cap.get(),false);assert.equal(cap.set().id,'CABIN_PRESSURE_BOUNDARY_LEAK');assert.equal(cap.get(),null);
 const before=session.physical(),out=session.stepPhysics(1000,env);
 assert.equal(cap.get(),true);
 assert.ok(out.physical.cabinPressurePa<before.cabinPressurePa);
 assert.ok(out.physical.cabinAltitudeFt>before.cabinAltitudeFt);
 assert.ok(out.physical.cabinRateFtMin>150);
 assert.ok(out.physical.differentialPsid<before.differentialPsid);
 assert.equal(out.physical.packFlowKgS,before.packFlowKgS);
 assert.equal(out.operatingMode,'AUTO');assert.equal(out.lamps.autoFail,false);
 assert.equal(out.cabinHornSensorFt,out.physical.cabinAltitudeFt);
 assert.equal(session.clearRapidLeakExercise(),true);
 assert.equal(session.stepPhysics(1000,env).physical.trainingLeakAreaM2,0);
});
test('native warning does not appear prematurely and activates as measured altitude crosses its threshold',()=>{
 const session=s('DCPCS'),warn=new WarningEngine({variant:'737-300'});
 session.startRapidLeakExercise(30000);
 let q=warn.update({onGround:false,cabinAltitudeFt:session.physical().cabinAltitudeFt});assert.equal(q.lamps.cabinAltitude,false);
 let n=0,last;
 for(;n<45&&!q.lamps.cabinAltitude;n++){
  last=session.stepPhysics(1000,env);
  q=warn.update({onGround:false,cabinAltitudeFt:last.cabinHornSensorFt});
 }
 assert.ok(n>5&&n<45);
 assert.ok(last.physical.cabinAltitudeFt>10000);
 assert.ok(last.physical.valveOpenFraction<.05);
 assert.ok(last.physical.cabinRateFtMin>0);
 assert.ok(q.active.some(x=>x.id==='intermittentHorn'));
 assert.equal(last.lamps.autoFail,false);
});
test('unsupported altitude or failed controller cannot introduce a physical leak',()=>{
 const session=s('DCPCS'),p=session.physical();
 assert.throws(()=>session.startRapidLeakExercise(31000),/FL300/);
 assert.equal(session.rapidLeakExercise(),null);
 assert.deepEqual(session.physical(),p);
 session.dispatch({type:'FAULT',id:'controller1Fault',active:true,instructor:true});
 assert.throws(()=>session.startRapidLeakExercise(30000),/healthy/);
 assert.equal(session.rapidLeakExercise(),null);
});
