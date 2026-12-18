'use strict';
// Exercise the emitted simulator, not a second controller or instrument model.
const assert=require('node:assert/strict');
async function verifyCabinPressure(page){
 await page.waitForFunction(()=>window.B737ISNCockpitV1?.getPressurizationAir?.()?.packConditionedAirAvailable===true,
   null,{timeout:16000});
 const entry=await page.evaluate(()=>{
  const p=window.B737PressurizationIntegration, f=window.B737UnifiedFlightScenarioV1;
  const prior=f.getState();
  const begin=p.read('CPCS');
  f.loadScenario({airport:prior.icao,runway:prior.runway,preset:'MANUAL',
   altitudeFt:prior.elevationFt+1000,airborne:true,speedKt:200,vsFpm:700});
  return {airport:prior.icao,runway:prior.runway,altitude:prior.elevationFt+1000,before:begin.physical.differentialPsid};
 });
 await page.waitForFunction(()=>{
  const p=window.B737PressurizationIntegration, o=p.read('CPCS'), sample=o.physical;
  const vis=window.B737UnifiedCabinNeedles.getMeasuredReadings();
  const rate=window.B737UnifiedCabinRateNeedle.getOffset();
  const dom=document.getElementById('overheadFrame').contentDocument;
  return sample.differentialPsid>.12&&sample.packFlowKgS>0&&Math.abs(sample.cabinRateFtMin)>20&&
    o.flightGroundEffective==='FLT'&&vis?.operatingInstallation==='CPCS'&&vis.cabinAltitudeFt===sample.cabinAltitudeFt&&
    rate===Math.max(-145,Math.min(145,Math.round(sample.cabinRateFtMin/40)))&&
    dom.querySelector('[data-cabin-needle="press"]')?.style.transform!=='rotate(0deg)'&&
    dom.querySelector('[data-cabin-rate-blade]')?.style.transform!=='rotate(-90deg)'&&
    window.B737ISNCockpitV1.getState()?.state?.sensors?.cabinAltitudeFt===sample.cabinAltitudeFt;
 },null,{timeout:12000});
 const active=await page.evaluate(()=>{
  const p=window.B737PressurizationIntegration,f=window.B737UnifiedFlightScenarioV1;
  f.pause(true);return {cpcs:p.read('CPCS').physical,offset:window.B737UnifiedCabinRateNeedle.getOffset()};
 });
 // Allow one pending sample that belongs to the interval before pause.
 await page.waitForTimeout(1400);
 const frozen=await page.evaluate(()=>window.B737PressurizationIntegration.snapshot('CPCS').clockMs);
 await page.waitForTimeout(1300);
 assert.equal(await page.evaluate(()=>window.B737PressurizationIntegration.snapshot('CPCS').clockMs),frozen);
 await page.evaluate(()=>{
  const f=window.B737UnifiedFlightScenarioV1;
  window.B737AircraftProfileStore.set({pressurization:'DCPCS'});f.setRate(4);f.pause(false);
 });
 await page.waitForFunction(()=>{
  const p=window.B737PressurizationIntegration,o=p.read('DCPCS');
  return p.getSelected()==='DCPCS'&&o.clockMs>=2000&&o.physical.packFlowKgS>0&&
   window.B737UnifiedCabinNeedles.getMeasuredReadings()?.operatingInstallation==='DCPCS'&&
   document.getElementById('overheadFrame').contentDocument.querySelector('[data-cabin-rate-blade]');
 },null,{timeout:12000});
 const other=await page.evaluate(()=>{
  const p=window.B737PressurizationIntegration,f=window.B737UnifiedFlightScenarioV1;
  const r={cpcsClock:p.snapshot('CPCS').clockMs,dcpcs:p.read('DCPCS').physical,rate:f.getRate()};
  f.setRate(1);return r;
 });
 assert.equal(other.cpcsClock,frozen,'Inactive CPCS must retain its independent physical clock');
 assert.equal(other.rate,4);
 console.log('LIVE_UNIFIED_CABIN_PRESSURE '+JSON.stringify({entry,active,other}));
}
module.exports={verifyCabinPressure};
