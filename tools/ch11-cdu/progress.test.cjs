'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const pages=require('../../cdu-standalone-v6/engine/ch11-progress-v2.js');
const trainer=require('../../engine/afds/fmc-training-guidance-v1.js');
const session=require('../../panel-mosaic-lab/cockpit/cdu-session.js');
const time=Date.UTC(2026,11,18,23,48,30);
const h={sequence:s=>s.seq,visibleLegs:()=>[{ident:'AA'},{ident:'BB'}],modified:s=>s.mod===true};
const fixture=()=>({page:'PROG',subpage:1,routeActivated:true,routeRevision:3,active:{ORIGIN:'OIMM',DEST:'OIII',FLIGHT:'SHI4311'},pending:{},seq:{remainingLegs:[{ident:'AA',type:'FIX'},{ident:'BB',type:'FIX'}],lastPassed:{ident:'MSD',altitudeFt:18300,ataMs:time,fuelKg:5600}},fmcPageInputs:{
  clockUtcMs:time,irsReference:'L',airData:{quality:'VALID',satC:-40,pressureAltitudeFt:30000,tasKt:426},motion:{trueTrackDeg:90,windFromDeg:210,windKt:40},
  guidance:{simulatorCoupled:true,routeProgress:{active:{ident:'AA',index:0,courseTrueDeg:315,distanceNm:9},next:{ident:'BB',index:1,courseTrueDeg:50,distanceNm:44}},activeLeg:{crossTrackNm:.14},descent:true,vnavDeviationFt:12},
  radioUpdate:{left:{quality:'VALID',ident:'MSD',tuning:'M',frequencyMHz:113.3,usedForPosition:false}},
  flightPhase:{onGround:false,verticalPhase:'CLIMB'},fuel:{quality:'VALID',totalKg:5900},trainingPerformance:{quality:'TRAINING_ESTIMATE',complete:false,
  active:{ident:'AA',index:0,etaMs:time+5*60000,fuelKg:5230},waypoints:[{ident:'AA',etaMs:time+5*60000}],topOfClimb:{distanceNm:25,etaMs:time+7*60000}}}});
