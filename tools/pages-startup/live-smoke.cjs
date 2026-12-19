'use strict';
// Runs against actual public Pages release, not a local mock or source build.
const {chromium}=require(process.env.PEER_PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const BASE='https://mahmet737ng-gif.github.io/b737-classic-simulator/panel-mosaic-lab/cockpit/';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
 const caseFailures=[];
 // Verify the independent launcher before START, separately from boot metrics.
 for(const width of [1250,412]){
   const launchContext=await browser.newContext({viewport:{width,height:900}});
   try{
    const welcome=await launchContext.newPage();
    await welcome.goto(BASE,{waitUntil:'domcontentloaded',timeout:60000});
    await require('./test-center-browser-qa.cjs').verifyWelcomeTestCenter(welcome);
   }catch(e){caseFailures.push({mode:'test-center-'+width,error:String(e.stack||e)});}
   finally{await launchContext.close();}
 }

 for(const mode of ['fresh','warm','mobile']){
  const ctx=await browser.newContext(mode==='mobile'?{viewport:{width:412,height:915},deviceScaleFactor:2,isMobile:true,hasTouch:true}:{viewport:{width:1600,height:900}});
  try{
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
  // Exercise actual cockpit profile and ground-state controls; no mocked
  // controller, synthetic electrical observation, or early selector reset.
  await page.locator('#unifiedWelcome input[name="pressurization"][value="CPCS"]').check();
  const requested={fresh:'COLD_DARK',warm:'READY_FOR_START',mobile:'READY_FOR_TAKEOFF'}[mode];
  const ground=page.locator('#welcomeGroundState');
  if(await ground.count()&&await ground.evaluate((e,value)=>e.tagName==='SELECT'&&[...e.options].some(o=>o.value===value&&!o.disabled),requested)){
   await page.locator('#flightPreset').selectOption('RUNWAY_READY');
   await ground.selectOption(requested);
  }else if(mode==='fresh'&&await page.locator('#welcomeColdDark').count()){
   await page.locator('#welcomeColdDark').check();
  }
  const start=Date.now();
  await page.locator('#unifiedWelcomeStart').click({timeout:15000});
  let entered=false;
  try{await page.waitForFunction(()=>document.documentElement.dataset.unifiedWelcome==='entered'&&document.querySelector('#unifiedWelcome')?.hidden===true,null,{timeout:60000});entered=true;}catch{}
  const afterStart=await page.evaluate(()=>({gate:window.B737UnifiedWelcomeGateV2?.snapshot?.(),status:document.querySelector('#unifiedWelcomeStatus')?.textContent,error:document.querySelector('#unifiedWelcomeError')?.textContent,scenario:window.B737UnifiedFlightScenarioV1?.getState?.()?.preset,coldDark:window.B737ColdDarkGeneralPresetV1?.getStatus?.(),entry:document.documentElement.dataset.unifiedWelcome}));
  console.log('LIVE_ENTRY_EVIDENCE '+JSON.stringify({mode,entered,afterStartMs:Date.now()-start,totalMs:Date.now()-started,afterStart,errors:errors.slice(0,25),failed:failed.slice(0,40)}));
  assert.ok(entered,'Published cockpit failed to enter after START ('+mode+')');
  if(mode==='fresh')await require('./test-labs-browser-qa.cjs').verifyTestLabs(page);
  if(mode==='fresh')await require('./takeoff-rotation-browser-qa.cjs').verifyTakeoffRotation(page);
  if(mode==='warm'){
   await require('./fmc-browser-qa.cjs').verifyFmcBrowser(page);
   await page.waitForFunction(()=>window.B737CduSgBridgeV1?.source==='PUBLIC_NAVRTE_AIRAC_2611'&&window.B737CduSgBridgeV1.isConnected(),null,{timeout:30000});
   const terminal=await page.evaluate(async()=>{
    const b=window.B737CduSgBridgeV1;
    const cases=await Promise.all([
     '/api/cdu/airport?icao=OIAW',
     '/api/cdu/catalog?airport=OIAW&kind=SID',
     '/api/cdu/catalog?airport=OIAW&kind=STAR',
     '/api/cdu/catalog?airport=OIAW&kind=APP',
     '/api/cdu/catalog?airport=OIKK&kind=APP',
     '/api/cdu/airport?icao=OIZH'
    ].map(k=>b.request(k).then(async r=>({ok:r.ok,data:await r.json()}))));
    return {runways:cases[0].data.published_runways,counts:cases.slice(1,5).map(x=>x.data.items?.length??0),outsideAccepted:cases[5].ok};
   });
   assert.deepEqual(terminal.runways,['12','30']);
   assert.deepEqual(terminal.counts,[24,16,11,4]);
   assert.equal(terminal.outsideAccepted,false);
   console.log('LIVE_RPL_TERMINAL_EVIDENCE '+JSON.stringify(terminal));
  }
  if(mode==='mobile'){
   await require('./simulation-rate-toolbar-qa.cjs').verifySimulationRateToolbar(page);
   await require('./rte-origin-browser-qa.cjs').verifyRteOrigin(page);
   await require('./progress-browser-qa.cjs').verifyProgress(page);
   await require('./progress-fuel-browser-qa.cjs').verifyProgressFuel(page);
   const bar=page.locator('header.unified-minimal-header .header-settings');
   const retired='#procedureTrainerOpen,#aircraftSettingsOpen,#inspectorToggle,[data-crew-open]';
   await page.waitForFunction(sel=>document.querySelectorAll('#workspaceCockpitActions :is('+sel+')').length===4,retired);
   assert.equal(await bar.locator(retired).count(),0,'secondary actions must not return to the mobile top bar');
   assert.equal(await bar.locator('#unifiedHornTestButton,#unifiedHornAudioStatus').count(),0,'No horn test or status in the top bar');
   const calculator=bar.getByRole('link',{name:'Calculator',exact:true});
   assert.equal(await calculator.count(),1);
   const box=await calculator.boundingBox();
   assert.ok(box&&box.x>=0&&box.x+box.width<=412,'Calculator must fit on the mobile viewport');
   const startupResponse=ctx.waitForEvent('response',{predicate:r=>r.url().includes('/qrh-startup-117.json.gz'),timeout:30000});
   const [calc]=await Promise.all([page.waitForEvent('popup'),calculator.click()]);
   assert.equal((await startupResponse).status(),200);
   assert.equal((await calc.locator('body > header').innerText()).trim(),'B737 Classic QRH Calculator');
   assert.equal((await calc.locator('body > footer').innerText()).trim(),'NOT APPROVED FOR ACTUAL FLIGHT');
   assert.ok((await calc.locator('#tab-entry').boundingBox()).y<150,'compact Calculator opens directly to the tabs');
   await calc.waitForURL(/\/panel-mosaic-lab\/calculator\//,{timeout:15000});
   await calc.waitForFunction(()=>document.querySelector('#variant')?.options.length>1&&!document.querySelector('#variant').disabled,null,{timeout:20000});
   const supported=await calc.locator('#variant option').evaluateAll(options=>options.map(o=>o.value));
   assert.equal(supported.length,7);
   assert.deepEqual(await calc.locator('#variant option').evaluateAll(options=>[...new Set(options.map(o=>o.textContent.split(' / ')[1]))].sort()),['18.5K','20K','22K']);
   assert.equal(await calc.locator('#operation-heading').inputValue(),'','no table may be selected on entry');
   assert.equal(await calc.locator('#fields > *').count(),0);
   assert.equal(await calc.locator('#calculate').isDisabled(),true);
   assert.ok(supported.every(v=>/^737-(300|500)W?@/.test(v)));
   assert.equal(await calc.locator('#operation-heading option[value=trim],#operation-heading option[value=assumed],#operation-heading option[value=coolB]').count(),0);
   const scopedAtlas=await calc.evaluate(async()=>await (await fetch('./qrh-plates/index.json?v=102')).json());
   assert.equal(scopedAtlas.version,'102');
   assert.ok(Object.keys(scopedAtlas.pages).every(p=>Number(p)<466||Number(p)>537));
   console.log('LIVE_UNIFIED_CALCULATOR_SCOPE '+JSON.stringify({supported,atlasPages:Object.keys(scopedAtlas.pages).length}));
   // Long Range Cruise Control: display the same four source cells used by both interpolations.
   await calc.locator('#variant').selectOption('737-500@18500');
   await calc.locator('#operation-heading').selectOption('oeiFuel');
   await calc.locator('[name=mass_kg]').fill('50000');
   await calc.locator('[name=alt_ft]').fill('15000');
   await calc.locator('[name=apu_allowance]').selectOption('false');
   await calc.locator('#calculate').click();
   await calc.getByRole('tab',{name:'Path',exact:true}).click();
   const lrc=calc.locator('#original-chart .qrh-step').filter({hasText:'Long Range Cruise Control'});
   await lrc.locator('.qrh-markup').waitFor({timeout:15000});
   assert.equal(await lrc.getByAltText('Original QRH chart on PDF page 407, printed folio PI-QRH.12.8',{exact:true}).count(),1);
   assert.equal(await lrc.getByText('PI-QRH.12.8',{exact:true}).count(),1);
   assert.equal(await lrc.locator('.qrh-cell-hit').count(),20);
   assert.ok(await lrc.locator('.qrh-path').count()>=8);
   assert.match(await lrc.locator('.qrh-legend').innerText(),/48,000 kg \/ 14,000 ft: 86\.2% N1.*52,000 kg \/ 16,000 ft: 89\.5% N1/);
   assert.equal(await lrc.locator('.qrh-unmapped').count(),0);
   console.log('LIVE_UNIFIED_LRC_SOURCE_PATH '+JSON.stringify({pdf:407,weight:50000,alt:15000,sourceCells:4,markedFields:16}));
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   const routePath=async(variant,op,input,plates)=>{
    await calc.locator('#variant').selectOption(variant);
    await calc.locator('#operation-heading').selectOption(op);
    for(const [key,value] of Object.entries(input))await calc.locator('[name='+key+']').fill(String(value));
    await calc.locator('#calculate').click();
    await calc.getByRole('tab',{name:'Path',exact:true}).click();
    await calc.locator('#original-chart:not([aria-busy])').waitFor({timeout:20000});
    assert.equal(await calc.locator('#original-chart .qrh-markup').count(),plates);
    assert.equal(await calc.locator('#original-chart .qrh-unmapped').count(),0);
    await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   };
   await routePath('737-300W@20000','route:gear',{ground_nm:800,headwind_kt:20,alt_ft:14000,mass_kg:50000},3);
   await routePath('737-300@22000','route:diversion',{ground_nm:800,headwind_kt:0,alt_ft:14000,mass_kg:45000},3);
   console.log('LIVE_UNIFIED_FULL_PATH128 '+JSON.stringify({gearStages:3,diversionStages:3,aircraft:2}));
   // Reported Driftdown example, with original source imagery and marked cells at every stage.
   await calc.locator('#variant').selectOption('737-500@18500');
   await calc.locator('#operation-heading').selectOption('driftRange');
   assert.equal(await calc.locator('#qrh-chart').count(),0);
   await calc.locator('[name=start_kg]').fill('52500');
   await calc.locator('[name=ground_nm]').fill('350');
   await calc.locator('[name=headwind_kt]').fill('-20');
   await calc.locator('#calculate').click();
   assert.match(await calc.locator('#output .p-banner').innerText(),/Driftdown\/LRC Cruise Range Capability/i);
   await calc.getByRole('tab',{name:'Path',exact:true}).click();
   await calc.locator('#original-chart:not([aria-busy])').waitFor({timeout:20000});
   assert.equal(await calc.locator('#back-to-result').count(),0);
   assert.equal(await calc.locator('#original-chart .qrh-markup').count(),3,'wind, fuel and time must be marked');
   const windStage=calc.locator('#original-chart .qrh-step').filter({hasText:'Ground to Air Miles Conversion'});
   assert.match(await windStage.locator('.qrh-legend').innerText(),/282 NM.*377 NM/);
   assert.match(await windStage.innerText(),/329\.5/);
   assert.ok(await windStage.locator('.qrh-path').count()>=2);
   console.log('LIVE_UNIFIED_CALCULATOR_DRIFTDOWN_MARKS '+JSON.stringify({pdf:405,source:[282,377],exact:329.5,markedStages:3}));
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   // N1 opens at the base chart and applies secondary tables from the configurations.
   await calc.locator('#variant').selectOption('737-500@18500');
   await calc.locator('#operation-heading').selectOption('n1:CLB');
   assert.equal(await calc.locator('#qrh-chart').count(),0);
   await calc.locator('[name=alt_ft]').fill('0');
   await calc.locator('[name=tat_c]').fill('10');
   await calc.locator('#calculate').click();
   assert.equal(await calc.locator('#output .result').innerText(),'86.8%');
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   await calc.locator('[name=packs]').selectOption('OFF');
   await calc.locator('#calculate').click();
   assert.equal(await calc.locator('#output .result').innerText(),'87.3%');
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   await calc.locator('[name=anti_ice]').selectOption('engine_wing');
   await calc.locator('#calculate').click();
   assert.equal(await calc.locator('#output .result').innerText(),'85.4%');
   await calc.getByRole('tab',{name:'Path',exact:true}).click();
   await calc.locator('#original-chart:not([aria-busy])').waitFor({timeout:20000});
   assert.match(await calc.locator('#proof').innerText(),/Apply corrections to base N1/i);
   assert.match(await calc.locator('#proof').innerText(),/Packs OFF/);
   assert.match(await calc.locator('#proof').innerText(),/Engine and wing anti-ice/);
   console.log('LIVE_UNIFIED_CALCULATOR_N1_AUTO_CORRECTIONS '+JSON.stringify({base:86.8,packsOff:87.3,packsOffEngineWingAI:85.4}));
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   // A selected Driftdown chart must show both final metrics with equal emphasis.
   await calc.locator('#variant').selectOption('737-500@20000');
   await calc.locator('#operation-heading').selectOption('drift');
   await calc.locator('[name=start_kg]').fill('50000');
   await calc.locator('[name=isa_delta_c]').fill('0');
   await calc.locator('#calculate').click();
   const drift=await calc.locator('#output .calc-result-card').evaluateAll(cards=>cards.map(c=>{
    const value=c.querySelector('.result');
    return [c.dataset.metric,value.textContent,getComputedStyle(value).fontSize,c.scrollWidth<=c.clientWidth+1];
   }));
   assert.deepEqual(drift.map(v=>v.slice(0,2)),[['kias','208 kt'],['level_ft','21,850 ft']]);
   assert.equal(drift[0][2],drift[1][2]);
   assert.match(await calc.locator('#output .calc-result-label').first().innerText(),/737-500 \/ 20K/);
   assert.ok(drift.every(v=>v[3]),'Driftdown cards fit the mobile viewport');
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   // Reported scenario: select conditions rather than a source chart.
   await calc.locator('#variant').selectOption('737-500@18500');
   await calc.locator('#operation-heading').selectOption('landing:hyd_a');
   assert.equal(await calc.getByText('Chart type',{exact:true}).count(),0);
   assert.deepEqual(await calc.locator('#landing-landing_flaps option').evaluateAll(o=>o.map(x=>x.value)),['','15°','30°','40°']);
   await calc.locator('#landing-landing_flaps').selectOption('30°');
   await calc.locator('#landing-surface').selectOption('Dry');
   await calc.locator('#landing-braking').selectOption('MAX MANUAL');
   await calc.locator('#calculate').click();
   assert.match(await calc.locator('#output .p-banner').innerText(),/LOSS OF SYSTEM A[\s\S]*30°/);
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   // Replay the reported Flaps 15 / Dry landing chart at the mobile width.
   await calc.locator('#variant').selectOption('737-500@18500');
   await calc.locator('#operation-heading').selectOption('landing:normal');
   assert.equal(await calc.locator('#landing-landing_flaps').inputValue(),'');
   assert.equal(await calc.locator('#calculate').isDisabled(),true);
   await calc.locator('#landing-landing_flaps').selectOption('15°');
   await calc.locator('#landing-surface').selectOption('Dry');
   await calc.locator('#landing-braking').selectOption('MAX MANUAL');
   for(const [name,value] of Object.entries({mass_kg:50000,alt_ft:4000,headwind_kt:5,downhill_pct:1,above_chart_speed_kt:5,isa_delta_c:15})){
    await calc.locator('[name='+name+']').fill(String(value));
   }
   await calc.locator('#calculate').click();
   assert.equal(await calc.locator('#proof').isVisible(),false,'walkthrough must be explicitly opened');
   await calc.getByRole('tab',{name:'Path',exact:true}).click();
   await calc.locator('#original-chart .qrh-markup').first().waitFor({timeout:15000});
   assert.match(await calc.locator('#original-chart .qrh-work').last().innerText(),/= 3,385 ft/);
   await calc.locator('#original-chart .qrh-term').nth(1).click();
   assert.equal(await calc.locator('#original-chart .qrh-active-cell').getAttribute('data-term'),'1');
   const chart=calc.locator('#original-chart .qrh-scroll').first();
   const fit=()=>chart.evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,left:e.scrollLeft,marks:e.querySelectorAll('.qrh-cell-hit').length}));
   const fitted=await fit();
   assert.ok(fitted.marks>=8&&fitted.scroll<=fitted.width+1,'full original chart and its marks must fit on the mobile viewport');
   await calc.locator('#original-chart .qrh-zoom').first().click();
   const zoomed=await fit();
   assert.ok(zoomed.scroll>zoomed.width,'horizontal scrolling is available only after choosing Zoom in');
   await chart.evaluate(e=>{e.scrollLeft=e.scrollWidth});
   await calc.locator('#original-chart .qrh-zoom').first().click();
   const reset=await fit();
   assert.ok(reset.scroll<=reset.width+1&&reset.left===0,'Fit chart must restore every column and clear horizontal offset');
   console.log('LIVE_UNIFIED_CALCULATOR_MOBILE_CHART_FIT '+JSON.stringify({resultFt:3385,fitted,zoomed,reset}));
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   await calc.locator('#operation-heading').selectOption('brake');
   assert.equal(await calc.locator('#qrh-calculation').inputValue(),'Cooling time from brake-on speed');
   assert.equal(await calc.locator('[name=speed_source]').count(),0);
   assert.equal(await calc.locator('[name=corrected_kias]').count(),1);
   const compactGrid=()=>calc.locator('.calc-entry-grid').evaluate(el=>({
    columns:getComputedStyle(el).gridTemplateColumns.split(' ').length, fits:el.scrollWidth<=el.clientWidth+1
   }));
   assert.deepEqual(await compactGrid(),{columns:2,fits:true});
   const mobileSize=calc.viewportSize();
   await calc.setViewportSize({width:1250,height:850});
   assert.deepEqual(await compactGrid(),{columns:3,fits:true});
   await calc.setViewportSize(mobileSize);
   for(const [name,value] of Object.entries({mass_kg:55000,corrected_kias:80,alt_ft:4000,oat_c:15,taxi_miles:0,residual_million_ft_lb:0})){
    await calc.locator('[name='+name+']').fill(String(value));
   }
   await calc.locator('#calculate').click();
   await calc.getByRole('tab',{name:'Path',exact:true}).click();
   await calc.locator('#original-chart:not([aria-busy])').waitFor({timeout:15000});
   assert.equal(await calc.locator('#original-chart .qrh-markup').count(),4,'reference, adjustment, taxi rule and cooling each need independent marked crops');
   assert.equal(await calc.locator('#original-chart .qrh-step').filter({hasText:'Add taxi and residual energy'}).locator('.qrh-markup').count(),1);
   assert.match(await calc.locator('#original-chart .qrh-legend').allTextContents().then(x=>x.join(' ')),/10 M ft·lb → 19 min ground.*12 M ft·lb → 32 min ground/);
   assert.match(await calc.locator('#original-chart .qrh-work').last().innerText(),/19 \+ .* = 28\.1/);
   assert.ok(await calc.locator('#original-chart img').evaluateAll(imgs=>imgs.every(x=>x.complete&&x.naturalWidth>0)));
   await calc.getByRole('tab',{name:'Result',exact:true}).click();
   assert.equal(await calc.locator('#output .result').innerText(),'28 min');
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   await calc.locator('[name=taxi_miles]').fill('1');
   assert.equal(await calc.locator('#proof').isVisible(),false,'stale walkthrough must clear when inputs change');
   console.log('LIVE_UNIFIED_CALCULATOR_WALKTHROUGH '+JSON.stringify({groundMin:28.1,sourcePages:[397,398],markedCrops:4}));
   await calc.locator('#variant').selectOption('737-300W@22000');
   await calc.locator('#operation-heading').selectOption('route:diversion');
   assert.equal(await calc.locator('#qrh-chart').count(),0);
   for(const [name,value] of Object.entries({ground_nm:1200,headwind_kt:0,alt_ft:10000,mass_kg:45000})){
    await calc.locator('[name='+name+']').fill(String(value));
   }
   await calc.locator('#calculate').click();
   assert.match(await calc.locator('#output').innerText(),/Fuel\s+8,200 kg/);
   await calc.getByRole('tab',{name:'Path',exact:true}).click();
   await calc.locator('#original-chart:not([aria-busy])').waitFor({timeout:15000});
   assert.equal(await calc.locator('#original-chart img[src*="qrh-extra/740-"]').count(),3);
   assert.ok(await calc.locator('#original-chart img').evaluateAll(imgs=>imgs.every(x=>x.complete&&x.naturalWidth>0)));
   console.log('LIVE_UNIFIED_CALCULATOR_ROUTE '+JSON.stringify({variant:'737-300W@22000',fuelKg:8200,pdf:740}));
   await calc.getByRole('tab',{name:'Result',exact:true}).click();
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   await calc.locator('#operation-heading').selectOption('brake');
   await calc.locator('#qrh-calculation').selectOption('Cooling time from BTI');
   await calc.locator('[name=bti]').fill('3.2');
   await calc.locator('#calculate').click();
   assert.deepEqual(await calc.locator('#output .calc-result-card .result').allTextContents(),['32 min','3 min']);
   await calc.getByRole('tab',{name:'Data Entry',exact:true}).click();
   await calc.locator('[name=bti]').fill('6.3');
   await calc.locator('#calculate').click();
   assert.match(await calc.locator('#output').innerText(),/both adjacent zones/);
   assert.equal(await calc.locator('#output .calc-result-card').count(),0);
   console.log('LIVE_UNIFIED_CALCULATOR_STRICT_BTI');
   await calc.close();
   console.log('LIVE_UNIFIED_CALCULATOR_TOOLBAR '+JSON.stringify({mobile:true,calculator:box,secondaryActions:4}));
   // Load each seat's actual public CDU core, then exercise its PERF INIT key handler.
   const cduWeights=[];
   for(const seat of ['CAPT','FO']){
    const cdu=await ctx.newPage();
    try{
     await cdu.goto(new URL('./cdu-stage.html?seat='+seat,page.url()).href,{waitUntil:'domcontentloaded'});
     await cdu.waitForFunction(()=>window.CDU_ENGINE&&window.CDU_PAGES?.PERF_INIT&&window.B737CDUIdentInstallationV1,null,{timeout:20000});
     const result=await cdu.evaluate(()=>{
      const e=window.CDU_ENGINE, pages=window.CDU_PAGES,s=e.makeState('PERF_INIT');
      s.engineInstallation=window.B737CDUIdentInstallationV1.select({aircraftModel:'737-500W',engineVariant:'CFM56-3B1'});
      s.fmcOnGroundVerified=true;s.fmcPageInputs={fuel:{quality:'VALID',totalKg:10000}};
      const set=(i,value)=>{s.scratch=value;s.message='';e.press(s,pages,'LSK_L'+i);return s.message;};
      return {reg:s.engineInstallation.registration,zfw:set(3,'46.5'),derivedTow:set(3,'46.0'),directTow:set(1,'56.0')};
     });
     assert.deepEqual(result,{reg:'EP-FSG',zfw:'INVALID ENTRY',derivedTow:'INVALID ENTRY',directTow:'INVALID ENTRY'});
     cduWeights.push({seat,...result});
    }finally{await cdu.close();}
   }
   console.log('LIVE_UNIFIED_CDU_REGISTRATION_WEIGHT_LIMITS '+JSON.stringify(cduWeights));
   const selTemp=await page.evaluate(()=>{
    const api=window.B737PerformanceEngineV07;
    const constraints={model:'737-500',rating:20000,takeoffRating:20000,altFt:0,oatC:8};
    const run=(mode,patch)=>api.takeoff('OIII',mode,{...constraints,...patch});
    const full=run('TO',{}),equal=run('R-TO',{assumedC:8}),below35=run('R-TO',{assumedC:31});
    const absent=run('R-TO',{rating:18500,takeoffRating:18500,assumedC:40,allowProxy:false});
    return {full:full.n1Pct,equal:equal.n1Pct,mode:equal.mode,zero:equal.zeroReduction,below35:below35.mode,missing:absent.reason};
   });
   assert.ok(Number.isFinite(selTemp.full));
   assert.deepEqual(selTemp,{full:selTemp.full,equal:selTemp.full,mode:'TO',zero:true,below35:'R-TO',missing:'TAKEOFF_TABLE_FOR_SELECTED_RATING_UNAVAILABLE'});
   console.log('LIVE_UNIFIED_SEL_TEMP_BOUNDARY '+JSON.stringify(selTemp));
   const addedN1=await page.evaluate(()=>{
    const api=window.B737PerformanceEngineV07;
    const run=(opts,mode='TO')=>api.takeoff('OIII',mode,opts);
    const proxyInput={model:'737-500',rating:18500,takeoffRating:18500,altFt:3265,oatC:8,allowProxy:true};
    const proxy=run(proxyInput),reduced=run({...proxyInput,assumedC:32},'R-TO');
    const off=run({...proxyInput,pmc:'OFF',altFt:4000,allowProxy:false});
    const rated=run({model:'737-400',rating:23500,takeoffRating:23500,altFt:0,oatC:55,allowProxy:false});
    const classify=r=>({rating:r.rating,n1:Number(r.n1Pct?.toFixed(4)),mode:r.mode,estimated:r.estimated,source:r.source});
    return [proxy,reduced,off,rated].map(classify);
   });
   assert.deepEqual(addedN1,[
    {rating:18500,n1:89.8655,mode:'TO',estimated:true,source:'FCOM_500_18500_DERATE_SIM_PROXY'},
    {rating:18500,n1:89.1478,mode:'R-TO',estimated:true,source:'FCOM_500_18500_DERATE_SIM_PROXY'},
    {rating:18500,n1:90.38,mode:'TO',estimated:false,source:'QRH_737500_18500_TAKEOFF_PMC_OFF'},
    {rating:23500,n1:93.5,mode:'TO',estimated:false,source:'FCOM_TRAINING'}
   ]);
   console.log('LIVE_UNIFIED_NEW_RATING_SOURCES '+JSON.stringify(addedN1));


   // Exercise deployed trajectory and FMC owners with an EXEC'd route, 6t
   // quantity, no IRS fix, and two reserve/fuel alert outcomes.
   const groundFuel=await page.evaluate(()=>{
    const {B737FmcTrainingGuidanceV1:t,B737AvionicsFmcComputerV1:f}=window;
    if(!t||!f)return null;
    const origin='OIII',dest='OIMM';
    const make=degrees=>{
     const flight={routeActivated:true,routeRevision:1,active:{ORIGIN:origin,DEST:dest,TO1:'TEST1',ZFW:'43.0',RESERVES:'2.0',CI:'40',CRZ_ALT:'FL310'},activeNavFixEvidence:{
      ORIGIN:{lat:35,lon:51,elevationFt:3962},
      TO1:{ident:'TEST1',lat:35,lon:51+degrees/2},DEST:{lat:35,lon:51+degrees,elevationFt:3263}
     }};
     const g=t.create().evaluate(flight,{origin,destination:dest,connected:true},null,null,{power:true,positionValid:false,preflight:true,engines:2,fuelKg:6000,utcMs:Date.now()});
     return {reason:g.reason,authority:g.fmcTrackValid||g.fmcVerticalValid,tripKg:Math.round(g.performance?.requiredFuelKg),warnings:g.performance?.reserveWarnings};
    };
    const candidates=[16,17,18,19,20,21,22,23,24,26,29,32].map(make);
    return [candidates.find(x=>x.tripKg>4000&&x.tripKg<5100),candidates.find(x=>x.tripKg>5100)].filter(Boolean);
   });
   assert.equal(groundFuel?.length,2);
   assert.ok(groundFuel.every(x=>x.reason==='GROUND_ADVISORY_ONLY'&&x.authority===false));
   assert.ok(groundFuel[0].tripKg>4000&&groundFuel[0].tripKg<5100);
   assert.deepEqual(groundFuel[0].warnings,['USING RSV FUEL']);
   assert.ok(groundFuel[1].tripKg>5100);
   assert.deepEqual(groundFuel[1].warnings,['INSUFFICIENT FUEL','USING RSV FUEL']);
   console.log('LIVE_UNIFIED_GROUND_TRIP_FUEL '+JSON.stringify(groundFuel));
   await page.waitForFunction(()=>window.B737PhotoGauges&&window.B737MechanicalNumberWheelsV1,null,{timeout:15000});
   const altitudeDrum=await page.evaluate(()=>{
    const owner=window.B737PhotoGauges;
    const host=document.createElement('div'),inst=owner.createGauge(host,'altimeter');
    const read=n=>{
     inst.render({...owner.defaults,altitude:n,qnh:1013.25});
     const pair=host.querySelector('[data-rolling-count="5"] [data-altitude-wheel-pair="true"]');
     return pair?{pair:pair.children[1].textContent+pair.children[4].textContent,positions:pair.children.length,offset:Number(pair.getAttribute('transform').match(/translate\(0 (.+)\)/)[1])}:null;
    };
    return [read(11381),read(11390),read(11401),read(11390)];
   });
   assert.deepEqual(altitudeDrum.map(x=>[x?.pair,x?.positions]),[['80',6],['80',6],['00',6],['80',6]]);
   assert.ok(altitudeDrum[0].offset<altitudeDrum[1].offset);
   assert.equal(altitudeDrum[1].offset,altitudeDrum[3].offset);
   console.log('LIVE_UNIFIED_ALTITUDE_PAIRED_DRUM '+JSON.stringify(altitudeDrum));
   const speedDrum=await page.evaluate(()=>{
    const api=window.B737UnifiedSpeedTapeV1;
    const measured={quality:'VALID',origin:'SIMULATOR_TELEMETRY',receivedAtMs:1000,value:{source:'FLIGHT_SCENARIO_V1_TRAINING',casKt:198}};
    const scene={schema:'B737_FLIGHT_SCENARIO_STATE_V1',iasKt:201};
    const qualified=api.presentationCasSample(measured,scene,1100);
    const invalid=api.presentationCasSample({...measured,quality:'INVALID'},scene,1100);
    const track=api.createDisplayTrack();
    track.update(198,0);track.update(qualified,100);
    return {qualified,invalid,frames:[100,120,140,160,180,200].map(ms=>track.sample(ms).value)};
   });
   assert.equal(speedDrum.qualified,201);assert.equal(speedDrum.invalid,null);
   assert.equal(speedDrum.frames[0],198);assert.equal(speedDrum.frames.at(-1),201);
   assert.ok(speedDrum.frames.every((n,i,a)=>i===0||n>a[i-1]));
   console.log('LIVE_UNIFIED_SMOOTH_SPEED_DRUM '+JSON.stringify(speedDrum));
   await page.waitForFunction(()=>['CAPT','FO'].every(seat=>Number.isFinite(window.B737UnifiedSpeedTapeV1?.getView?.(seat)?.casKt)),null,{timeout:15000});
   const tapeRecovery=await page.evaluate(()=>{
    let now=100;const n=window.B737AvionicsDataNetworkV1.createNetwork({now:()=>now});
    const p=n.producer('ADC');const notices=[];
    n.subscribe('airdata.adc1',r=>notices.push(r.quality),{replay:false});
    const same=()=>p.publish('airdata.adc1',{casKt:0},{origin:'SIMULATOR_TELEMETRY'});
    same();now+=2100;const expired=n.read('airdata.adc1').quality;
    const valid=same().quality;now+=100;same();
    const visible=['CAPT','FO'].map(seat=>{
     const v=window.B737UnifiedSpeedTapeV1.getView(seat);
     const display=document.querySelector('[data-eadi-stage1-seat="'+seat+'"]');
     return {seat,valid:Number.isFinite(v.casKt),powered:display?.dataset.eadiPower==='true'};
    });
    return {expired,valid,notices,visible};
   });
   assert.deepEqual(tapeRecovery,{expired:'STALE',valid:'VALID',notices:['VALID','VALID'],visible:[{seat:'CAPT',valid:true,powered:true},{seat:'FO',valid:true,powered:true}]});
   console.log('LIVE_UNIFIED_SPEED_TAPE_SOURCE_RECOVERY '+JSON.stringify(tapeRecovery));




  }
  await page.waitForFunction(()=>window.B737PressurizationIntegration?.getSelected()==='CPCS'&&
   ['NORMAL','UNPOWERED'].includes(window.B737PressurizationIntegration.read('CPCS').controller.lifecycle),null,{timeout:30000});
  const initialCpcs=await page.evaluate(()=>window.B737PressurizationIntegration.read('CPCS'));
  assert.equal(initialCpcs.selectedMode,'AUTO');assert.equal(initialCpcs.operatingMode,'AUTO');
  assert.equal(initialCpcs.lamps.autoFail,false);assert.equal(initialCpcs.lamps.standby,false);
  assert.equal(initialCpcs.controller.autoFailureLatched,false);
  assert.equal(afterStart.scenario,requested,'Requested AGS must really load');
  assert.equal(initialCpcs.controller.lifecycle,mode==='fresh'?'UNPOWERED':'NORMAL','AGS must start with the correct CPCS power state');
  console.log('LIVE_CPCS_INITIAL '+JSON.stringify({mode,requested,actualPreset:afterStart.scenario,controller:initialCpcs.controller,lamps:initialCpcs.lamps,selectedMode:initialCpcs.selectedMode,operatingMode:initialCpcs.operatingMode}));
  if(mode==='fresh'){
   await page.evaluate(()=>{
    document.getElementById('overheadFrame').contentWindow.B737GuardOwner18.set('battery-master','ON',false);
   });
   await page.waitForFunction(()=>window.B737ISNCockpitV1.getElectricalState().config.batterySwitch===true,null,{timeout:15000});
   const battery=await page.evaluate(()=>window.B737PressurizationIntegration.read('CPCS'));
   assert.equal(battery.lamps.autoFail,false);assert.equal(battery.controller.autoFailureLatched,false);
   console.log('LIVE_CPCS_BATTERY '+JSON.stringify(battery.controller));
   await page.evaluate(()=>{
    const oh=document.getElementById('overheadFrame').contentWindow;
    oh.B737OverheadLights.setScenario({groundPowerAttached:true});
    // Scenario context alone does not change the bridge's switch signature.
    // Ask the existing bridge to resend context, as its normal startup handshake does.
    oh.postMessage({type:'b737:cockpit-command',action:'crew-sync-request',source:'LIVE_CPCS_SMOKE'},location.origin);
   });
   await page.waitForFunction(()=>window.B737ISNCockpitV1.getElectricalState().config.groundPowerAttached===true,null,{timeout:15000});
   await page.evaluate(()=>document.getElementById('overheadFrame').contentWindow.B737OverheadToggles.setScenarioSwitch('ground-power','ON'));
  }
  await page.waitForFunction(()=>window.B737PressurizationIntegration.read('CPCS').controller.lifecycle==='NORMAL',null,{timeout:15000});
  const before=await page.evaluate(()=>window.B737PressurizationIntegration.read('CPCS'));
  assert.equal(before.lamps.autoFail,false);assert.equal(before.controller.autoFailureLatched,false);
  await page.evaluate(()=>window.B737UnifiedAdvancedInstructorV1.setFailure('air.autoFail',true));
  await page.waitForFunction(()=>window.B737PressurizationIntegration.read('CPCS').lamps.autoFail===true&&
   window.B737SixPackLiveV1.snapshot().reasons['FO.AIR COND'].some(x=>(typeof x==='string'?x:x.id)==='PRESS:CPCS:AUTO_FAIL'),null,{timeout:10000});
  const failure=await page.evaluate(()=>window.B737PressurizationIntegration.read('CPCS'));
  assert.equal(failure.operatingMode,'STBY');assert.equal(failure.selectedMode,'AUTO');
  const recovered=await page.evaluate(()=>{
   const p=window.B737PressurizationIntegration;window.B737UnifiedAdvancedInstructorV1.setFailure('air.autoFail',false);
   const stillLatched=p.read('CPCS').lamps.autoFail;
   p.dispatch('CPCS',{type:'MODE',value:'STBY'});p.dispatch('CPCS',{type:'MODE',value:'AUTO'});
   return {stillLatched,output:p.read('CPCS')};
  });
  assert.equal(recovered.stillLatched,true);assert.equal(recovered.output.operatingMode,'AUTO');
  assert.equal(recovered.output.lamps.autoFail,false);assert.equal(recovered.output.lamps.standby,false);
  // Actual live CB persistence/refresh path: no fake power injection.
  const cbState=await page.evaluate(()=>{
   const network=window.B737UnifiedCB;
   const before=network.snapshot();
   if(network.available('press.autoAC')!==true)throw Error('AUTO AC breaker not available before test');
   const next=JSON.parse(JSON.stringify(before));next.breakers.push({id:'P6-4|CPCS|F1',pulled:true,tripped:false,fault:null});
   localStorage.setItem(window.B737UnifiedCircuitGatesV1.STORAGE,JSON.stringify(next));network.refresh();return before;
  });
  await page.waitForFunction(()=>window.B737PressurizationIntegration.read('CPCS').lamps.autoFail===true,null,{timeout:10000});
  const realPowerLoss=await page.evaluate(()=>window.B737PressurizationIntegration.read('CPCS'));
  assert.equal(realPowerLoss.controller.autoFailure.autoAcPowerLoss,true);
  await page.evaluate(before=>{
   const net=window.B737UnifiedCB;
   localStorage.setItem(window.B737UnifiedCircuitGatesV1.STORAGE,JSON.stringify(before));net.refresh();
   const p=window.B737PressurizationIntegration;
   p.dispatch('CPCS',{type:'MODE',value:'STBY'});p.dispatch('CPCS',{type:'MODE',value:'AUTO'});
  },cbState);
  await page.waitForFunction(()=>window.B737PressurizationIntegration.read('CPCS').controller.lifecycle==='NORMAL',null,{timeout:10000});
  await page.evaluate(()=>window.B737AircraftProfileStore.set({pressurization:'DCPCS'}));
  await page.waitForFunction(()=>window.B737PressurizationIntegration.getSelected()==='DCPCS');
  await page.evaluate(()=>window.B737AircraftProfileStore.set({pressurization:'CPCS'}));
  await page.waitForFunction(()=>{const o=window.B737PressurizationIntegration.read('CPCS');return o.controller.lifecycle==='NORMAL'&&!o.lamps.autoFail&&o.operatingMode==='AUTO'},null,{timeout:10000});
  console.log('LIVE_CPCS_EVIDENCE '+JSON.stringify({mode,requested,actualPreset:afterStart.scenario,initial:initialCpcs.controller,powered:before.controller,failure:failure.controller,powerLoss:realPowerLoss.controller,recovered:recovered.output.controller}));
  if(mode==='mobile'){
   await require('./cabin-pressure-browser-qa.cjs').verifyCabinPressure(page);
   await page.evaluate(()=>window.B737AircraftProfileStore.set({pressurization:'CPCS'}));
   await require('../cpcs-panel/browser-qa.cjs').verifyCpcsPanel(page);
  }
  await page.screenshot({path:'live-unified-'+mode+'-entry.png'});
  if(mode==='fresh'){
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.B737UnifiedWelcomeGateV2?.snapshot()?.canEnter===true&&document.querySelector('#unifiedWelcome')?.dataset.stage==='setup',null,{timeout:60000});
   assert.equal(await page.evaluate(()=>window.B737AircraftProfileStore.get().pressurization),'CPCS');
   await page.locator('#flightPreset').selectOption('RUNWAY_READY');
   await page.locator('#welcomeGroundState').selectOption('COLD_DARK');
   await page.locator('#unifiedWelcomeStart').click();
   await page.waitForFunction(()=>document.documentElement.dataset.unifiedWelcome==='entered',null,{timeout:60000});
   await page.waitForFunction(()=>window.B737PressurizationIntegration.read('CPCS').controller.lifecycle==='UNPOWERED',null,{timeout:15000});
   const refreshed=await page.evaluate(()=>window.B737PressurizationIntegration.read('CPCS'));
   assert.equal(refreshed.lamps.autoFail,false);assert.equal(refreshed.controller.autoFailureLatched,false);
   console.log('LIVE_CPCS_REFRESH '+JSON.stringify(refreshed.controller));
   await require('./irs-pos-init-browser-qa.cjs').verifyIrsPosEntry(page);
  }
  }catch(error){caseFailures.push({mode,error:String(error.stack||error)});console.error('LIVE_CPCS_CASE_FAILURE '+JSON.stringify(caseFailures.at(-1)));}finally{await ctx.close();}
 }
 assert.equal(caseFailures.length,0,'Live CPCS and welcome cases failed: '+JSON.stringify(caseFailures));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});


