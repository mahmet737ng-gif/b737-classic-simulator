'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../../engine/fmc/fix-info-v2.js'),hooks=require('./overlay.cjs');
const fix={ident:'DUP',lat:35,lon:51};
const ek=(range,bearing)=>api.destination(fix,bearing,range);
const leg=(a,b,start=0)=>({...api.inverse(a,b),course:api.inverse(a,b).trueRadial,a,b,start});
test('distance and radial intersections find the first forward hit, ABEAM is the nearest perpendicular, and projections qualify each field',()=>{
 const a={...ek(30,270),alt:10000,time:0},b={...ek(30,90),alt:16000,time:3600000};
 const ar=leg(a,b);
 const hit=api.solve(fix,[ar],api.entry('/10'),0);
 assert.ok(Math.abs(hit.distance-10)<.01);assert.ok(Math.abs(hit.dtg-20)<.02);assert.ok(Math.abs(hit.altitude-12000)<2);
 assert.equal(api.eta(hit.time),'0020.0');assert.equal(api.radDis(hit,1),'270.0/10.0');
 const r=api.solve(fix,[leg(ek(25,315),ek(25,45))],api.entry('000'),0);
 assert.ok(r.distance>17&&r.distance<19);assert.ok(r.dtg>17&&r.dtg<19);
 const abeam=api.solve(fix,[leg(ek(25,315),ek(25,45))],{kind:'ABEAM'},0);
 assert.ok(abeam.distance>17&&abeam.distance<19);
 assert.equal(api.solve(fix,[ar],api.entry('090'),null),null);
 assert.equal(api.solve(fix,[leg(ek(20,0),ek(40,0))],api.entry('/10'),0),null);
 assert.equal(api.solve(fix,[leg(ek(20,0),ek(40,0))],api.entry('/25'),0).time,null);
 assert.equal(api.entry('000').kind,'RADIAL');assert.equal(api.entry('/0'),null);assert.equal(api.entry('361'),null);
});
test('route intersections stop at a discontinuity; matching EXEC route must exist',()=>{
 const ac=ek(20,270),next=ek(9,270),last=ek(30,90);
 const s={routeActivated:true,routeRevision:3,active:{ORIGIN:'OIMM',DEST:'OIII'},fmcOnGroundVerified:false,fmcPageInputs:{
  position:{quality:'VALID',latitudeDeg:ac.lat,longitudeDeg:ac.lon},clockUtcMs:1000,airData:{quality:'VALID',pressureAltitudeFt:8000},
  sequence:{origin:'OIMM',dest:'OIII',routeRevision:3,remainingLegs:[{type:'FIX',index:0,ident:'FIRST',...next},{type:'GAP'},{type:'FIX',index:2,ident:'LATER',...last}]}},
  fixInfo:{1:{...fix,entries:['/12']}}};
 const m=api.page(s,()=>0); assert.ok(m.items[0].hit);assert.equal(m.items[0].hit.time,null);
 assert.equal(m.items[0].hit.altitude,null);assert.equal(m.items[2].hit,null);
 assert.equal(api.copy(s,m,0),true);assert.equal(s.scratch,'DUP270.0/12.0');assert.equal(s.fixCopiedReference.point.ident,'DUP');
 s.routeRevision++;assert.equal(api.remaining(s).length,0);
 assert.equal(api.coordinate({lat:-40.63333,lon:64.525}),'S40°38.0 E064°31.5');
 assert.equal(api.frequency({type:'VORD',frequencyMHz:113.45}),'113.45');
 assert.equal(api.frequency({type:'NDB',frequencyKHz:345}),'345.0');
});
if(process.env.FIX_INFO_FIXTURES)test('published CDU selector accepts exact candidate using either LSK and preserves per-seat state',async()=>{
 const folder=process.env.FIX_INFO_FIXTURES,read=f=>fs.readFileSync(path.join(folder,f),'utf8');
 const context=vm.createContext({module:{exports:{}},console,setTimeout,clearTimeout,document:{}});
 vm.runInContext(read('patched-cdu-sg-selector-v1.js'),context);const create=context.module.exports;
 vm.runInContext(read('patched-ch11-route-pages-v1.js'),context);
 const options=Array.from({length:8},(_,i)=>({ident:'DUP',lat:30+i,lon:45+i,type:'VORD',frequencyMHz:113.05+i*.1}));
 const bridge={cycle:'AIRAC-2611',isConnected:()=>true,request:async()=>({ok:true,json:async()=>({matches:options})})};
 const shared={snapshot:()=>({revision:2}),subscribe:()=>()=>{}};
 const core={readValue:()=>null};
 const state={page:'FIX',subpage:1,scratch:'DUP'},peer={page:'FIX',subpage:1,scratch:''};
 const adapter=create(state,core,{},bridge,shared,()=>{},{});create(peer,core,{},bridge,shared,()=>{},{});adapter.attach();
 assert.equal(adapter.beforeKey('CDU_CAPT_LSK_L1'),true);
 await new Promise(r=>setImmediate(r));
 const view=()=>context.CDU_CH11_ROUTE_PAGES.view(state);
 assert.equal(view().title,'SELECT DESIRED WPT');assert.equal(view().count,2);assert.equal(peer.desiredWaypoint,undefined);
 assert.ok(view().rows[0].progressColumns.values.some(x=>x.text==='113.05'));
 adapter.beforeKey('CDU_CAPT_NEXT_PAGE');assert.equal(view().number,2);
 adapter.beforeKey('CDU_CAPT_LSK_R2');
 await new Promise(r=>setImmediate(r));assert.equal(view().title,'FIX INFO');assert.equal(state.fixInfo[1].lat,37);
 state.subpage=2;state.scratch='DUP';adapter.beforeKey('CDU_CAPT_LSK_L1');await new Promise(r=>setImmediate(r));
 adapter.beforeKey('CDU_CAPT_KEY_CLR');await new Promise(r=>setImmediate(r));assert.equal(state.fixInfo[2],undefined);assert.equal(state.scratch,'DUP');
});
