'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../../..');
const {build}=require(path.join(root,'tools/ch11-cdu/qrh-oei-build.cjs'));
const ctx=vm.createContext({structuredClone});vm.runInContext(require('node:fs').readFileSync(path.join(root,'engine/fmc/trajectory-predictor-v1.js'),'utf8'),ctx);vm.runInContext(build(root),ctx);const api=ctx.B737QrhOeiV1;
test('all seven QRH variants, left/right symmetric table values, no cross-rating fallback',()=>{
 for(const variant of api.variants){
  const x={variant,massKg:55000,isa:10,altitudeFt:33000,engineAI:false,wingAI:false,packs:'AUTO',apuRunning:true,groundNm:400,headwindKt:0};
  const l=api.evaluate({...x,side:'LT'}),r=api.evaluate({...x,side:'RT'});
  assert.equal(l.quality,'QRH_SOURCE_ADVISORY',variant+':'+JSON.stringify(l.issues));
  assert.equal(l.operatingSide,'RT');assert.equal(r.operatingSide,'LT');assert.equal(l.drift.speedKt,r.drift.speedKt);assert.equal(l.drift.levelOffAltitudeFt,r.drift.levelOffAltitudeFt);
  assert.ok(l.pages.length);assert.equal(l.trip?.kind,'DRIFT_DOWN_PLUS_LRC',variant);assert.ok(l.trip?.fuelKg>0);assert.ok(l.trip?.timeMin>0);
 }
 assert.equal(api.evaluate({variant:'737-400@22000',massKg:55000,isa:10,side:'LT'}).quality,'FCOM_SOURCE_ADVISORY');
 assert.equal(api.failedSide({engines:{engine1:{running:false},engine2:{running:true}}},true),'LT');
 assert.equal(api.failedSide({engines:{engine1:{running:true},engine2:{running:false}}},true),'RT');
 assert.equal(api.failedSide({engines:{engine1:{running:false},engine2:{running:false}}},true),null);
 assert.equal(api.failedSide({engines:{engine1:{running:false},engine2:{running:true}}},false),null);
});
test('advisory CDU selection never arms EXEC and never changes aircraft state',()=>{
 const p=require('../../../cdu-standalone-v6/engine/ch11-performance-pages-v1');
 const s={page:'ENG_OUT',active:{CRZ_ALT:'FL330'},pending:{CI:'40'},scratch:'',fmcPageInputs:{engineOut:{options:{LT:{drift:{speedKt:230,levelOffAltitudeFt:19000},mct:{n1Pct:96.5}},RT:{drift:{speedKt:230,levelOffAltitudeFt:19000}}}}}};
 const core={addMessage(s,m){s.message=m},choose(s,p,v){s.page=v}};
 p.invoke(s,{},'LSK_L4',core);assert.equal(p.view(s).rows[1].valueL,'230KT');assert.equal(p.view(s).rows[2].valueL,'96.5');assert.deepEqual(s.pending,{CI:'40'});
 p.invoke(s,{},'LSK_R4',core);assert.equal(s.engineOutSide,'RT');assert.equal(p.view(s).rows[2].valueL,'');
 p.invoke(s,{},'LSK_R6',core);assert.equal(s.page,'CRZ');assert.deepEqual(s.pending,{CI:'40'});
});

test('QRH reference is side symmetric and unavailable with unmodeled bleed/anti-ice conditions',()=>{
 const x={variant:'737-300@20000',massKg:55000,isa:10,engineAI:false,wingAI:false,packs:'AUTO'};
 const l=api.calibration({...x,side:'LT'}),r=api.calibration({...x,side:'RT'});
 assert.ok(l&&r,'native level-off/MCT reference must be available');
 assert.equal(l.criterionFpm,100);assert.equal(l.n1Pct,r.n1Pct);assert.equal(l.altitudeFt,r.altitudeFt);
 assert.equal(api.calibration({...x,side:'LT',engineAI:true}),null);
});

test('400 supplemental source exact nodes and independent side-specific route projections',()=>{for(const [variant,expected] of [['737-400@22000',19800],['737-400@23500',22000]]){const x={variant,massKg:56000,isa:10,altitudeFt:33000,mach:.74,tatC:-20,packs:'AUTO',engineAI:false,wingAI:false,apuRunning:true,groundNm:400,headwindKt:0};const l=api.evaluate({...x,side:'LT'}),r=api.evaluate({...x,side:'RT'});assert.equal(l.drift.levelOffAltitudeFt,expected);assert.equal(l.drift.speedKt,220);assert.equal(l.drift.levelOffAltitudeFt,r.drift.levelOffAltitudeFt);assert.ok(l.mct.n1Pct>90);assert.ok(l.trip.fuelKg>0);assert.equal(l.trip.kind,'DRIFT_DOWN_PLUS_LRC');assert.equal(l.operatingSide,'RT');assert.equal(r.operatingSide,'LT');const q=api.point({...x,side:'LT',iasKt:220});assert.ok(q&&q.source==='FCOM_400_SUPPLEMENT');assert.equal(api.evaluate({...x,side:'LT',groundNm:10000}).trip,null);assert.equal(api.evaluate({...x,side:'LT',packs:null}).trip,null);}});

