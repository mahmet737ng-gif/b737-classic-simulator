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
test('the 15 FCOM chapters remain ordered and each lab belongs to exactly one',()=>{
 const rows=c.targets(source),html=c.center(rows);
 assert.equal(rows.length,32);
 assert.deepEqual([...html.matchAll(/<details class="group" data-group="(\d+)"/g)].map(x=>x[1]),Array.from({length:15},(_,i)=>String(i+1).padStart(2,'0')));
 assert.equal((html.match(/<a class="lab"/g)||[]).length,rows.length);
 assert.doesNotMatch(html,/<svg|Safety &amp; diagnostics|Aircraft systems|class="topic/);
 assert.match(html,/<img class="hero-art" src="cockpit-banner.jpg"/);
 assert.match(html,/<label for="lab-search">Search labs/);
 assert.match(html,/label for="lab-system">Chapter/);
 for(const [name,chapter] of [['CPCS Cabin Pressurization Lab','02'],['Circuit Breaker Lab','06'],['N1 & EGT Indication Bench','07'],['Fire Handle Lab','08'],['CDU Standalone Trainer','11'],['TCAS Scenario Lab','15']])assert.equal(rows.find(r=>r.title===name).group,chapter);
});
