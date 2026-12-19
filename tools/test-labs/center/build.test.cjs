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
test('Welcome anchor is available outside setup before Start without boot code or handlers',()=>{
 const html=fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/index.html'),'utf8');
 const modified=c.patchWelcome(html);
 assert.equal(c.patchWelcome(modified),modified);
 assert.match(modified,/<a id="unifiedWelcomeTestCenter" href="..\/..\/test-lab-center\/" target="_blank" rel="noopener">Open Test Lab Center<\/a>/);
 assert.ok(modified.indexOf('id="unifiedWelcomeTestCenter"')<modified.indexOf('id="unifiedWelcomeSetup"'));
 // Reversing the two exact changes preserves every previously approved mount.
 assert.equal(modified.replace(c.markup+'\n','').replace(c.stylesheet+'\n',''),html);
});