test('executed diversion refreshes OEI trip on both 400 ratings and inhibits gaps or stale destination',()=>{
 vm.runInContext(require('node:fs').readFileSync(path.join(root,'engine/afds/fmc-training-guidance-v1.js'),'utf8'),ctx);
 const G=ctx.B737FmcTrainingGuidanceV1;
 let packsKnown=true;
 ctx.B737UnifiedAvionicsNetworkV1={getSignal(k){const values={'pneumatics.state':{pack:{L:{operational:true,flow:'NORMAL'},R:{operational:true,flow:'NORMAL'}}},'antiice.state':{engineAntiIce:{engine1:false,engine2:false},wingAntiIce:false},'apu.state':{running:true},'fuel.quantity':{totalKg:5000}};return k==='pneumatics.state'&&!packsKnown?null:values[k]?{quality:'VALID',value:values[k]}:null;}};
 const f={lat:35,lon:50.1,altitudeFt:14000,radioAltitudeFt:13000,iasKt:220,tasKt:300,gsKt:300,trueHeadingDeg:90,trueTrackDeg:90,airborne:true,elapsedSec:10},m={values:{altitude:14000}},c={power:true,positionValid:true,variation:0,engines:1,failedSide:'LT',fuelKg:5000,utcMs:1700000000000};
 const session=(dest,lon,revision)=>({routeActivated:true,routeRevision:revision,originResetRevision:1,active:{ORIGIN:'AAAA',DEST:dest,TO1:'TEST',VIA1:'DIRECT',GW_CG:'54/20',FUEL:'5',CI:'40',RESERVES:'2',CRZ_ALT:'FL240',ISA_DEV:'10'},activeNavFixEvidence:{ORIGIN:{ident:'AAAA',lat:35,lon:50},TO1:{ident:'TEST',lat:35,lon:53},DEST:{ident:dest,lat:35,lon}}});
 const source=dest=>({connected:true,activeContext:{origin:'AAAA',destination:dest},active:{geometries:{},selections:{}}});
 try{
 for(const rating of [22000,23500]){
  ctx.B737AircraftProfileStore={get:()=>({aircraftModel:'737-400',ratingLbf:rating})};ctx.B737PerformanceEngineV07={selectedRating:()=>rating};
  const t=G.create(),s=session('BBBB',56,1),p=G.compile(s,source('BBBB'));
  packsKnown=true;const first=G.routeForecast(p,0,f,c);
  assert.equal(first.engineOut.variant,'737-400@'+rating);assert.equal(first.destination.ident,'BBBB');assert.ok(first.requiredFuelKg>0);assert.equal(first.actualFailedSide,'LT');
  packsKnown=false;assert.equal(G.routeForecast(p,0,f,c).destination,null,'changed actual bleed configuration invalidates cached trip');packsKnown=true;
  const before=t.evaluate(s,source('BBBB'),f,m,c);assert.equal(before.performance.destination.ident,'BBBB');
  const mod=t.evaluate({...s,pending:{DEST:'CCCC'}},source('BBBB'),f,m,c);assert.equal(mod.performance.destination.ident,'BBBB');
  assert.equal(t.evaluate(session('CCCC',58,2),source('BBBB'),f,m,c).reason,'EXECUTED_NAV_CONTEXT_MISMATCH');
  const after=t.evaluate(session('CCCC',58,2),source('CCCC'),f,m,{...c,failedSide:'RT'});assert.equal(after.performance.destination.ident,'CCCC');assert.equal(after.performance.actualFailedSide,'RT');assert.ok(after.performance.requiredFuelKg>first.requiredFuelKg);assert.equal(after.fmcVerticalValid,false);
  const gap={...p,legs:[...p.legs,{type:'GAP',reason:'ROUTE_DISCONTINUITY'}]};assert.equal(G.routeForecast(gap,0,f,c).destination,null);
 }
 }finally{delete ctx.B737AircraftProfileStore;delete ctx.B737PerformanceEngineV07;delete ctx.B737UnifiedAvionicsNetworkV1;}
});
