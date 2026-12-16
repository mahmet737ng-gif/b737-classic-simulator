'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {install,gitHash}=require('./overlay.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'b737-audio-overlay-'));const out=path.join(root,'web-dist'),p='panel-mosaic-lab/cockpit/',bank=p+'audio-sounds-v1/';
try{
 const dir=path.join(root,bank);fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(path.join(out,'cb-panel-lab'),{recursive:true});fs.mkdirSync(path.join(root,'audio-transfer-lab'),{recursive:true});
 const assets=Array.from({length:32},(_,i)=>({id:'clip_'+i,file:'clip_'+i+'.wav',owner:'adapter'}));for(const a of assets){const b=Buffer.from(a.id);a.git_sha=gitHash(b);fs.writeFileSync(path.join(dir,a.file),b);}
 fs.writeFileSync(path.join(dir,'transfer-manifest.json'),JSON.stringify({schema:'b737-nonpropulsion-audio-transfer/1',assets}));for(const f of ['player.js','bridge.js','manifest.json'])fs.writeFileSync(path.join(dir,f),'fixture');
 for(const f of ['photo-viewer-v2.js','viewer.js'])fs.writeFileSync(path.join(out,'cb-panel-lab',f),' persist();syncButton(rec.button);');fs.writeFileSync(path.join(root,'audio-transfer-lab/index.html'),'<html></html>');
 const make=()=>new Map([[p+'index.html',Buffer.from('<html><head></head></html>')],[p+'unified-welcome-v1.js',Buffer.from("  function beginFlight(now) {\n    const labels = [];\n  start.addEventListener('click', () => {")],[p+'desktop-bundle-f1289c3f47af2175.js',Buffer.from('function stopDrive(){\n drive=null;')],['cdu-standalone-v6/app.js',Buffer.from('function send(k){\nhandled=true;core.press(state,pages,c.id,{longPress:true});')],['audio/engine-original.js',Buffer.from('keep')]]);
 const bytes=make();install({bytes,root,out});assert.equal(bytes.get('audio/engine-original.js').toString(),'keep');assert.equal([...bytes.keys()].filter(k=>k.endsWith('.wav')).length,32);assert(bytes.get(p+'index.html').includes('bridge.js'));assert(bytes.get(p+'unified-welcome-v1.js').includes('audio.ready()'));assert(bytes.get(p+'desktop-bundle-f1289c3f47af2175.js').includes('nonpropulsion-trim-stop'));assert(bytes.get('cb-panel-lab/photo-viewer-v2.js').includes('a?.cb(action)'));
 fs.writeFileSync(path.join(dir,assets[0].file),'wrong');assert.throws(()=>install({bytes:make(),root,out}),/checksum mismatch/);console.log('PASS overlay hooks, 32 hash checks, propulsion untouched and corrupted asset rejected');
}finally{fs.rmSync(root,{recursive:true,force:true});}

// The pinned release used to drop both the player and the takeoff inputs.
// This fixture verifies the narrow overlay without rewriting other owners.
{
 const installHorn=require('./horn-overlay.cjs').install;
 const prefix='panel-mosaic-lab/cockpit/';
 const pack='engine/systems/desktop-bundle-4bb33cfc18fe750e.js';
 const fixture=new Map([
  [pack,Buffer.from("  const SENSOR_FIELDS = Object.freeze({onGround:'boolean'});\n  class Session {\n      } else if (command.type === 'WARNING_SENSOR') {\n        this.sensors[command.key]=command.value;\n      } else if (command.type === 'CUTOUT_CABIN') {\nKEEP_AIRCRAFT_MODELS")],
  [prefix+'isn-cockpit.js',Buffer.from('getState:()=>bridge.get(),getStartState:()=>chain.get()')],
  [prefix+'index.html',Buffer.from('<html><head></head></html>')]
 ]);
 installHorn({bytes:fixture,root:path.resolve(__dirname,'../..')});
 const html=String(fixture.get(prefix+'index.html'));
 assert.match(html,/owner-intermittent-horn-clip-v1\.js[^<]*<\/script><script[^>]+intermittent-horn-audio-unified-v1\.js/);
 assert.match(String(fixture.get(pack)),/takeoffThrust:'boolean'/);
 assert.match(String(fixture.get(pack)),/WARNING_SENSORS/);
 assert.match(String(fixture.get(pack)),/KEEP_AIRCRAFT_MODELS$/);
 assert.match(String(fixture.get(prefix+'isn-cockpit.js')),/getWarningSnapshot/);
}
