'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),{test}=require('node:test');
const c=require('./build.cjs');
const root=path.resolve(__dirname,'../../..');
const source=fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/unified-workspace-v1.js'),'utf8');
test('curated standalone center covers the existing inventory without developer or cockpit-only actions',()=>{
 const rows=c.targets(source);
 assert.ok(rows.length>=26);
 assert.equal(rows.filter(x=>x.title==='CDU Standalone Trainer').length,1);
 assert.ok(rows.some(x=>x.href==='../cdu-standalone-v6/'));
 assert.ok(rows.some(x=>x.href.startsWith('../acdc-metering-lab/photo-stage.html?')));
 assert.ok(!rows.some(x=>/vector|calibration|flightFuelService|CDU Font Test|EFIS\/CDU Integration/.test(x.href+' '+x.title)));
 for(const prefix of ['', '/b737-classic-simulator','/mirror/root']){
  for(const x of rows)assert.ok(new URL(x.href,'https://example.test'+prefix+'/test-lab-center/').pathname.startsWith(prefix+'/'));
 }
 assert.throws(()=>c.targets(source.replace("  [1,'Trainer Lab','../../trainer-lab/'],","  [1,'Unexpected','../../unexpected/'],")),/Unclassified/);
 assert.match(c.center(rows),/<a class="lab" href="\.\.\/cdu-standalone-v6\/">/);
 assert.doesNotMatch(c.center(rows),/unifiedWelcome(Start|Gate)|iframe/);
});
test('Welcome link mounts immediately below the existing QRH Trainer in Scenarios',()=>{
 const html=fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/index.html'),'utf8');
 const modified=c.patchWelcome(html);
 assert.equal(c.patchWelcome(modified),modified);
 assert.equal(modified.replace(c.stylesheet+'\n',''),html);
 assert.doesNotMatch(modified,/id="unifiedWelcomeTestCenter"/);
 const fixture="function mount(){const trainerButton=doc.createElement('button');trainerButton.id='unifiedWelcomeQrhTrainer';scenarios.append(trainerButton);}";
 const changed=c.patchLauncher(fixture);
 assert.equal(changed.replace(c.launch,''),fixture);
 assert.match(changed,/scenarios\.append\(trainerButton\);[\s\S]*testCenterLink\.id='unifiedWelcomeTestCenter'[\s\S]*scenarios\.append\(testCenterLink\)/);
 const css=fs.readFileSync(path.join(__dirname,'welcome-launch.css'),'utf8');
 assert.match(css,/#unifiedWelcome #unifiedWelcomeTestCenter\{display:none\}/);
 assert.match(css,/#unifiedWelcome\[data-stage="setup"\] #unifiedWelcomeTestCenter\{display:flex\}/);
});
test('directory presents each topic once and every system as an accessible disclosure',()=>{
 const rows=c.targets(source),html=c.center(rows);
 assert.equal((html.match(/<section class="topic"/g)||[]).length,3);
 assert.equal((html.match(/<details class="group"[^>]+open>/g)||[]).length,3);
 assert.equal((html.match(/<details class="group"/g)||[]).length,new Set(rows.map(r=>r.group)).size);
 assert.equal((html.match(/<a class="lab"/g)||[]).length,rows.length);
 assert.match(html,/<svg class="hero-art"[^>]+aria-hidden="true"/);
 assert.match(html,/<label for="lab-search">Search labs/);
 assert.match(html,/label for="lab-system">System/);
});
