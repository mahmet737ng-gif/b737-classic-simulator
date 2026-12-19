'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./runtime.js');
const P=require('../../gateway/runtime/fast-unified/engine/systems/pneumatics-v6.js'),Flight=require('../../engine/flight/flight-scenario-core-v1.js');
const bleed={id:'qrh06-bleed-trip-off',phase:'CRUISE',title:'BLEED TRIP OFF',section:'2.10',chapter:'Air Systems',
 briefingFa:'پرواز داستانی',cueFa:'چراغ سمت چپ',state:{origin:'OIMM',airborne:true,lat:34.8,lon:54.1,altitudeFt:30000,iasKt:278,headingDeg:231,vsFpm:0,gear:'UP',flaps:0,engines:'BOTH_RUNNING',apu:'OFF',autopilot:'CMD',autothrottle:'ARMED'}};
function harness(){
 let pneum=P.replay([{type:'SENSOR',key:'onGround',value:false},{type:'SENSOR',key:'flapsUp',value:true}]),flight,st,before={};
 const events=[];
 const w={document:{documentElement:{dataset:{unifiedWelcome:'entered'}}},setTimeout,location:{search:''},
 B737ISNCockpitV1:{getPneumaticState:()=>pneum,getPressurizationAir:()=>P.derive(pneum).toPressurization,getPneumaticOutput:()=>P.derive(pneum),sendPneumatic:a=>{events.push(a);pneum=P.apply(pneum,a);return P.derive(pneum);}},
 B737UnifiedFlightScenarioV1:{loadScenario:c=>flight=Flight.newScenario(c),pause:p=>events.push(p),getState:()=>flight,getDiagnostics:()=>({active:!!flight})},
 B737PoweredGeneralPresetsV1:{applyCruise:(x,o)=>{assert.equal(o.qrhPhase1,true);st={state:x.preset,settled:true,coreReady:true};},getStatus:()=>st||before}};
 return {w,events};
}
test('load real scenario position before independent owner-triggered BLEED TRIP OFF, without shadow faults',async()=>{
 const {w,events}=harness(),session=T.create(w);
 assert.throws(()=>session.cue(bleed),/کابین/);
 await session.load(bleed);
 assert.equal(session.prepared(bleed.id),true);assert.deepEqual(events,[true]);
 const st=w.B737UnifiedFlightScenarioV1.getState();assert.equal(st.lat,bleed.state.lat);assert.equal(st.iasKt,bleed.state.iasKt);
 const pneu=w.B737ISNCockpitV1;assert.equal(pneu.getPneumaticOutput().lamps.bleedTrip1,false);
 assert.equal(session.cue(bleed).kind,'NATIVE_CONFIRMED');
 const out=pneu.getPneumaticOutput();assert.equal(out.lamps.bleedTrip1,true);assert.equal(out.lamps.bleedTrip2,false);
 assert.equal(out.bleed.engine1ValveOpen,false);assert.equal(out.bleed.engine2ValveOpen,true);
 assert.throws(()=>session.cue(bleed),/قبلاً/);
});
test('unknown, mismatched and unready conditions never write an owner command',()=>{
 const {w,events}=harness();
 assert.equal(T.activateCue(w,'qrh06-emergency-descent').kind,'INSTRUCTOR_ONLY');
 assert.equal(T.activateCue(w,'qrh06-pack-737-400').kind,'WRONG_FAMILY');
 assert.equal(T.activateCue(w,{id:'qrh06-engine-fire-or-engine-severe-damage-or-separation',state:{nativeVariant:'SEPARATION'}}).kind,'INSTRUCTOR_ONLY');
 assert.equal(T.activateCue(w,{...bleed,state:{...bleed.state,nativeCue:false}}).kind,'INSTRUCTOR_ONLY');
 assert.equal(T.plan({...bleed,state:{...bleed.state,gear:'DOWN'}}).kind,'INSTRUCTOR_ONLY');
 assert.equal(T.plan({...bleed,state:{...bleed.state,origin:'XXXX'}}).kind,'INSTRUCTOR_ONLY');
 w.location.search='?crewRoom=ABCD';assert.throws(()=>T.activateCue(w,bleed),/محلی/);assert.deepEqual(events,[]);
});
test('catalog rejects missing and duplicate records and validates all 140 original Persian briefs',()=>{
 const cases=Array.from({length:140},(_,i)=>({...bleed,id:'qrh06-case-'+i}));
 const d={schema:'TEST_ONLY',cases};
 assert.equal(T.validate(d).cases.length,140);
 assert.throws(()=>T.validate({...d,cases:cases.slice(1)}));
 assert.throws(()=>T.validate({...d,cases:[cases[1],...cases.slice(1)]}));
});
test('actual pinned powered engine is adjusted only for explicit QRH cru​​ise context',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const {setCruiseContext}=require('./overlay.cjs');
 const src=fs.readFileSync(path.join(__dirname,'../../gateway/runtime/fast-unified/panel-mosaic-lab/cockpit/powered-general-presets-v1.js'),'utf8');
 const modified=setCruiseContext(src);new Function(modified);
 assert.match(modified,/qrhPhase1\?Math\.round\(state\.iasKt\):279/);
 assert.match(modified,/qrhPhase1\?Math\.round\(targetAltitudeFt\?\?state\.altitudeFt\):30000/);
});
test('ON_LOAD waits for a verified baseline then gives the same one-click native owner cue',async()=>{
 const {w,events}=harness(),session=T.create(w);
 const x={...bleed,state:{...bleed.state,startTrigger:'ON_LOAD'}};
 assert.equal((await session.load(x)).kind,'NATIVE_CONFIRMED');
 assert.deepEqual(events,[true,{type:'SENSOR',key:'bleed1Overlimit',value:true},false]);
 assert.equal(session.used(),true);
});
test('clean climb and descent require rate plus a genuine MCP target in that direction',()=>{
 const mk=(phase,vsFpm,mcpAltitudeFt)=>({...bleed,phase,state:{...bleed.state,vsFpm,mcpAltitudeFt}});
 assert.equal(T.plan(mk('CLIMB',1100,33000)).config.vsFpm,1100);
 assert.equal(T.plan(mk('DESCENT',-800,27000)).config.vsFpm,-800);
 assert.equal(T.plan(mk('CLIMB',1100,30000)).kind,'INSTRUCTOR_ONLY');
 assert.equal(T.plan(mk('DESCENT',-800,33000)).kind,'INSTRUCTOR_ONLY');
});
test('cruise baseline cannot silently substitute the preset for single-engine or manual flight',()=>{
 for(const notMatching of [{engines:'ENG1_OFF'},{apu:'RUNNING'},{autopilot:'OFF'},{autothrottle:'OFF'}])
  assert.equal(T.plan({...bleed,state:{...bleed.state,...notMatching}}).kind,'INSTRUCTOR_ONLY');
});

