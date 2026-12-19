'use strict';
const assert=require('node:assert/strict');
async function verifyWelcomeTestCenter(page){
 const transition=await page.evaluate(()=>{
  const welcome=document.querySelector('#unifiedWelcome'),link=document.querySelector('#unifiedWelcomeTestCenter');
  return {stage:welcome?.dataset.stage,shown:!!link&&link.getClientRects().length>0};
 });
 if(transition.stage==='welcome')assert.equal(transition.shown,false,'Test Center link must not appear on the loading splash');
 await page.waitForFunction(()=>document.querySelector('#unifiedWelcome')?.dataset.stage==='setup',null,{timeout:60000});
 const launcher=page.getByRole('link',{name:'Open Test Lab Center',exact:true});
 await launcher.waitFor({state:'visible',timeout:15000});
 assert.ok(await launcher.evaluate(a=>a.previousElementSibling?.id==='unifiedWelcomeQrhTrainer'&&!!a.closest('#unifiedWelcomeSetup')&&!a.closest('.welcome-footer')));
 const state=()=>page.evaluate(()=>document.documentElement.dataset.unifiedWelcome);
 assert.notEqual(await state(),'entered');
 const [center]=await Promise.all([page.waitForEvent('popup'),launcher.click()]);
 try{
  await center.waitForURL(/\/test-lab-center\/$/);
  assert.match(await center.title(),/Test Lab Center/);
  assert.equal(await center.locator('details[data-group]').count(),15);
  assert.equal(await center.locator('svg,.topic').count(),0);
  await center.locator('img.hero-art').evaluate(async img=>{await img.decode();});
  const links=center.locator('.lab');
  assert.ok(await links.count()>=26);
  assert.equal(await center.locator('iframe,#unifiedWelcomeStart').count(),0);
  assert.equal(await center.locator('a[href*="flightFuelService"],a[href*="vector-lab"]').count(),0);
  const search=center.getByRole('searchbox',{name:'Search labs'});await search.fill('CDU');
  const cdu=center.getByRole('link',{name:/CDU Standalone Trainer/});
  await cdu.waitFor({state:'visible'});
  assert.equal(await center.locator('.lab:visible').count(),1);
  await search.fill('NO_SUITABLE_RESULTS');assert.equal(await center.locator('.lab:visible').count(),0);
  assert.ok(await center.locator('#lab-empty').isVisible());
  await search.fill('');
  await center.getByRole('combobox',{name:'Chapter'}).selectOption('11');
  assert.ok(await cdu.isVisible());
  assert.equal(await center.getByRole('link',{name:/TCAS Scenario/}).isVisible(),false);
  await cdu.click();await center.waitForURL(/\/cdu-standalone-v6\/$/);
  await center.locator('#efis-control-panel [data-rotor="range"]').waitFor({state:'visible'});
  await center.locator('#unifiedEhsiCAPT[data-renderer]').waitFor({state:'visible'});
  assert.equal(await center.locator('#ehsi-svg,.photo-face').count(),0);
  await center.locator('#efis-control-panel img.uefis-photo').evaluate(async img=>{await img.decode();assertPhoto(img);function assertPhoto(i){if(!i.src.includes('/panel-mosaic-lab/cockpit/assets/efis-cp-photo-plate-v1.webp')||i.naturalWidth!==1448)throw Error('Not the Unified EFIS face');}});
  await center.locator('#clickmap').getByRole('button',{name:'RTE',exact:true}).click();
  assert.match(await center.locator('#fmc-lines').textContent(),/RTE/);
  if(page.viewportSize()?.width>=800)await require('./standalone-replay-browser-qa.cjs').verifyStandaloneReplay(center);
 }finally{await center.close();}
 assert.notEqual(await state(),'entered');
 console.log('LIVE_TEST_CENTER_WITHOUT_START '+JSON.stringify({width:page.viewportSize()?.width}));
}
module.exports={verifyWelcomeTestCenter};
