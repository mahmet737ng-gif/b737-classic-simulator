'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const o=require('./overlay.cjs');
test('SHI 4.10.26 fixed legend banks and independent R suffix do not shift base positions',()=>{
 assert.deepEqual(o.active.TO,['takeoff']);
 assert.deepEqual(o.active['R-TO'],['reducedTo','takeoff']);
 assert.deepEqual(o.active.CLB,['climb']);
 assert.deepEqual(o.active['R-CLB'],['reducedClimb','climb']);
 assert.deepEqual(o.active['----'],['unavailable']);
 assert.ok(o.layout.unavailable[2]>o.layout.goAround[2]);
 assert.equal(o.layout.goAround[2],o.layout.cruise[2]);
 assert.equal(o.layout.goAround[2],o.layout.continuous[2]);
});
test('real release integration leaves EIS resolver and white A/T LIM owner intact',{skip:!process.env.NON_EIS_THRUST_FIXTURES},()=>{
 const files=[o.bundle,o.css,o.lamp];
 const bytes=new Map(files.map(k=>[k,fs.readFileSync(path.join(process.env.NON_EIS_THRUST_FIXTURES,path.basename(k)))]));
 o.install(bytes);
 const display=bytes.get(o.bundle).toString(),lamps=bytes.get(o.lamp).toString();
 assert.ok(display.includes(':resolve(observed)'));
 assert.ok(display.includes("info('----','NO_COMPUTED_N1_LIMIT')"));
 assert.ok(display.includes('const visible=!!host&&!dark'));
 assert.ok(lamps.includes("'main-at-lim':[476,246,82,20]"));
 assert.ok(bytes.get(o.css).toString().includes('[data-layout="fixed-fsb-v2"][hidden]{display:none!important}'));
});
test('mounted release module blanks on dark buses and restores qualified lamps on power',{skip:!process.env.NON_EIS_THRUST_FIXTURES},()=>{
 const vm=require('node:vm');
 const src=o.display(fs.readFileSync(path.join(process.env.NON_EIS_THRUST_FIXTURES,path.basename(o.bundle)),'utf8'));
 const a=src.indexOf('/* ./thrust-mode-annunciator-v1.js?v=FCOM-TMD');const z=src.indexOf('\n});',a)+4;
 assert.ok(a>=0&&z>a);
 const node=()=>({dataset:{},children:[],textContent:'',hidden:false,isConnected:true,
  style:{setProperty(){}},setAttribute(){},replaceChildren(){this.children=[];},
  append(n){n.parentNode=this;this.children.push(n);}});
 const piece=node(),conventional=node(),bus={};let valid=false;
 for(const id of ['generator1','generator2','transfer1','transfer2','dc1','dc2','acStandby','battery','switchedHotBattery','dcStandby'])bus[id]=false;
 const events=new Map(),doc={documentElement:{dataset:{engineIndication:'CONVENTIONAL'}},readyState:'complete',
  createElement:node,querySelector:s=>s.includes('conventional')?conventional:piece};
 const w={document:doc,addEventListener:(event,fn)=>events.set(event,fn),
  B737ISNCockpitV1:{getState:()=>({state:{electrical:{bus}}})},
  B737PerformanceEngineV07:{coupledLimits:()=>({valid,mode:'R-TO'})},
  B737UnifiedFlightScenarioV1:{getState:()=>({phase:'TAKEOFF_ROLL',elapsedSec:1})}};
 vm.runInNewContext(src.slice(src.indexOf('(function(root,factory)',a),z),w);
 const face=conventional.children[0], lit=()=>face.children.filter(n=>n.dataset.lit==='true').map(n=>n.dataset.slot);
 assert.equal(face.hidden,true);assert.equal(face.dataset.mode,'----');
 bus.transfer1=true;events.get('b737:electrical-network')();
 assert.equal(face.hidden,false);assert.deepEqual(lit(),['unavailable']);
 valid=true;events.get('b737:flight-scenario-state')();assert.deepEqual(lit(),['reducedTo','takeoff']);
 bus.transfer1=false;events.get('b737:electrical-network')();assert.equal(face.hidden,true);
});
