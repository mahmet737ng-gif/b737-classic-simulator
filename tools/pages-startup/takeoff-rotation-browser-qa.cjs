'use strict';
// Exercise the published flight kernel without replacing any cockpit engine or
// publishing synthetic propulsion telemetry into the live avionics network.
async function verifyTakeoffRotation(page){
 const assert=require('node:assert/strict');
 await page.waitForFunction(()=>window.B737FlightScenarioCoreV1?.step&&window.B737UnifiedFlightScenarioV1?.getState?.(),null,{timeout:20000});
 const e=await page.evaluate(()=>{
  const C=window.B737FlightScenarioCoreV1,T=window.B737UnifiedFlightScenarioV1,boot=T.getState();
  const thrust={valid:true,engines:[{running:true,n1Percent:96},{running:true,n1Percent:96}],parkingBrake:false,gearExtension:1};
  const presets=['COLD_DARK','RUNWAY_READY','READY_FOR_START','READY_FOR_TAKEOFF','MANUAL'];
  const replay=(preset,dt)=>{
   const start=C.newScenario({airport:'OIMM',preset,airborne:preset==='MANUAL'?false:undefined});
   const roll=C.command(start,{type:'TAKEOFF_ROLL'});
   // Timeline starts at rest with two observed running engines. Replay the
   // same model with ordinary and faster simulated tick sizes.
   let x=roll,before=null,onset=null,liftoff=null;
   for(let i=0;i<1000&&!x.airborne;i++){
    const last=x;x=C.step(x,dt,thrust);
    if(!onset&&x.rotationStarted){before={ias:last.iasKt,pitch:last.pitchDeg};onset={ias:x.iasKt,pitch:x.pitchDeg,airborne:x.airborne,mode:x.flightControl?.source};}
   }
   if(x.airborne)liftoff={ias:x.iasKt,pitch:x.pitchDeg,phase:x.phase};
   const climb=C.step(x,.5,thrust);
   return {preset,armed:roll.takeoffAutoMode,vr:roll.rotationSpeedKt,dt,before,onset,liftoff,agl:climb.radioAltitudeFt,vs:climb.vsFpm};
  };
  return {loadedBoot:boot.preset,replays:presets.flatMap(p=>[replay(p,.1),replay(p,.25)])};
 });
 for(const x of e.replays){
  assert.equal(x.armed,true,x.preset);assert.equal(x.vr,140,x.preset);
  assert.ok(x.before?.ias<140&&x.before?.pitch===0,JSON.stringify(x));
  assert.ok(x.onset?.ias>=140&&x.onset.ias<141&&x.onset.pitch>0&&x.onset.airborne===false,JSON.stringify(x));
  assert.equal(x.onset.mode,'TRAINER_AUTO_ROTATION_NOT_AP');
  assert.equal(x.liftoff?.phase,'INITIAL_CLIMB');assert.ok(x.liftoff.pitch>=8&&x.agl>0&&x.vs>0,JSON.stringify(x));
 }
 console.log('LIVE_UNIFIED_TAKEOFF_ROTATION_140 '+JSON.stringify({boot:e.loadedBoot,presets:e.replays.filter(x=>x.dt===.1).map(x=>({preset:x.preset,startIas:x.onset.ias,liftoffIas:x.liftoff.ias,climbFpm:x.vs})),replays:e.replays.length}));
}
module.exports={verifyTakeoffRotation};
