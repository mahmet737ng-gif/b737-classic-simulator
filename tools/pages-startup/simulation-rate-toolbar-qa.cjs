'use strict';
const assert=require('node:assert/strict');

async function verifySimulationRateToolbar(page){
 const group=page.locator('#cockpitSimRates'),normal=group.locator('#cockpitSimNormalRate');
 const two=group.getByRole('button',{name:'2 times simulation speed',exact:true});
 const four=group.getByRole('button',{name:'4 times simulation speed',exact:true});
 const buttons=group.getByRole('button');
 await page.waitForFunction(()=>window.B737UnifiedFlightScenarioV1?.canSetRate?.()===true&&
  !document.querySelector('[data-flight-rate="2"]')?.disabled,null,{timeout:10000});
 assert.deepEqual(await buttons.allTextContents(),['2×','4×']);
 assert.equal(await page.locator('#cockpitSimControls > #flightScenarioSceneToggle').count(),1);
 const baseline=await two.evaluate(b=>getComputedStyle(b).backgroundColor);
 async function state(rate){
  assert.equal(await page.evaluate(()=>window.B737UnifiedFlightScenarioV1.getRate()),rate);
  assert.deepEqual(await buttons.evaluateAll(list=>list.map(b=>b.getAttribute('aria-pressed'))),
   [String(rate===2),String(rate===4)]);
  assert.equal(await normal.textContent(),rate===1?'1×':'');
  if(rate>1){
   const active=rate===2?two:four,inactive=rate===2?four:two;
   assert.notEqual(await active.evaluate(b=>getComputedStyle(b).backgroundColor),baseline);
   assert.equal(await inactive.evaluate(b=>getComputedStyle(b).backgroundColor),baseline);
  }
 }
 await state(1);
 await two.tap();await state(2);
 await two.tap();await state(1);
 await four.tap();await state(4);
 await four.tap();await state(1);
 await two.tap();await state(2);
 await four.tap();await state(4);
 await two.tap();await state(2);
 await two.tap();await state(1);
 console.log('LIVE_UNIFIED_SIM_SPEED_TOGGLES '+JSON.stringify({buttons:['2×','4×'],touch:true,reset:'1×',highlight:true}));
}
module.exports={verifySimulationRateToolbar};
