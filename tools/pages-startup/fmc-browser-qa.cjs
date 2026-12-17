'use strict';
// Browser module acceptance, independent of protected navdata and physical artwork.
// Runs against the actual loaded public build, using synthetic test-only inputs
// in local instances; never publishes those values to live cockpit owners.
async function verifyFmcBrowser(page){
 const assert=require('node:assert/strict');
 await page.waitForFunction(()=>window.B737UnifiedFmc?.snapshot&&window.B737UnifiedFmc?.subscribe&&
  window.B737FmcTrainingGuidanceV1?.compile&&window.B737TrajectoryPredictorV1?.solve&&
  window.B737TrajectoryPerformanceV2?.make&&window.B737AvionicsFmcComputerV1?.advancePhase&&
  window.B737UnifiedAvionicsNetworkV1?.getSignal('fmc.computed')?.quality==='VALID',
  null,{timeout:30000});
 const out=await page.evaluate(()=>{
  const computer=window.B737AvionicsFmcComputerV1,predictor=window.B737TrajectoryPredictorV1,perf=window.B737TrajectoryPerformanceV2;
  const session=window.B737UnifiedFmc.snapshot();
  const live=window.B737UnifiedAvionicsNetworkV1.getSignal('fmc.computed').value;
  const provider=perf.make({model:'737-300',rating:22000,weightKg:50000,isa:10});
  const route={startPoint:{lat:35,lon:50},legs:[
   {ident:'A',lat:35,lon:52,segmentNm:98,courseTrueDeg:90},
   {ident:'B',lat:35,lon:56,segmentNm:196,courseTrueDeg:90},
   {ident:'DEST',lat:35,lon:58,segmentNm:98,courseTrueDeg:90}],
   startFt:1000,endFt:1500,crz:33000,gw:52000,fuelKg:6000,ci:40,isa:5,windFromDeg:270,windKt:25,
   nowMs:1700000000000,origin:'AAAA',dest:'BBBB',reservesKg:2000,model:'737-300',rating:22000};
  const r=predictor.solve(route);
  const a={active:{ORIGIN:'AAAA',DEST:'BBBB',TO1:'TEST',VIA1:'DIRECT'},routeActivated:true,routeRevision:1,
   activeNavFixEvidence:{ORIGIN:{ident:'AAAA',lat:35,lon:50},TO1:{ident:'TEST',lat:35,lon:52},DEST:{ident:'BBBB',lat:35,lon:58}}};
  const source={connected:true,origin:'AAAA',destination:'BBBB',active:{geometries:{},selections:{}}};
  const plan=window.B737FmcTrainingGuidanceV1.compile(a,source);
  let p=computer.initialPhase(),phases=[];
  for(const e of [{onGround:true},{onGround:true,togaTakeoff:true},{onGround:false,climbThrustSelected:true},
   {onGround:false,topOfClimb:true},{onGround:false,descentStarted:true},{onGround:false,approachEntry:true},
   {onGround:true,landed:true}]){
    p=computer.advancePhase(p,{power:true,...e});phases.push(p.phase);
  }
  return {liveSchema:live.schema,livePhase:live.flightPhase,authority:live.guidance.canCommandAircraft,
   sessionAvailable:!!session,planLeg:plan?.legs?.[0]?.ident,
   performance:provider.lrc(31000,50000)?.fuelFlowPerEngineKgHr,
   quality:r.quality,destination:r.destination?.ident,toc:r.topOfClimb?.distanceNm,tod:r.topOfDescent?.distanceNm,
   fuel:r.destination?.fuelKg,phases};
 });
 assert.equal(out.liveSchema,'B737_FMC_COMPUTED_V1');assert.equal(out.authority,false);
 assert.ok(out.sessionAvailable);assert.ok(out.livePhase&&Object.hasOwn(out.livePhase,'phase'));
 assert.equal(out.planLeg,'TEST');assert.equal(out.performance,1150);
 assert.equal(out.quality,'TRAINING_ESTIMATE');assert.equal(out.destination,'BBBB');
 assert.ok(Number.isFinite(out.toc)&&Number.isFinite(out.tod)&&out.toc<out.tod);
 assert.ok(Number.isFinite(out.fuel));assert.deepEqual(out.phases,['PREFLIGHT','TAKEOFF','CLIMB','CRUISE','DESCENT','APPROACH','FLIGHT_COMPLETE']);
 console.log('LIVE_FMC_BROWSER_MODULE_EVIDENCE '+JSON.stringify(out));
 return out;
}
module.exports={verifyFmcBrowser};
