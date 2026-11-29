'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=__dirname;
const model=require('./engine-start-lever-model.js');
const assembly=require('./assembly.json');
const pedestal=assembly.regions.find(r=>r.id==='pedestal');
const throttle=pedestal.placements.find(p=>p.id==='throttle-quadrant');
const webp=fs.readFileSync(path.join(root,'../..',throttle.asset));
assert.equal(webp.subarray(0,4).toString(),'RIFF');
assert.equal(webp.subarray(8,12).toString(),'WEBP');
assert.deepEqual(assembly.assets[throttle.asset].dimensions,[model.SOURCE.width,model.SOURCE.height]);
assert.deepEqual(throttle.sourceWindow,model.SOURCE.window);
const plate={x:throttle.x,y:throttle.y,w:throttle.w,h:throttle.h};
for(const device of ['engine1','engine2']){
 const rest=model.placement(plate,device,'CUTOFF');
 const active=model.placement(plate,device,'IDLE');
 for(const spot of [rest,active]){
  assert.ok(spot.left>=plate.x&&spot.left+spot.width<=plate.x+plate.w);
  assert.ok(spot.top>=plate.y&&spot.top+spot.height<=plate.y+plate.h);
 }
 assert.ok(active.top<rest.top,'moving start lever forward to IDLE');
 const scale=plate.w/model.SOURCE.window.w;
 assert.ok(Math.abs(active.top+active.height/2-(plate.y+model.SLOT_TRACK.top*scale))<1e-9,'IDLE grip center reaches the upper slot stop');
 assert.ok(Math.abs(rest.top+rest.height-(plate.y+model.SLOT_TRACK.bottom*scale))<1e-9,'CUTOFF touches bottom of slot');
}
const first=model.placement(plate,'engine1','CUTOFF');
const second=model.placement(plate,'engine2','CUTOFF');
assert.ok(Math.abs(first.left+first.width-second.left)<1e-9,'Paired grips touch without overlap');
assert.throws(()=>model.placement(plate,'engine3','IDLE'));
assert.throws(()=>model.placement({...plate,w:900},'engine1','IDLE'),/crop/);
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const host=fs.readFileSync(path.join(root,'isn-cockpit.js'),'utf8');
const handles=fs.readFileSync(path.join(root,'engine-start-levers.js'),'utf8');
for(const file of ['engine-start-lever-model.js','engine-start-levers.js'])assert.ok(html.includes(file),file);
const originalCss=fs.readFileSync(path.join(root,'engine-start-levers.css'),'utf8');
const mountedCss=fs.readFileSync(path.join(root,'unified-css-safe-02-v1.css'),'utf8');
assert.ok(html.includes('unified-css-safe-02-v1.css?v=BOOT-SAFE-0001'));
const leverCss=mountedCss.match(/\/\* BEGIN engine-start-levers\.css ([a-f0-9]{40}) \*\/\s*([\s\S]*?)\s*\/\* END engine-start-levers\.css \*\//);
assert.ok(leverCss,'Engine start lever CSS must be in mounted CSS bundle');
assert.equal(leverCss[2].trim(),originalCss.trim());
assert.ok(host.includes('b737:engine-start-lever-command'));
assert.ok(host.includes('b737:engine-start-lever-state'));
assert.ok(handles.includes("source:'PEDESTAL_PHYSICAL'"));
assert.ok(!host.includes('data-start-lever='),'no disconnected engine lever simulation buttons');
console.log('PASS: two independently positioned physical Engine Start Levers, exact crop, non-overlapping click targets and ISN-03 state coupling.');
