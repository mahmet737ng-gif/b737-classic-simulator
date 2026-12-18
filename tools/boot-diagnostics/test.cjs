'use strict';
const assert=require('node:assert/strict');
const {describe,install}=require('./overlay.cjs');
const dom=(all={},single={},ids={})=>({
 documentElement:{dataset:{unifiedMainVisualMountMs:'100'}},
 querySelectorAll:s=>all[s]||[],
 querySelector:s=>single[s]||null,
 getElementById:s=>ids[s]||null
});
const ready={main:true,throttle:true,forward:true,aft:true,pedestal:true};
const full={main:true,instruments:true,electrical:true,cdu:true};
const startup={profile:true,main:true};
const prototype={
 location:{href:'https://example.test/unified/',search:''},
 B737UnifiedNoCduTest:true,
 B737ISNCockpitV1:{getStartupReadiness:()=>({overheadSnapshotReceived:false,gatewayInitialized:false,snapshotRequests:3})},
 B737AircraftProfileStore:{get:()=>({aircraftFamily:'B737-300',pressurization:'CPCS',engineInstruments:'EIS'})}
};
const mcp='[data-mcp-hardware="AT_ARM"]';
const rows=(doc,win=prototype,visual=ready,f=full)=>describe(win,doc,doc.getElementById,visual,f,startup,{canEnter:true},true,false,false,()=>[1,1],null,0,true);
assert.deepEqual(rows(dom({}, {[mcp]:{}})),[]);
assert.deepEqual(rows(dom({}, {[mcp]:{}}),prototype,ready,{...full,electrical:false}),[
 'Electrical: Overhead switch-state reply not received (requests: 3)'
]);
const mod={src:'https://example.test/unified/ecu-boot-123.js?v=1'};
assert.deepEqual(rows(dom({'script[data-unified-boot-dependency]':[mod]},{[mcp]:{}}),{...prototype,B737ISNCockpitV1:null}),[
 'ECU module: Waiting for ecu-boot-123.js'
]);
const piece=Object.assign(dom({'.atlas-photo':[{
 complete:false,naturalWidth:0,currentSrc:'https://example.test/oh10.webp?internal=discard'
}]}),{dataset:{key:'OH10'}});
const roof=dom({'#atlasAbsolute .atlas-piece':[piece]}, {}, {atlasAbsolute:{}});
const roofDoc=dom({}, {[mcp]:{}},{overheadFrame:{contentDocument:roof}});
let r=rows(roofDoc,prototype,{...ready,forward:false});
assert.ok(r.includes('OH10: Waiting for oh10.webp'));
roof.querySelectorAll=()=>[Object.assign(dom({'.atlas-photo':[{
 complete:true,naturalWidth:0,currentSrc:'https://example.test/oh11.webp'
}]}),{dataset:{key:'OH11'}})];
r=rows(roofDoc,prototype,{...ready,forward:false});
assert.ok(r.includes('OH11: Could not load oh11.webp'));
assert.ok(!r.some(s=>s.includes('OH10')));
const cdu=dom({}, {}, {'cdu-stage':{}});
const flightDoc=dom({}, {[mcp]:{},'.cdu-station[data-seat="CAPT"].ready':{}},{
 cduFrameCAPT:{src:'https://example.test/cdu-stage.html',contentDocument:cdu},
 cduFrameFO:{src:'https://example.test/cdu-stage.html',contentDocument:null}
});
r=rows(flightDoc,{...prototype,B737UnifiedNoCduTest:false},ready,{...full,cdu:false});
assert.ok(r.includes('FO CDU: Waiting for cdu-stage.html'));
assert.ok(!r.includes('CAPT CDU: Ready reply not received'));
console.log('PASS observed ECU transfer, electrical reply, pending/failed overhead, CDU sides, and empty ready state.');
if(process.argv[2]){
 const fs=require('node:fs'),vm=require('node:vm');
 const root=process.argv[2],files=['index.html','unified-welcome-v1.js','isn-cockpit.js'];
 const a=new Map(files.map(f=>['panel-mosaic-lab/cockpit/'+f,fs.readFileSync(root+'/'+f)]));
 install(a);
 for(const [name,b] of a){
  const f=name.split('/').pop();
  if(f.endsWith('.js'))new vm.Script(b.toString());
  fs.writeFileSync(root+'/diagnostic-'+f,b);
 }
 const w=a.get('panel-mosaic-lab/cockpit/unified-welcome-v1.js').toString();
 assert.ok(!w.includes('labels[labelIndex]'));
 assert.ok(!w.includes('Connecting MCP controls'));
 assert.ok(w.includes('physicalCduReady()))) beginFlight(now);'));
 console.log('PASS actual runtime diagnostic integration without altering readiness gates.');
}
