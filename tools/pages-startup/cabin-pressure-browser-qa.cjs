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
  const angle=window.B737UnifiedCabinNeedles.getAngles().cabAlt;
  f.loadScenario({airport:prior.icao,runway:prior.runway,preset:'MANUAL',
   altitudeFt:prior.elevationFt+5500,airborne:true,speedKt:200,vsFpm:700});
  return {airport:prior.icao,runway:prior.runway,altitude:prior.elevationFt+5500,before:begin.physical.differentialPsid,angle};
 });
 await page.waitForFunction(({angle})=>{
  const p=window.B737PressurizationIntegration, o=p.read('CPCS'), sample=o.physical;
  const vis=window.B737UnifiedCabinNeedles.getMeasuredReadings();
  const rate=window.B737UnifiedCabinRateNeedle;
  const altitude=window.B737UnifiedCabinNeedles.getMotionDiagnostics();
  const dom=document.getElementById('overheadFrame').contentDocument;
  return sample.differentialPsid>.12&&sample.packFlowKgS>0&&Math.abs(sample.cabinRateFtMin)>20&&
    o.flightGroundEffective==='FLT'&&vis?.operatingInstallation==='CPCS'&&vis.cabinAltitudeFt===sample.cabinAltitudeFt&&
    rate.getMeasuredRate()===sample.cabinRateFtMin&&
    rate.getOffset()===window.B737CabinRateNeedleModel.physicalOffset(sample.cabinRateFtMin)&&
    Math.abs(altitude.visible.cabAlt-angle)>.05&&
    Math.abs(Number.parseFloat(dom.querySelector('[data-cabin-needle="cabAlt"]')?.style.transform.slice(7))-altitude.visible.cabAlt)<.001&&
    dom.querySelector('[data-cabin-needle="press"]')?.style.transform!=='rotate(0deg)'&&
    dom.querySelector('[data-cabin-rate-blade]')?.style.transform!=='rotate(-90deg)'&&
    window.B737ISNCockpitV1.getState()?.state?.sensors?.cabinAltitudeFt===sample.cabinAltitudeFt;
 },entry,{timeout:16000});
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
  const sample=o.physical,needles=window.B737UnifiedCabinNeedles,rate=window.B737UnifiedCabinRateNeedle;
  const dom=document.getElementById('overheadFrame').contentDocument;
  return p.getSelected()==='DCPCS'&&o.clockMs>=2000&&sample.packFlowKgS>0&&
   needles.getMeasuredReadings()?.operatingInstallation==='DCPCS'&&
   needles.getMeasuredReadings()?.cabinAltitudeFt===sample.cabinAltitudeFt&&
   needles.getAngles().cabAlt===window.B737CabinDualNeedlesModel.cabinAltitudePreviewBearing(sample.cabinAltitudeFt)&&
   rate.getMeasuredRate()===sample.cabinRateFtMin&&
   Math.abs(rate.getOffset())>.1&&
   dom.querySelector('[data-cabin-rate-blade]')?.style.transform!=='rotate(-90deg)';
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
