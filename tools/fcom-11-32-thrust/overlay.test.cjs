'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=process.env.S32_ROOT||path.resolve(__dirname,'../..');
const overlay=require('./overlay.cjs');
const legacy=require(path.resolve(root,'tools/at-n1-limit/overlay.cjs'));
const steady=require(path.resolve(root,'tools/steady-perf/thrust-context.cjs'));
const {bank}=require(path.resolve(root,'tools/n1-source-data/overlay.cjs'));
const PIN='159b868108df49f598c8c1ab620c610ad0f845e2';
const source=p=>process.env.S32_INPUT_LIVE?fs.readFileSync(path.join(process.env.S32_INPUT_LIVE,path.basename(p))):execFileSync('git',['show',PIN+':runtime/fast-unified/'+p],{cwd:root,maxBuffer:14e6});
const bytes=new Map([overlay.app,overlay.cdu,overlay.engine,bank].map(p=>[p,source(p)]));if(!process.env.S32_INPUT_LIVE){legacy.install(bytes);
bytes.set(overlay.engine,Buffer.from(steady.patchPerformance(String(bytes.get(overlay.engine)))));}
overlay.install(bytes);
function rig(){
 const profile={aircraftModel:'737-400',engineVariant:'CFM56-3B2'};
 let airborne=true,alt=29000,tat=-15,phase='CLIMB',record='VALID',running=2,toga='OFF',active={};
 const c=vm.createContext({
  structuredClone,
  B737AircraftProfileStore:{get:()=>profile},
  B737UnifiedFmc:{snapshot:()=>({active})},
  B737UnifiedTOGACh4V1:{getState:()=>({phase:toga,n1SelectedAfterArm:false})},
  B737UnifiedFlightScenarioV1:{getDiagnostics:()=>({active:true}),getState:()=>({icao:'OIII',airborne,phase:'AIRBORNE',altitudeFt:alt})},
  B737ISNCockpitV1:{getPropulsionSnapshot:()=>({engines:{engine1:{running:true},engine2:{running:running===2}}})},
  B737UnifiedAvionicsNetworkV1:{getSignalView:t=>{
   if(t==='airdata.adc1')return {quality:'VALID',value:{pressureAltitudeFt:alt,tatC:tat,satC:tat-10,casKt:250}};
   if(t==='fmc.computed')return {quality:record,value:{operational:true, failed:false,flightPhase:{phase,onGround:!airborne,quality:'TRAINING_OBSERVATION'}}};
   return null;
  }}
 });
 c.window=c;
 for(const p of [bank,'engine/performance/climb-tables-v05.js',overlay.engine,overlay.cdu,'cdu-standalone-v6/data/page-definitions.js'])vm.runInContext(String(bytes.get(p)??source(p)),c);
 return {c,p:c.B737PerformanceEngineV07, profile, edit:v=>{
  if('alt'in v)alt=v.alt;if('tat'in v)tat=v.tat;if('phase'in v)phase=v.phase;if('record'in v)record=v.record;
  if('airborne'in v)airborne=v.airborne;if('running'in v)running=v.running;if('toga'in v)toga=v.toga;if('active'in v)active=v.active;
 }};
}
test('real archived N1 engine uses FMC cruise on generic AIRBORNE, never the plant label or stale cruise',()=>{
 const {p,edit}=rig();
 const climb=p.coupledLimits();assert.equal(climb.mode,'CLB');assert.equal(climb.valid,true);
 edit({phase:'CRUISE'});
 const cruise=p.coupledLimits();assert.equal(cruise.mode,'CRZ');assert.equal(cruise.valid,true);
 assert.equal(cruise.atLimitPct,p.live('CRZ').n1Pct);
 edit({record:'STALE'});assert.equal(p.coupledLimits().mode,'CLB');
});
test('cruise on a variant with no CRZ chart withholds numeric N1; CLB and GA retain explicit priority',()=>{
 const {p,edit,profile}=rig();profile.aircraftModel='737-500';profile.engineVariant='CFM56-3B1';edit({phase:'CRUISE'});
 const cruise=p.coupledLimits();assert.equal(cruise.valid,false);assert.equal(cruise.selectedReferenceMode,'CRZ');
 assert.equal(cruise.reason,'CRUISE_LIMIT_VARIANT_NOT_EXTRACTED');assert.equal(cruise.atLimitPct,null);
 assert.equal(p.coupledLimits('CLB').mode,'CLB');
 edit({toga:'GA'});assert.equal(p.coupledLimits().selectedReferenceMode,'GA');
});
test('CDU CLB-2 key stages both MANUAL reference and derate; full CLB can be manually restored',()=>{
 const {c,p,edit}=rig();edit({alt:10000,tat:30,active:{CLB_DERATE:'CLB-2',N1_MANUAL_MODE:'CLB'}});
 assert.equal(p.coupledLimits().atLimitPct,p.live('CLB').n1Pct);
 edit({active:{CLB_DERATE:'CLB-2',N1_MANUAL_MODE:'CLB-2'}});
 const selected=p.coupledLimits();assert.equal(selected.mode,'R-CLB');assert.ok(selected.atLimitPct<p.live('CLB').n1Pct);
 edit({alt:15000,tat:20});assert.equal(p.coupledLimits().mode,'CLB');
 const core=c.CDU_ENGINE,state=core.makeState('N1_LIMIT');state.fmcOnGroundVerified=false;
 state.active.N1_MANUAL_MODE='CRZ';core.press(state,c.CDU_PAGES,'LSK_R6');
 assert.equal(state.pending.CLB_DERATE,'CLB-2');assert.equal(state.pending.N1_MANUAL_MODE,'CLB-2');
});
test('the real A/T bridge uses auto FMC reference in SPEED rather than forcing CLB',()=>{
 const code=fs.readFileSync(path.resolve(process.env.S32_AT_BRIDGE||path.join(root,'panel-mosaic-lab/cockpit/autothrottle-unified-v1.js')),'utf8');
 const start=code.indexOf(' function evaluateLimits(src){'),end=code.indexOf(' function notify(){',start);
 assert.ok(start>=0&&end>start);
 let requested;
 const fn=vm.runInNewContext(code.slice(start,end)+';evaluateLimits',{
  win:{B737PerformanceEngineV07:{coupledLimits:p=>{requested=p;return {mode:'CRZ'};}}},
  Servo:{resolveN1Limit:()=>({degraded:false})}
 });
 const src={mcp:{power:true,controls:{atArm:true},modes:{thrust:'FMC_SPD',vertical:'VNAV'}},flight:{airborne:true},engines:{engine1:{running:true,n1Percent:85}}};
 const packet=fn(src);assert.equal(packet.phase,'CRZ');assert.equal(requested,undefined);
 src.mcp.modes.thrust='N1';fn(src);assert.equal(requested,'CLB');
});
