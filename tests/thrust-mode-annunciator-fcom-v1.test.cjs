'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const T=require('../panel-mosaic-lab/cockpit/thrust-mode-annunciator-v1.js');
test('FCOM 7.10 supports all thrust-mode annunciations, no unsupported shorthand',()=>{
 assert.deepEqual(T.MODES,['TO','R-TO','CLB','R-CLB','CRZ','G/A','CON','----']);
 for(const mode of T.MODES){
  const r=T.resolve({fmcMode:mode,fmcConfirmed:true});
  assert.equal(r.mode,mode);assert.equal(r.confirmed,true);
 }
 assert.equal(T.resolve({fmcMode:'MCT',fmcConfirmed:true}).mode,'----');
 assert.equal(T.resolve({fmcMode:'R-CLB',fmcConfirmed:false}).mode,'----');
});
test('TO/GA is not mistaken for an FMC limit or the four-column FMA',()=>{
 assert.deepEqual(T.resolve({togaPhase:'GA',fmcMode:'CRZ',fmcConfirmed:true}),
  {mode:'G/A',origin:'SIMULATED_FCC_TOGA',confirmed:false});
 assert.equal(T.resolve({togaPhase:'TO'}).mode,'TO');
 assert.equal(T.resolve({phase:'INITIAL_CLIMB',elapsedSec:10}).mode,'----');
 assert.equal(T.resolve({phase:'INITIAL_CLIMB',elapsedSec:60}).mode,'CLB');
 assert.equal(T.resolve({phase:'CRUISE'}).mode,'CRZ');
});
test('Both TMD installations use their own windows; Conventional keeps the A/T LIM row separate',()=>{
 const base=path.join(__dirname,'../panel-mosaic-lab/cockpit');
 const html=fs.readFileSync(path.join(base,'index.html'),'utf8');
 const css=fs.readFileSync(path.join(base,'thrust-mode-annunciator-v1.css'),'utf8');
 const js=fs.readFileSync(path.join(base,'thrust-mode-annunciator-v1.js'),'utf8');
 const lamps=require(path.join(base,'conventional-lamp-registration-v1.js')).sockets;
 assert.ok(html.includes('thrust-mode-annunciator-v1.js'));
 assert.ok(css.includes('.texture-piece[data-piece="engine"] .unified-tmd-fcom[data-face="EIS"]'));
 assert.ok(css.includes('.conventional-engine-photo-wrap-v1 .unified-tmd-fcom[data-face="CONVENTIONAL"]'));
 assert.ok(js.includes("dataset.engineIndication==='CONVENTIONAL'"));
 assert.ok(js.includes('const visible=!!host&&!dark'));
 assert.deepEqual(lamps['main-at-lim'],[476,241,82,23]);
 assert.ok(!js.includes('B737McpAFDSBridgeV1?.command'));
});

test('Both EIS N1 PULL TO SET knobs use the existing owner photo registration',()=>{
 const base=path.join(__dirname,'../panel-mosaic-lab/cockpit');
 const source=fs.readFileSync(path.join(base,'manual-n1-live-v1.js'),'utf8');
 const reg=require(path.join(base,'engine-photo-four-control-registration-v1.js'));
 assert.ok(source.includes("REG.apply(knobs[n],'N1_MANUAL_'+n,rectangle)"));
 assert.deepEqual([reg.controls.N1_MANUAL_1.diameter,reg.controls.N1_MANUAL_2.diameter],[25,25]);
 assert.notEqual(reg.controls.N1_MANUAL_1.cx,reg.controls.N1_MANUAL_2.cx);
});
