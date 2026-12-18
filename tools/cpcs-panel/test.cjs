'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const m=require('../../panel-mosaic-lab/cockpit/pressurization-oh22-model.js');
const c=require('../../engine/systems/cpcs-v5.js');
const controller=(system,id)=>m.config(system).controls.find(row=>row.id===id);
test('The three physical windows do not conflate selected and actual cabin altitude',()=>{
 const s=c.initial();
 const displays=m.config('CPCS').displays;
 assert.deepEqual(displays.map(d=>[d.field,d.group]),[['flightAltitudeFt',3],['landingAltitudeFt',2],['standbyCabinAltitudeFt',2]]);
 assert.equal(m.cpcsDigits(m.readDisplay('CPCS',displays[0],s)),'28000');
 assert.equal(m.cpcsDigits(200),'  200');
 assert.equal(m.cpcsDigits(0),'    0');
 assert.equal(m.cpcsDigits(-170),' -170');
 assert.equal(m.cpcsDigits(null),'     ');
 assert.equal(m.cpcsDigits(3.2),'     ');
});
test('CPCS concentric knobs send independent 10/1000-ft increments to the owner',()=>{
 for(const id of ['landing-alt','standby-alt']){
  const knob=controller('CPCS',id);
  const init=c.initial();
  const relative=(state,direction,coarse)=>c.apply(state,{type:'ALTITUDE_STEP',key:knob.key,direction,coarse});
  let s=relative(init,1,false);
  assert.equal(s.settings[knob.key],10);
  s=relative(s,1,true);
  assert.equal(s.settings[knob.key],1010);
  s=relative(relative(s,-1,false),-1,true);
  assert.equal(s.settings[knob.key],0);
  assert.equal(m.stepAltitude(knob,-990,-1,{coarse:true}),-1000);
  assert.equal(m.stepAltitude(knob,14000,1),14000);
 }
 assert.equal(m.stepAltitude(controller('CPCS','flight-alt'),28000,1),28500);
 assert.equal(m.stepAltitude(controller('DCPCS','landing-alt'),0,1,{coarse:true}),50);
 assert.equal(m.validate(),true);
});
test('Existing DB raster and exact published placard values, including repeated 5.0',()=>{
 const r=path.join(__dirname,'../..'),p=require('./overlay.cjs');
 const bytes=fs.readFileSync(path.join(r,p.atlas));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),p.ATLAS_SHA);
 assert.equal(bytes.subarray(8,12).toString(),'WEBP');
 assert.deepEqual(m.cpcsPlacard.slice(10,14),['5.0','5.0','5.1','5.6']);
 assert.equal(m.cpcsPlacard.length,20);
 const C='panel-mosaic-lab/cockpit/';
 const bundle=C+'desktop-bundle-90bf28e49f7aba34.js';
 const shipped=new Map(['pressurization-oh22.js','pressurization-oh22-model.js','pressurization-oh22.css'].map(f=>[C+f,Buffer.from('pinned')]));
 shipped.set(bundle,Buffer.from("drag='.oh22-dcpcs-altitude-knob';wheel='.oh22-dcpcs-altitude-knob';"));
 p.install({bytes:shipped,root:r});
 assert.deepEqual(shipped.get(p.atlas),bytes);
 assert.equal(String(shipped.get(bundle)).match(/oh22-cpcs-database-knob/g).length,2);
});
