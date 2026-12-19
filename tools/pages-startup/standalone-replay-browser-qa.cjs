'use strict';
const assert=require('node:assert/strict');
async function verifyStandaloneReplay(page){
 await page.waitForFunction(()=>window.CDU_SG_API&&window.B737CduSgBridgeV1?.isConnected(),null,{timeout:35000});
 const order=await page.evaluate(()=>['ehsi-svg','cdu-stage','efis-control-panel'].map(id=>document.getElementById(id).getBoundingClientRect().left));
 assert.ok(order[0]<order[1]&&order[1]<order[2],'EHSI/CDU/EFIS physical order');
 const key=async(k,value)=>page.evaluate(([k,val])=>{if(val)state.scratch=val;send('CDU_CAPT_'+k);},[k,value??null]);
 await key('RTE');await key('LSK_L1','OIII');await key('LSK_R1','OIMM');await key('NEXT_PAGE');await key('LSK_R1','ORDOB');
 await page.waitForFunction(()=>state.navFixEvidence?.TO1?.ident==='ORDOB',null,{timeout:12000});
 await key('DEP_ARR');await key('LSK_L1');
 await page.waitForFunction(()=>state.cduSgView?.mode==='CATALOG'&&state.cduSgView.right[2]?.ident==='29L',null,{timeout:12000});
 await key('LSK_R3');await key('RTE');await key('LSK_R6');await key('EXEC');
 const start=page.locator('[data-action="start"]');
 await start.click(timeout(10000));
 await page.locator('[data-rate]').selectOption('32');
 await page.locator('[data-action="pause"]').click();
 const display=page.locator('[data-replay-status]'),paused=await display.textContent();
 assert.match(paused,/PAUSED · ORDOB.*32×/);
 for(const offset of [2,5]){
  await page.locator('[data-action="jump"]').click();
  await page.locator('[data-offset="'+offset+'"]').click();
  assert.match(await display.textContent(),new RegExp('PAUSED · ORDOB · '+offset+'\\.0 NM'));
 }
 assert.ok(await page.locator('svg [data-standalone-replay="route"]').count());
 console.log('LIVE_STANDALONE_ROUTE_REPLAY · OIII 29L → ORDOB · 32× · 2/5 NM');
}
function timeout(ms){return {timeout:ms};}
module.exports={verifyStandaloneReplay};