const cells=(v,i)=>v.rows[i].progressColumns.values.map(x=>x.text);
test('1/3 preserves each column for measured or forecast data; only active name is reverse',()=>{
 const s=fixture(),v=pages.view(s,h);
 assert.equal(v.title,'FLT SHI4311 PROGRESS');assert.deepEqual(cells(v,0),['MSD','FL183','2348Z','5.6']);
 assert.deepEqual(cells(v,1),['AA','9','2353Z','5.2']);assert.deepEqual(cells(v,2),['BB','44','','']);
 assert.deepEqual(cells(v,3),['OIII','','','']);assert.equal(v.rows[1].progressColumns.values[0].reverse,true);
 assert.equal(v.rows[4].labelL,'TO T/C');assert.equal(v.rows[4].valueL,'2355Z/ 25NM');assert.equal(v.rows[4].valueR,'5.9');
 assert.equal(v.rows[5].labelL,'WIND');assert.equal(v.rows[5].valueL,'210°/ 40KT');
 delete s.fmcPageInputs.motion.windKt;
 assert.equal(pages.view(s,h).rows[5].valueL,'MSD M113.30');
 s.mod=true;s.pending.DEST='OIFM';assert.deepEqual(cells(pages.view(s,h),3),['OIFM','','','']);
 s.fmcPageInputs.progressMod={key:'same-draft',origin:'OIMM',dest:'OIFM',routeRevision:3,destination:{ident:'OIFM',distanceNm:125,etaMs:time+5*60000,fuelKg:3300}};
 assert.deepEqual(cells(pages.view(s,{...h,modKey:()=>null}),3),['OIFM','','','']);
 assert.deepEqual(cells(pages.view(s,{...h,modKey:()=>'same-draft'}),3),['OIFM','125','2353Z','3.3']);
});
test('PROG 1 destination is always the RTE airport, with only matching ACT or MOD values',()=>{
 const s=fixture(),f=s.fmcPageInputs;
 s.active.DEST='KATL';
 f.trainingPerformance={quality:'TRAINING_ESTIMATE',complete:true,origin:'OIMM',dest:'KATL',routeRevision:3,
  active:{ident:'ENO'},next:{ident:'GVE'},destination:{ident:'KATL',distanceNm:606,eta:'1510Z',fuelKg:17600}};
 f.guidance.routeProgress={quality:'SIMULATED_ROUTE_GEOMETRY',dest:'KATL',routeRevision:3,complete:true,
  destination:{ident:'KATL',distanceNm:600,eta:'0110Z',fuelKg:9999}};
 const get=()=>pages.view(s,h);
 assert.deepEqual(cells(get(),3),['KATL','606','1510Z','17.6']);
 s.mod=true;s.pending.CI='30';assert.deepEqual(cells(get(),3),['KATL','606','1510Z','17.6']);
 f.trainingPerformance.destination={ident:'KOMA',distanceNm:99,eta:'1500Z',fuelKg:3900};
 assert.deepEqual(cells(get(),3),['KATL','600','','']);
 f.guidance.routeProgress.routeRevision=2;assert.deepEqual(cells(get(),3),['KATL','','','']);
 s.pending.DEST='KJFK';assert.deepEqual(cells(get(),3),['KJFK','','','']);
 f.progressMod={key:'draft',origin:'OIMM',dest:'KJFK',routeRevision:3,
  destination:{ident:'KJFK',distanceNm:505,eta:'0010Z',fuelKg:0}};
 const mod=pages.view(s,{...h,modKey:()=>'draft'});
 assert.deepEqual(cells(mod,3),['KJFK','505','0010Z','0.0']);
 assert.equal(mod.rows[3].progressColumns.labels[0].text,'MOD');
 assert.equal(cells(mod,1)[0],'ENO');assert.equal(cells(mod,2)[0],'GVE');
 assert.equal(mod.rows[1].progressColumns.values[0].reverse,true);
 s.routeActivated=false;assert.deepEqual(cells(pages.view(s,{...h,modKey:()=>'draft'}),3),['KJFK','','','']);
});
test('3/3 true wind components, SAT/ISA, XTK side and verified vertical path',()=>{
 const s=fixture();s.page='PROG2';s.subpage=3;let v=pages.view(s,h);
 assert.deepEqual(v.rows[0],{labelL:'TAILWIND',valueL:'20KT',labelR:'CROSSWIND',valueR:'R 35KT'});
 assert.equal(v.rows[1].valueR,'-40°C / +4°C');assert.equal(v.rows[2].valueL,'L 0.1NM');
 assert.equal(v.rows[2].valueR,'12 HI');assert.equal(v.rows[3].valueR,'426KT');
 s.fmcPageInputs.guidance.activeLeg.crossTrackNm=-100;s.fmcPageInputs.guidance.descent=false;
 v=pages.view(s,h);assert.equal(v.rows[2].valueL,'');assert.equal(v.rows[2].valueR,'');
});
test('RTA requests entered from eligible route, UTC precision, EXEC, delete and prior restore',()=>{
 const s=fixture();s.page='PROG2';s.subpage=2;const core={choose:(st,_,id)=>{st.page=id;st.subpage=1},addMessage:(st,m)=>st.message=m},pr=k=>pages.invoke(s,{},k,core,h);
 assert.equal(pages.view(s,h).rows[0].valueL,'------');s.scratch='ZZ';pr('LSK_L1');assert.equal(s.message,'NOT IN FLIGHT PLAN');
 s.scratch='AA';pr('LSK_L1');assert.equal(pages.view(s,h).title,'MOD RTA PROGRESS');assert.equal(s.pending.RTA_TIME,'235330');
 s.scratch='2353A';pr('LSK_R1');assert.equal(s.message,'INVALID ENTRY');
 s.scratch='0002.3';pr('LSK_R1');assert.equal(s.pending.RTA_TIME,'000218');assert.equal(pr('EXEC'),false);
 Object.assign(s.active,s.pending);s.pending={};assert.equal(pages.view(s,h).rows[0].valueR,'0002:18Z');
 s.scratch='DELETE';pr('LSK_L1');assert.equal(s.pending.RTA_WPT,'');assert.equal(pr('EXEC'),false);
 Object.assign(s.active,s.pending);s.pending={};assert.equal(pages.view(s,h).rows[5].valueR,'PRIOR RTA>');
 pr('LSK_R6');assert.equal(s.pending.RTA_WPT,'AA');pr('LSK_L6');assert.deepEqual([s.page,s.subpage],['PERF_LIMITS',2]);
 pr('LSK_R6');assert.deepEqual([s.page,s.subpage],['PROG2',2]);
});
test('RTA ground and airborne windows use PERF LIMIT trajectories with UTC rollover',()=>{
 const prev=globalThis.B737TrajectoryPredictorV1;
 try{
  globalThis.B737TrajectoryPredictorV1={solve:o=>{
   const cas=o.speedAt('CRUISE',17000,90,o.gw,null).targetKt,etaMs=o.nowMs+60000000/cas;
   return {quality:'TRAINING_ESTIMATE',complete:true,ready:true,waypoints:[{ident:'AA',etaMs,distanceNm:65}]};
  }};
  const plan={revision:3,origin:'OIMM',dest:'OIII',performance:{ZFW:'45',CRZ_ALT:'25000',CI:'40',RTA_WPT:'AA',RTA_TIME:'000500'},legs:[{type:'FIX',ident:'AA',lat:36,lon:59}],destinationPoint:{lat:36.4,lon:58.1,elevationFt:3700}};
  const frame={lat:36.3,lon:60,altitudeFt:3200,airborne:false,trueHeadingDeg:180},conditions={fuelKg:6500,engines:2,utcMs:time};
  const base=trainer.routeForecast(plan,0,frame,conditions);
  const x=trainer.progressRta(plan,0,frame,conditions,base);
  assert.ok(x.windowFirstMs<x.recommendedTakeoffMs&&x.recommendedTakeoffMs<x.windowLastMs);
  assert.equal(new Date(x.targetMs).toISOString(),'2026-12-19T00:05:00.000Z');
  const aloft={...frame,airborne:true,altitudeFt:12000};
  const y=trainer.progressRta(plan,0,aloft,conditions,trainer.routeForecast(plan,0,aloft,conditions),{quality:'TRAINING_ESTIMATE',targetKt:291,etaMs:x.targetMs});
  assert.equal(y.status,'ON TIME');assert.equal(y.targetKt,291);assert.ok(y.windowFirstMs<y.windowLastMs);assert.equal(y.recommendedTakeoffMs,null);
  assert.equal(trainer.progressRta(plan,0,aloft,conditions,{quality:'UNAVAILABLE'}),null);
 }finally{globalThis.B737TrajectoryPredictorV1=prev;}
});
test('sequenced RTA clears both seats, never removes route or consumes a stale event',()=>{
 const m=session.create(),state=fixture(),states={CAPT:state,FO:fixture()};
 state.active.RTA_WPT='AA';state.active.RTA_TIME='091530';state.active.TO1='AA';
 for(const key of ['CAPT','FO'])m.attach(key,{read:()=>states[key],write:v=>session.apply(states[key],v),refresh:()=>{}});
 const event={wpt:'AA',time:'091530',origin:'OIMM',dest:'OIII',routeRevision:3};
 assert.equal(m.completeRta({...event,routeRevision:2}),false);
 assert.equal(m.completeRta(event),true);assert.equal(m.completeRta(event),false);
 for(const st of Object.values(states)){assert.equal(st.active.RTA_WPT,undefined);assert.equal(st.active.RTA_PRIOR_WPT,'AA');assert.equal(st.active.TO1,'AA');assert.equal(st.routeRevision,3);}
});
test('SHI RTA ground/air rows, live UTC, stale ACT exclusion and full width labels',()=>{
 const s=fixture(),f=s.fmcPageInputs;
 s.page='PROG2';s.subpage=2;s.active.RTA_WPT='AA';s.active.RTA_TIME='235130';
 const t=(n)=>time+n*1000;
 f.rta={wpt:'AA',time:'235130',recommendedTakeoffMs:t(20),etaMs:t(200),windowFirstMs:t(-15),windowLastMs:t(60),distanceNm:65,status:'ON TIME',errorSec:0};
 f.flightPhase.onGround=true;
 let v=pages.view(s,h);
 assert.equal(v.rows[1].labelL,'');assert.equal(v.rows[1].valueR,'ON TIME');
 assert.equal(v.rows[2].labelL,'RECMD T/O');assert.equal(v.rows[2].valueL,'2348:50Z');assert.equal(v.rows[2].valueR,'2348:30Z');
 assert.match(v.rows[3].progressColumns.labels[0].text,/^DIST----TO AA +----ETA$/);
 assert.equal(v.rows[4].progressColumns.labels[0].text,'FIRST--T/O WINDOW---LAST');
 assert.equal(v.rows[5].progressColumns.labels[0].text,'------------------------');
 f.flightPhase.onGround=false;Object.assign(f.rta,{status:'EARLY',errorSec:-90,targetKt:250,targetMach:.633,speedRestriction:'250/10000',distanceNm:25});
 v=pages.view(s,h);
 assert.equal(v.rows[1].valueL,'250/.633');assert.equal(v.rows[1].valueR,'EARLY 01:30');
 assert.equal(v.rows[2].valueL,'250/10000');assert.equal(v.rows[4].progressColumns.labels[0].text,'FIRST--RTA WINDOW---LAST');
 f.rta.holdKt=210;f.rta.speedRestriction='210/HOLD';
 v=pages.view(s,h);assert.equal(v.rows[1].valueL,'210/HOLD');assert.equal(v.rows[2].valueL,'210/HOLD');
 f.rta.errorSec=7200;f.rta.status='LATE';assert.equal(pages.view(s,h).rows[1].valueR,'LATE 59:59');
 f.rta.time='235131';assert.equal(pages.view(s,h).rows[1].valueL,'');
 f.routeMatches=false;assert.equal(pages.view(s,h).rows[3].valueR,'');
});
test('sampled RTA command respects active limits and works in each modeled phase',()=>{
 const now=Date.UTC(2026,11,19,10,0,0), frame={airborne:true,altitudeFt:9000};
 const plan={performance:{RTA_WPT:'EPH',RTA_TIME:'101425',RTA_TOL:'15',CLB_MAX:'260/.700',CRZ_MAX:'260/.700',DES_MAX:'260/.700'}};
 const conditions={utcMs:now,engines:2},sel={targetKt:220,targetMach:.633,bounds:{min:210,max:260},source:'ECON'};
 for(const phase of ['CLIMB','CRUISE','DESCENT']){
  const forecast={quality:'TRAINING_ESTIMATE',ready:true,waypoints:[{ident:'EPH',index:0,distanceNm:65,etaMs:now+17*60000}],
   profile:[{phase,casKt:220,mach:.56,legIndex:0,rta:{nm:65,ft:9000,headKt:5,crossKt:15,isa:0,casLimit:245}}]};
  const r=trainer.rtaCommand(plan,0,frame,conditions,forecast,sel,{speed:245},phase);
  assert.ok(r.targetKt>220&&r.targetKt<=245);assert.ok(r.etaMs<forecast.waypoints[0].etaMs);
  assert.equal(r.time,'101425');assert.equal(r.toleranceSec,15);
  assert.equal(trainer.rtaCommand(plan,0,frame,{...conditions,engines:1},forecast,sel,{speed:245},phase),null);
  assert.equal(trainer.rtaCommand(plan,0,frame,conditions,{...forecast,profile:[]},sel,{speed:245},phase),null);
 }
});
