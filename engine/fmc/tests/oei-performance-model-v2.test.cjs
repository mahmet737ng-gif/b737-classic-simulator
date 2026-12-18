'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),fs=require('node:fs');
const root=path.resolve(__dirname,'../../..'),ctx=vm.createContext({structuredClone});
const {build}=require(path.join(root,'tools/ch11-cdu/qrh-oei-build.cjs'));
vm.runInContext(build(root),ctx);vm.runInContext(fs.readFileSync(path.join(root,'engine/flight/flight-scenario-core-v1.js'),'utf8'),ctx);
const api=ctx.B737QrhOeiV1,plant=ctx.B737FlightScenarioCoreV1;
const base={side:'LT',massKg:55000,isa:10,altitudeFt:33000,iasKt:220,engineAI:false,wingAI:false,packs:'AUTO',packCount:1,apuRunning:true};
test('seven independent source surfaces, symmetric and signed high-altitude performance',()=>{
 const db=api.database();assert.equal(db.variants.length,9);assert.equal(api.variants.length,7);assert.equal(api.supplementalVariants.length,2);
 for(const variant of api.variants){
  const x={...base,variant},p=api.point(x),r=api.point({...x,side:'RT'});
  assert.ok(p&&r,variant);assert.equal(p.thrustN,r.thrustN);assert.equal(p.signedExcessFpm,r.signedExcessFpm);
  assert.ok(p.mctExcessFpm<0,variant+':'+p.mctExcessFpm);assert.ok(p.sourcePages.length>=2);
  assert.ok(api.point({...x,n1Pct:70}).signedExcessFpm<p.signedExcessFpm);
  assert.ok(api.point({...x,gearExtension:1}).signedExcessFpm<p.signedExcessFpm);
  assert.ok(api.point({...x,bankDeg:25}).signedExcessFpm<p.signedExcessFpm);
  assert.ok(api.point({...x,flapActual:15}).signedExcessFpm<p.signedExcessFpm);
  const c=api.profile(x);assert.ok(c.rows.length>3,variant);assert.ok(c.finalAltitudeFt<base.altitudeFt);
  assert.ok(c.rows.every((p,i)=>!i||p.altitudeFt<c.rows[i-1].altitudeFt&&p.elapsedSec>c.rows[i-1].elapsedSec&&p.massKg<c.rows[i-1].massKg));
  assert.ok(c.fuelBurnKg>0&&c.groundNm>0);assert.equal(c.simulationOnly,true);
 }
 assert.equal(api.point({...base,variant:'737-400@20000'}),null);
});
test('source residual climb, weight/temperature/bleed and wind sensitivity',()=>{
 const x={...base,variant:'737-300@20000'},p=api.point(x);
 const ref=api.point({...x,altitudeFt:p.instantaneous100FpmAltitudeFt,iasKt:p.referenceSpeedKt});
 assert.ok(Math.abs(ref.mctExcessFpm-100)<.01,JSON.stringify(ref));
 assert.ok(api.point({...x,massKg:60000}).instantaneous100FpmAltitudeFt<p.instantaneous100FpmAltitudeFt);
 assert.ok(api.point({...x,isa:20}).instantaneous100FpmAltitudeFt<p.instantaneous100FpmAltitudeFt);
 assert.ok(api.point({...x,engineAI:true}).instantaneous100FpmAltitudeFt<p.instantaneous100FpmAltitudeFt);
 assert.ok(api.point({...x,packCount:2}).mctExcessFpm<p.mctExcessFpm);
 assert.ok(api.profile({...x,headwindKt:40}).groundNm<api.profile(x).groundNm);
 assert.equal(api.point({...x,apuRunning:true}).apuFuelKgHr,90);
});
test('actual plant reads same continuous surface on either running engine',()=>{
 for(const side of ['LT','RT']){
  const x={...base,side,variant:'737-300@20000'},p=api.point(x);
  const s=plant.newScenario({preset:'MANUAL',airport:'OIII',airborne:true,altitudeFt:x.altitudeFt,speedKt:x.iasKt,massKg:x.massKg,vsFpm:0});
  const eng=[{running:side==='RT',n1Percent:side==='RT'?p.mctN1Pct:0},{running:side==='LT',n1Percent:side==='LT'?p.mctN1Pct:0}];
  const r=plant.step(s,.1,{valid:true,engines:eng,gearExtension:0,oeiContext:x,ratedThrustLbf:20000}).propulsion;
  assert.equal(r.oeiPerformance.quality,'QRH_CALIBRATED_MODEL');assert.ok(r.signedExcessFpm<0);assert.equal(r.oeiPerformance.failedSide,side);
 }
});

test('heavy extension follows upper mass cells rather than extrapolating the light end',()=>{
 const x={...base,variant:'737-300@20000'};
 const a=api.point({...x,massKg:61000}),b=api.point({...x,massKg:65000}),c=api.point({...x,massKg:69000});
 assert.ok(a.instantaneous100FpmAltitudeFt>b.instantaneous100FpmAltitudeFt);
 assert.ok(b.instantaneous100FpmAltitudeFt>c.instantaneous100FpmAltitudeFt);
 assert.equal(c.provenance.anchor,'DERIVED_EXTENSION');
});

test('both 400 ratings use the same signed continuous model in the actual plant on either engine',()=>{
 for(const variant of api.supplementalVariants)for(const side of ['LT','RT']){
  const x={...base,variant,side,massKg:56000},p=api.point(x);
  assert.ok(p&&p.source==='FCOM_400_SUPPLEMENT');assert.ok(p.signedExcessFpm<0);
  const s=plant.newScenario({preset:'MANUAL',airport:'OIII',airborne:true,altitudeFt:x.altitudeFt,speedKt:x.iasKt,massKg:x.massKg,vsFpm:0});
  const eng=[{running:side==='RT',n1Percent:side==='RT'?p.mctN1Pct:0},{running:side==='LT',n1Percent:side==='LT'?p.mctN1Pct:0}];
  const r=plant.step(s,.1,{valid:true,engines:eng,gearExtension:0,oeiContext:x,ratedThrustLbf:Number(variant.split('@')[1])}).propulsion;
  assert.ok(r.signedExcessFpm<0);assert.equal(r.oeiPerformance.failedSide,side);
 }
});