test('all 140 designs match exact QRH case IDs and clearly classify non-fault scenarios',()=>{
 const fs=require('node:fs');const {attachFaultDesign}=require('./overlay.cjs');
 const data=attachFaultDesign(require('./catalog.json'),fs.readFileSync(require('node:path').join(__dirname,'fault-design.txt'),'utf8'));
 assert.equal(T.validate(data).cases.length,140);
 const find=id=>data.cases.find(x=>x.id==='qrh06-'+id).failure;
 assert.equal(find('emergency-descent').kind,'PROCEDURE');assert.equal(find('dual-bleed').kind,'CONFIGURATION');
 assert.match(find('bleed-trip-off').downstream,/opposite pack/);
 assert.equal(T.activateCue(harness().w,'qrh06-wheel-well-fire').kind,'INSTRUCTOR_ONLY');
});
test('a time-driven component failure resumes simulation and only succeeds after physical readback',async()=>{
 const id='qrh06-cabin-altitude-warning-or-rapid-depressurization',events=[];
 let active=null,stepped=false;
 const w={location:{search:''},setTimeout:f=>setTimeout(f,1),B737PressurizationIntegration:{
  getSelected:()=>'DCPCS',rapidLeakExercise:()=>active,read:()=>({operatingMode:'AUTO',lamps:{autoFail:false},
   physical:{trainingLeakAreaM2:active?.areaM2||0,cabinPressurePa:stepped?74000:75000,cabinAltitudeFt:stepped?7800:7600,
    cabinRateFtMin:stepped?1500:0,differentialPsid:stepped?7.3:7.5}}),
  startRapidLeakExercise:()=>{events.push('inject');active={id:'CABIN_PRESSURE_BOUNDARY_LEAK',areaM2:.006,baselinePressurePa:75000,baselineAltitudeFt:7600,baselineDifferentialPsid:7.5};return active;}
 }};
 const result=T.activateCue(w,id,{onCommitted:()=>events.push('committed'),resume:()=>{events.push('resume');stepped=true;}});
 assert.equal(typeof result.then,'function');assert.equal((await result).kind,'NATIVE_CONFIRMED');
 assert.deepEqual(events,['inject','committed','resume']);
});
test('live route load has to pass readback before ON_LOAD failure command',async()=>{
 const {w,events}=harness();
 const x={...bleed,state:{...bleed.state,startTrigger:'ON_LOAD'}};
 const owner={prepare:async()=>{events.push('nav checked');return {id:1};},load:async()=>{events.push('CDU EXEC verified');return {revision:1};},confirm:()=>true};
 const s=T.create(w,{requireRoute:true,routeOwner:owner});
 assert.equal((await s.load(x)).kind,'NATIVE_CONFIRMED');
 assert.deepEqual(events,['nav checked',true,'CDU EXEC verified',{type:'SENSOR',key:'bleed1Overlimit',value:true},false]);
 const y=harness(),failed=T.create(y.w,{requireRoute:true,routeOwner:{...owner,load:async()=>{throw Error('CDU mismatch');}}});
 await assert.rejects(failed.load(x),/CDU mismatch/);assert.deepEqual(y.events,[true]);
 assert.throws(()=>failed.cue(x),/CDU route/);
});
