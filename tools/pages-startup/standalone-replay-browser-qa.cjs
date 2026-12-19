const assert=require('node:assert/strict');
async function probe(page,{airport='OIII',runway='29L',destination='OIMM',sid='DAXI1A',first='ORDOB'}={}){
 await page.waitForFunction(()=>window.CDU_SG_API&&window.B737CduSgBridgeV1?.isConnected(),null,{timeout:35000});
 const ctl=page.locator('#standalone-flight-controls'),snap=()=>page.evaluate(()=>window.B737StandaloneFlightV1.snapshot());
 await ctl.locator('[data-flight-airport]').selectOption(airport);
 await page.waitForFunction(r=>[...document.querySelector('[data-flight-runway]').options].some(o=>o.value===r),runway);
 await ctl.locator('[data-flight-runway]').selectOption(runway);await ctl.locator('[data-action="load"]').click();
 await page.waitForFunction(()=>window.B737StandaloneFlightV1?.snapshot().status==='READY');
 let v=await snap();assert.equal(v.loaded.airport,airport);assert.equal(v.loaded.runway,runway);
 assert.equal(v.flight.lat,v.loaded.lat);assert.equal(v.flight.lon,v.loaded.lon);
 assert.equal(v.flight.airborne,false);assert.equal(v.flight.iasKt,0);
 assert.equal(await page.evaluate(()=>state.irsPositionRequired),false);
 assert.equal(await page.evaluate(()=>state.preflightEvidence?.irs?.L.mode),'NAV');
 assert.equal(await page.evaluate(()=>state.fmcPageInputs?.position?.quality),'VALID');
 assert.equal(await page.evaluate(()=>window.B737UnifiedEfisSources.project().groundSpeed),0);
 const key=async(k,value)=>page.evaluate(([k,val])=>{if(val)state.scratch=val;send('CDU_CAPT_'+k);},[k,value??null]);
 assert.equal(await ctl.locator('[data-action="start"]').isDisabled(),true);
 const field=async(name,value)=>page.waitForFunction(([k,v])=>core.readValue(state,k,'RTE')===v,[name,value],{timeout:15000});
 await key('RTE');await key('LSK_L1',airport);await field('ORIGIN',airport);
 await key('LSK_R1',destination);await field('DEST',destination);
 await key('NEXT_PAGE');await key('LSK_R1',first);
 await page.waitForFunction(expected=>state.navFixEvidence?.TO1?.ident===expected,first,{timeout:15000});
 await key('DEP_ARR');await key('LSK_L1');
 await page.waitForFunction(()=>state.cduSgView?.mode==='CATALOG',null,{timeout:12000});
 const sel=async (ident,side)=>{const index=await page.evaluate(([ident,side])=>state.cduSgView?.[side]?.findIndex(x=>x.ident===ident),[ident,side]);if(index<0)return false;await key('LSK_'+(side==='left'?'L':'R')+(index+1));return true;};
 assert(await sel(runway,'right'),'runway visible');if(sid){await page.waitForTimeout(500);for(let n=0;n<6;n++){if(await sel(sid,'left'))break;await key('NEXT_PAGE');if(n===5)throw new Error('SID not found '+sid);}}
 await page.waitForFunction(([sid,airport])=>!sid||window.B737CduSgRouteV1.snapshot().selections?.['SID@'+airport]?.ident===sid,[sid,airport],{timeout:15000});
 await key('RTE');await key('LSK_R6');await key('EXEC');
 await page.waitForFunction(([origin,dest])=>state.routeActivated===true&&state.active.ORIGIN===origin&&state.active.DEST===dest,[airport,destination],{timeout:15000});
 await key('INIT_REF');if(await page.evaluate(()=>state.page)==='POS_INIT')await key('LSK_L6');
 if(await page.evaluate(()=>state.page)==='INDEX')await key('LSK_L3');
 await page.waitForFunction(()=>state.page==='PERF_INIT');await key('LSK_R1','FL250');await key('EXEC');
 await page.waitForFunction(()=>['25000','FL250'].includes(String(state.active.CRZ_ALT)));
 await ctl.locator('[data-rate]').selectOption('32');await ctl.locator('[data-action="start"]').click();
 await page.waitForFunction(()=>window.B737StandaloneFlightV1.snapshot().flight.iasKt>10,null,{timeout:20000});
 await page.waitForFunction(()=>window.B737StandaloneFlightV1.snapshot().flight.airborne,null,{timeout:35000});
 v=await snap();assert.ok(v.flight.iasKt>=140&&v.flight.pitchDeg>=5);assert.notEqual(v.flight.lon,v.loaded.lon);
 const prog=page.locator('#clickmap').getByRole('button',{name:'PROG',exact:true});await prog.click();
 assert.match(await page.locator('#fmc-lines').textContent(),/PROG/);
 try{
  await page.waitForFunction(()=>{const v=window.B737StandaloneFlightV1.snapshot();return /^CMD/.test(v.afds?.modes.autopilot)&&v.afds.modes.lateral==='LNAV'&&v.afds.modes.vertical==='VNAV';},null,{timeout:30000});
 }catch(error){
  console.error('STANDALONE FLIGHT DIAGNOSTIC',JSON.stringify(await page.evaluate(()=>({
   sim:window.B737StandaloneFlightV1.snapshot(),active:state.active,guider:state.fmcPageInputs?.guidance?.reason,forecast:state.fmcPageInputs?.trainingPerformance?.reason,
   engineTypes:[!!window.B737TrajectoryPredictorV1,!!window.B737TrajectoryPerformanceV2],remaining:state.fmcPageInputs?.sequence?.remainingLegs?.slice(0,5),selector:window.B737CduSgRouteV1.snapshot().active?.selections
  }))));
  throw error;
 }
 v=await snap();assert.ok(v.flight.radioAltitudeFt>=400);await ctl.locator('[data-action="pause"]').click();
 const frozen=await snap();await page.waitForTimeout(450);assert.equal((await snap()).flight.lat,frozen.flight.lat);
 const apos=await page.evaluate(()=>window.B737UnifiedEfisSources.project());
 assert.equal(apos.mapPosition.lat,frozen.flight.lat);
 assert.equal(apos.groundSpeed,frozen.flight.gsKt);
 console.log('RUNWAY TRAINER VERIFIED',JSON.stringify({airport,runway,sid,leg:v.guide.activeIdent,modes:v.afds.modes,ias:v.flight.iasKt,radioFt:v.flight.radioAltitudeFt}));
}
module.exports={verifyStandaloneReplay:probe,verifyStandaloneFlight:probe};
