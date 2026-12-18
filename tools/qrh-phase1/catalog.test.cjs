'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {test}=require('node:test');
const c=JSON.parse(fs.readFileSync(path.join(__dirname,'catalog.json'),'utf8'));
test('one distinct original briefing per approved QRH training case',()=>{
 assert.equal(c.cases.length,140);assert.equal(c.excluded.length,3);
 assert.equal(new Set(c.cases.map(x=>x.id)).size,140);
 assert.equal(new Set(c.cases.map(x=>x.cueFa)).size,140);
 assert.equal(new Set(c.cases.map(x=>x.state.callsign)).size,140);
 assert.equal(new Set(c.cases.map(x=>x.phase)).size,11);
 assert.deepEqual(c.excluded.map(x=>x.id),['qrh06-ditching','qrh06-bomb-threat-specific-in-flight','qrh06-bomb-threat-specific-on-ground']);
 for(const x of c.cases){
  assert.match(x.briefingFa,/اولین واکنش شما چیست؟$/);
  for(const key of ['origin','destination','airport','runway','gear','engines','altitudeFt','iasKt','headingDeg','vsFpm','lat','lon','startTrigger'])assert.notEqual(x.state[key],undefined);
  assert.notEqual(x.state.origin,x.state.destination);
  assert.ok(Number.isInteger(x.pdfPage)&&x.pdfPage>=28&&x.pdfPage<=866);
  assert.ok(x.state.lat>26&&x.state.lat<38&&x.state.lon>48&&x.state.lon<61);
  if(x.state.airborne){
   assert.ok(x.state.altitudeFt>=4000&&x.state.altitudeFt<=37000);
   assert.ok(x.state.iasKt>=130&&x.state.iasKt<=300);
  }
  if(x.state.fromFix)assert.ok(x.state.toFix&&x.state.airway&&x.state.routePlan.some(r=>r.airway===x.state.airway));
  assert.equal(x.state.groundReferenceOnly,!x.state.airborne);
  assert.equal(Object.keys(x).some(k=>/checklist|procedure|solution|debrief|grading/.test(k)),false);
 }
});
test('BLEED TRIP OFF and specific model/crew variants remain explicit',()=>{
 const by=x=>c.cases.find(y=>y.id==='qrh06-'+x);
 const b=by('bleed-trip-off');
 assert.equal(b.section,'2.10');assert.equal(b.pdfPage,78);assert.equal(b.phase,'CRUISE');
 assert.deepEqual([b.state.origin,b.state.destination,b.state.airway,b.state.fromFix,b.state.toFix,b.state.altitudeFt,b.state.iasKt],['OIMM','OIAW','W6','EGPAT','TOVAK',31000,265]);
 assert.equal(by('engine-fire-or-engine-severe-damage-or-separation').state.nativeVariant,'ENG1_FIRE');
 assert.equal(by('pack-737-400').state.aircraft,'737-400');
 assert.equal(by('auto-fail-or-unscheduled-pressurization-change-analog').state.pressureController,'CPCS');
 assert.equal(by('auto-fail-or-unscheduled-pressurization-change-digital').state.pressureController,'DCPCS');
 assert.equal(by('fmc-fail-dual-fmc-airplanes').state.fmcConfiguration,'DUAL');
 assert.equal(by('engine-failure-or-shutdown').state.eventCondition,'TAKEOFF_ROLL_TRAINER_V1');
});
