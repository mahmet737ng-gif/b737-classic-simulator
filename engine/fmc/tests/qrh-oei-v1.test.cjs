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
