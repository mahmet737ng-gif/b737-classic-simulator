'use strict';
const assert=require('node:assert/strict');
async function verifyProgress(page){
 for(const [seat,width] of [['CAPT',1250],['FO',412]]){
  const p=await page.context().newPage();
  try{
   await p.setViewportSize({width,height:900});
   await p.goto(new URL('./cdu-stage.html?seat='+seat,page.url()).href,{waitUntil:'domcontentloaded',timeout:45000});
   await p.waitForFunction(()=>window.CDU_ENGINE&&window.CDU_CH11_PROGRESS_V2&&window.updateStage5View,null,{timeout:20000});
   await p.evaluate(()=>document.fonts.ready);
   const report=await p.evaluate(()=>{
    const now=Date.UTC(2026,11,18,9,15,0),e=window.CDU_ENGINE;
    const go=k=>{e.press(state,window.CDU_PAGES,'CDU_CAPT_'+k);window.updateStage5View();};
    const key=(value,k)=>{state.scratch=value;go(k);};
    const title=()=>[...document.querySelectorAll('.fmc-header-title,.fmc-header-count')].map(x=>x.textContent);
    Object.assign(state,{active:{ORIGIN:'OIMM',DEST:'OIII',FLIGHT:'SHI4311'},pending:{},routeActivated:true,routeRevision:3,chapter11RoutePages:true});
    const forecast={quality:'TRAINING_ESTIMATE',complete:false,active:{ident:'(3670)',index:0,etaMs:now+60000,fuelKg:5600},waypoints:[{ident:'MSD',etaMs:now+120000}]};
    state.fmcPageInputs={clockUtcMs:now,sequence:{origin:'OIMM',dest:'OIII',routeRevision:3,remainingLegs:[{ident:'(3670)',type:'ALTITUDE'},{ident:'MSD',type:'FIX'}]},
     fuel:{quality:'VALID',totalKg:5900},trainingPerformance:forecast,flightPhase:{onGround:false},
     position:{quality:'VALID'},motion:{trueTrackDeg:315,windFromDeg:345,windKt:20},
     airData:{quality:'VALID',pressureAltitudeFt:3450,tasKt:190,satC:8},
     guidance:{simulatorCoupled:true,routeProgress:{active:{ident:'(3670)',index:0,courseTrueDeg:315,distanceNm:1},next:{ident:'MSD',index:1,courseTrueDeg:290,distanceNm:28}},activeLeg:{crossTrackNm:.1}}};
    go('PROG');const one=title(),rows=[...document.querySelectorAll('.fmc-progress-grid')].slice(0,8).map(r=>[...r.children].map(c=>c.textContent));
    const fit=[...document.querySelectorAll('.fmc-progress-cell')].every(c=>{
     if(!c.textContent)return true;
     const r=document.createRange();r.selectNodeContents(c.firstChild);const x=r.getBoundingClientRect(),y=c.getBoundingClientRect();
     return x.left>=y.left-1&&x.right<=y.right+1;
    });
    const reverse=document.querySelector('.fmc-progress-reverse')?.textContent;
    go('NEXT_PAGE');const two=title();
    key('MSD','LSK_L1');const mod=title();key('0918.5','LSK_R1');go('EXEC');
    const active=title(),rta=state.active.RTA_TIME;
    const rtaInput=state.fmcPageInputs;
    rtaInput.rta={wpt:'MSD',time:rta,recommendedTakeoffMs:now+15000,etaMs:now+120000,windowFirstMs:now-60000,
     windowLastMs:now+60000,distanceNm:65,status:'ON TIME',errorSec:0};
    rtaInput.flightPhase.onGround=true;window.updateStage5View();
    const ground=document.querySelector('#fmc-lines').textContent;
    Object.assign(rtaInput.rta,{targetKt:250,targetMach:.633,speedRestriction:'250/10000',distanceNm:25,status:'EARLY',errorSec:-90});
    rtaInput.flightPhase.onGround=false;window.updateStage5View();
    const airborne=document.querySelector('#fmc-lines').textContent;
    go('LSK_L6');const limits=title();go('LSK_R6');const fromLimits=title();
    go('NEXT_PAGE');const three=title(),wind=document.querySelector('#fmc-lines').textContent;
    go('NEXT_PAGE');const wrap=title();
    return {one,rows,fit,reverse,two,mod,active,rta,ground,airborne,limits,fromLimits,three,wind,wrap};
   });
   assert.deepEqual(report.one,['FLT SHI4311 PROGRESS','1/3']);
   assert.deepEqual(report.rows[0],['FROM','ALT','ATA','FUEL']);assert.deepEqual(report.rows[2],['315°T','DTG','ETA','FUEL']);
   assert.deepEqual(report.rows[3],['(3670)','1','0916Z','5.6']);assert.deepEqual(report.rows[5],['MSD','28','','']);
   assert.deepEqual(report.rows[7],['OIII','','','']);assert.equal(report.reverse,'(3670)');assert.equal(report.fit,true);
   assert.deepEqual(report.two,['RTA PROGRESS','2/3']);assert.deepEqual(report.mod,['MOD RTA PROGRESS','2/3']);assert.deepEqual(report.active,['ACT RTA PROGRESS','2/3']);
   assert.match(report.ground,/RECMD T\/O/);assert.match(report.ground,/0915:15Z/);
   assert.match(report.ground,/FIRST--T\/O WINDOW---LAST/);assert.match(report.ground,/ON TIME/);
   assert.match(report.airborne,/250\/\.633/);assert.match(report.airborne,/250\/10000/);
   assert.match(report.airborne,/EARLY 01:30/);assert.match(report.airborne,/FIRST--RTA WINDOW---LAST/);
   assert.equal(report.rta,'091830');assert.equal(report.limits[1],'2/2');assert.deepEqual(report.fromLimits,report.active);
   assert.deepEqual(report.three,['FLT SHI4311 PROGRESS','3/3']);assert.match(report.wind,/345°\/ 20/);assert.match(report.wind,/R 10KT/);assert.match(report.wind,/190KT/);
   assert.deepEqual(report.wrap,report.one);
   console.log('LIVE_UNIFIED_CDU_PROGRESS_CH11 '+JSON.stringify({seat,width,fields:report.rows[3],clipping:!report.fit,rta:report.rta,pages:[report.one[1],report.two[1],report.three[1]]}));
  }finally{await p.close();}
 }
}
module.exports={verifyProgress};
