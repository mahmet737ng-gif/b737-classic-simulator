'use strict';
const assert=require('node:assert/strict');

async function verifyRteOrigin(page){
 const test=await page.context().newPage();
 try{
  await test.goto(new URL('./cdu-stage.html?seat=CAPT',page.url()).href,{waitUntil:'domcontentloaded',timeout:45000});
  await test.waitForFunction(()=>window.CDU_ENGINE&&window.CDU_PAGES?.RTE&&
   window.CDU_CH11_ROUTE_PAGES&&window.CDU_PROMPT_POLICY_V1,null,{timeout:20000});
  const result=await test.evaluate(()=>{
   const {CDU_ENGINE:e,CDU_PAGES:pages,CDU_CH11_ROUTE_PAGES:route,CDU_PROMPT_POLICY_V1:prompts}=window;
   const state=()=>Object.assign(e.makeState('RTE'),{chapter11RoutePages:true});
   const s=state(),keys=k=>e.press(s,pages,'CDU_CAPT_'+k),entry=(v,k)=>{s.scratch=v;keys(k);};
   const vals=()=>{const r=route.view(s).rows[0];return [r.valueL,r.valueR]};
   const before=vals(),staticBefore=pages.RTE.rows[0].map(c=>prompts.placeholder('RTE',c)),
    flags=['LSK_L1','LSK_R1'].map(k=>route.routeCell(s,k).required);
   keys('NEXT_PAGE');entry('ZABN','LSK_R1');keys('PREV_PAGE');
   const needsDest=!route.canActivate(s);
   entry('OIMM','LSK_R1');
   const activate=route.view(s).rows[5].valueR;
   keys('LSK_R6');const armed=s.routeActivationArmed===true;keys('EXEC');
   const after=vals(),active=s.routeActivated===true;
   entry('DELETE','LSK_R1');
   return {before,staticBefore,flags,needsDest,activate,armed,active,after,
    destination:s.active.DEST,origin:s.active.ORIGIN??'',deleteMessage:s.message};
  });
  assert.deepEqual(result,{before:['-----','□□□□'],staticBefore:['-----','□□□□'],flags:[false,true],
   needsDest:true,activate:'ACTIVATE>',armed:true,active:true,after:['-----','OIMM'],
   destination:'OIMM',origin:'',deleteMessage:'INVALID DELETE'});
  console.log('LIVE_UNIFIED_CDU_RTE_OPTIONAL_ORIGIN '+JSON.stringify(result));
 }finally{await test.close();}
}
module.exports={verifyRteOrigin};

