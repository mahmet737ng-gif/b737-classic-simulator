'use strict';
// Runs against actual public Pages release, not a local mock or source build.
const {chromium}=require(process.env.PEER_PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const BASE='https://mahmet737ng-gif.github.io/b737-classic-simulator/panel-mosaic-lab/cockpit/';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
 for(const mode of ['fresh','warm','mobile']){
  const ctx=await browser.newContext(mode==='mobile'?{viewport:{width:412,height:915},deviceScaleFactor:2,isMobile:true,hasTouch:true}:{viewport:{width:1600,height:900}});
  const page=await ctx.newPage(),errors=[],failed=[];
  page.on('pageerror',e=>errors.push(String(e.stack||e.message).slice(0,1200)));
  page.on('requestfailed',r=>failed.push([new URL(r.url()).pathname,r.failure()?.errorText]));
  page.on('response',r=>{if(r.status()>=400)failed.push([new URL(r.url()).pathname,r.status()]);});
  if(mode==='warm'){await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:60000});await page.waitForTimeout(10000);}
  const started=Date.now();await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:60000});
  let ready=false;
  try{await page.waitForFunction(()=>window.B737UnifiedWelcomeGateV2?.snapshot()?.canEnter===true&&document.querySelector('#unifiedWelcome')?.dataset.stage==='setup',null,{timeout:60000});ready=true;}catch{}
  const evidence=await page.evaluate(()=>({url:location.href,serviceWorker:navigator.serviceWorker?.controller?.scriptURL||null,forwardPending:document.documentElement.dataset.unifiedForwardPending,blocked:document.documentElement.dataset.unifiedWelcomeBlocked,gate:window.B737UnifiedWelcomeGateV2?.snapshot?.(),load:window.B737LoadDiagnostics?.snapshot?.()?.cockpit,stage:document.querySelector('#unifiedWelcome')?.dataset.stage,status:document.querySelector('#unifiedWelcomeStatus')?.textContent,brokenImages:[...document.images].filter(x=>x.complete&&!x.naturalWidth).map(x=>{try{return new URL(x.currentSrc||x.src).pathname;}catch{return 'invalid';}}).slice(0,25),frames:[...document.querySelectorAll('iframe')].map(f=>({id:f.id,src:f.getAttribute('src'),ready:f.contentDocument?.readyState})),release:window.B737StandaloneRelease?.peerBuild,resources:performance.getEntriesByType('resource').sort((a,b)=>b.duration-a.duration).slice(0,12).map(x=>({path:new URL(x.name).pathname,ms:Math.round(x.duration),bytes:x.transferSize}))}));
  console.log('LIVE_BOOT_EVIDENCE '+JSON.stringify({mode,ready,wallMs:Date.now()-started,evidence,errors:errors.slice(0,25),failed:failed.slice(0,40)}));
  await page.screenshot({path:'live-unified-'+mode+'.png'});
  assert.ok(ready,'Published cockpit did not reach actual welcome setup readiness');
  const start=Date.now();
  await page.locator('#unifiedWelcomeStart').click({timeout:15000});
  let entered=false;
  try{await page.waitForFunction(()=>document.documentElement.dataset.unifiedWelcome==='entered'&&document.querySelector('#unifiedWelcome')?.hidden===true,null,{timeout:60000});entered=true;}catch{}
  const afterStart=await page.evaluate(()=>({gate:window.B737UnifiedWelcomeGateV2?.snapshot?.(),status:document.querySelector('#unifiedWelcomeStatus')?.textContent,error:document.querySelector('#unifiedWelcomeError')?.textContent,scenario:window.B737UnifiedFlightScenarioV1?.getState?.()?.preset,coldDark:window.B737ColdDarkGeneralPresetV1?.getStatus?.(),entry:document.documentElement.dataset.unifiedWelcome}));
  console.log('LIVE_ENTRY_EVIDENCE '+JSON.stringify({mode,entered,afterStartMs:Date.now()-start,totalMs:Date.now()-started,afterStart,errors:errors.slice(0,25),failed:failed.slice(0,40)}));
  await page.screenshot({path:'live-unified-'+mode+'-entry.png'});await ctx.close();
  assert.ok(entered,'Published cockpit failed to enter after START ('+mode+')');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
