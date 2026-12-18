'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cduN1Message}=require('./overlay.cjs');
const {resolveN1Limit}=require('../../engine/afds/autothrottle-speed-servo-v1.js');
const good={valid:true,mode:'R-TO',atLimitPct:91.997};
const bad={valid:false,reason:'ASSUMED_TEMP_NOT_AVAILABLE'};
const root={B737ManualN1LiveV1:{getState:()=>({1:{automaticSource:'FMC',automaticPct:99,pulled:true}})}};
test('explicit invalid FMC packet triggers degraded limit, not a stale or manual CDU display',()=>{
 assert.deepEqual(resolveN1Limit(root,'TO','engine1',{packet:bad,measuredN1:28}),
 {pct:97,source:'TRAINING_ESTIMATE',degraded:true,reason:'ASSUMED_TEMP_NOT_AVAILABLE'});
 assert.deepEqual(resolveN1Limit(root,'TO','engine1',{packet:good,measuredN1:28}),
 {pct:91.997,source:'PERFORMANCE',degraded:false,reason:null});
});
test('N1 below 18 is per engine and must be measured, not inferred from absence',()=>{
 assert.equal(resolveN1Limit(root,'TO','engine1',{packet:good,measuredN1:17.99}).reason,'MEASURED_N1_BELOW_18_PERCENT');
 for(const n of [undefined,null,18,28])assert.equal(resolveN1Limit(root,'TO','engine2',{packet:good,measuredN1:n}).degraded,false);
});
test('different CDU data conditions do not imply the same fault',()=>{
 assert.equal(cduN1Message('ASSUMED_TEMP_NOT_AVAILABLE'),'NO SEL TEMP DATA');
 assert.equal(cduN1Message('ASSUMED_TEMP_OUTSIDE_ENVELOPE'),'INVALID ENTRY');
 assert.equal(cduN1Message('DEPARTURE_LOCATION_MISMATCH'),'CHECK ORIGIN');
});
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const pinned='159b868108df49f598c8c1ab620c610ad0f845e2';
const source=p=>execFileSync('git',['show',pinned+':runtime/fast-unified/'+p],{maxBuffer:10e6});
const {install,engine}=require('./overlay.cjs');
const appPath='cdu-standalone-v6/app.js',corePath='cdu-standalone-v6/engine/cdu-engine.js';
const bytes=new Map([appPath,corePath,engine].map(p=>[p,source(p)]));install(bytes);
function rig(installed='CFM56-3B3'){
 let session={ORIGIN:'OIII',OAT:'8'};
 const profile={aircraftModel:'737-500',engineVariant:installed};
 const context=vm.createContext({
  structuredClone,
  B737AircraftProfileStore:{get:()=>profile},
  B737UnifiedFmc:{snapshot:()=>({active:session})},
  B737UnifiedFlightScenarioV1:{getDiagnostics:()=>({active:true}),getState:()=>({icao:'OIII',airborne:false,altitudeFt:0,oatC:8})},
  B737UnifiedAvionicsNetworkV1:{getSignal:k=>k==='airdata.adc1'?{quality:'VALID',value:{pressureAltitudeFt:0,satC:8,casKt:0}}:null}
 });
 context.window=context;
 for(const p of ['engine/performance/n1-tables-v07.js','engine/performance/climb-tables-v05.js',engine,corePath,'cdu-standalone-v6/data/page-definitions.js','engine/config/cdu-ident-installation-v1.js'])vm.runInContext(String(bytes.get(p)??source(p)),context);
 const {CDU_ENGINE:core,CDU_PAGES:pages,B737PerformanceEngineV07:p}=context;
 const state=core.makeState('N1_LIMIT');state.engineInstallation=context.B737CDUIdentInstallationV1.select(profile);state.fmcOnGroundVerified=true;state.active.ORIGIN='OIII';state.active.OAT='8';
 const app=String(bytes.get(appPath)),start=app.indexOf('function cduN1Message('),end=app.indexOf('function n1EstimateV19(');
 assert.ok(start>=0&&end>start);
 Object.assign(context,{core,state,$:()=>null,parent:context,URLSearchParams,location:{search:'?seat=FO'}});
 vm.runInContext(app.slice(start,end),context);
 function enter(text){state.scratch=text;state.message='';core.press(state,pages,'LSK_L1');return state.message;}
 return {p,state,core,enter,session:s=>session=s};
}
test('same as actual OAT is accepted as full rated, never labelled RED, with no arbitrary 35 C floor',()=>{
 const r=rig();
 const full=r.p.takeoff('OIII','TO');
 assert.ok(Number.isFinite(full.n1Pct));
 assert.equal(r.enter('8'),'');assert.equal(r.state.active.SEL_TEMP,'8');
 const zero=r.p.takeoff('OIII','R-TO',{assumedC:8});
 assert.equal(zero.zeroReduction,true);assert.equal(zero.mode,'TO');assert.equal(zero.n1Pct,full.n1Pct);
 r.session({ORIGIN:'OIII',OAT:'8',SEL_TEMP:'8'});
 const act=r.p.coupledLimits('TO');assert.equal(act.mode,'TO');assert.equal(act.atLimitPct,full.n1Pct);
 assert.doesNotMatch(r.core.n1Rows(r.state,{takeoffN1:full.n1Pct,reduced:false}).rows[0].labelR,/RED/);
 assert.equal(r.enter('7'),'INVALID ENTRY');assert.equal(r.state.active.SEL_TEMP,'8');
 assert.equal(r.enter('31'),'');assert.equal(r.state.active.SEL_TEMP,'31');
 assert.equal(r.p.takeoff('OIII','R-TO',{assumedC:31}).mode,'R-TO');
 assert.equal(r.enter('10'),'INVALID ENTRY','do not bypass this chart minimum for actual reduced thrust');
});
test('native 500 / 18.5K keeps N1 unavailable and correctly distinguishes a missing full-rated table',()=>{
 const r=rig('CFM56-3B1');
 assert.equal(r.state.engineInstallation.ratingLbf,18500);
 assert.equal(r.enter('8'),'NO TAKEOFF N1 DATA');assert.equal(r.state.active.SEL_TEMP,'8');
 assert.equal(r.enter('40'),'NO TAKEOFF N1 DATA');assert.equal(r.state.active.SEL_TEMP,'8');
 for(const sel of ['', '8', '40']){
  r.session({ORIGIN:'OIII',OAT:'8',SEL_TEMP:sel});
  const act=r.p.coupledLimits('TO');assert.equal(act.valid,false);
  assert.equal(act.reason,'TAKEOFF_TABLE_FOR_SELECTED_RATING_UNAVAILABLE');
  assert.equal(resolveN1Limit(root,'TO','engine1',{packet:act,measuredN1:29}).degraded,true);
 }
});
