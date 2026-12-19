'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const files=rp=>fs.readFileSync(path.join(root,rp),'utf8');
const book=files('cdu-standalone-v6/engine/fmc-usernav-v1.js');
const nav=require('../../cdu-standalone-v6/engine/fmc-usernav-v1.js');
const fixture=(kind,i)=>({kind,ident:kind==='AIRPORT'?'AA'+String.fromCharCode(65+(i/26|0),65+i%26):String(i).padStart(4,'0'),lat:35,lon:51,elevationFt:4050,class:'VTHW',frequencyMHz:112.3});
const add=(db,b,k,i)=>nav.put(db,b,fixture(k,i));
test('actual SHI shared pools: forty navaids, six airports, twenty temp reserved plus twenty shared waypoints',()=>{
 let b=nav.load();
 for(let i=0;i<40;i++){const r=add(b,i%2?'SUPP':'TEMP','NAVAID',i);assert.ok(r.next,i);b=r.next;}
 assert.equal(add(b,'TEMP','NAVAID',40).error,'DATA BASE FULL');
 for(let i=0;i<6;i++)b=add(b,i%2?'SUPP':'TEMP','AIRPORT',i).next;
 assert.equal(add(b,'SUPP','AIRPORT',6).error,'DATA BASE FULL');
 for(let i=0;i<20;i++)b=add(b,'SUPP','WAYPOINT',i).next;
 for(let i=20;i<40;i++)b=add(b,'TEMP','WAYPOINT',i).next;
 assert.equal(add(b,'TEMP','WAYPOINT',40).error,'DATA BASE FULL');
 assert.equal(add(b,'SUPP','WAYPOINT',40).error,'DATA BASE FULL');
 assert.ok(add(b,'TEMP','WAYPOINT',22).next);
 assert.deepEqual(nav.count(b),{NAVAID:40,AIRPORT:6,WAYPOINT_SHARED:20});
 assert.equal(nav.put(b,'TEMP',{...fixture('WAYPOINT',90),kind:'RUNWAY'}).error,'INVALID ENTRY');
});
test('REF and SUPP real selectors through CDU core, capacity/EXEC, verified ground, date, summary, DELETE and one-time landing purge',()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};
 const cx=vm.createContext({localStorage:storage,console,module:{exports:{}},B737CduSgBridgeV1:{lookupReference:()=>({status:'NOT_FOUND'}),magneticVariation:()=>4}});
 vm.runInContext(book,cx);
 vm.runInContext(files('cdu-standalone-v6/engine/ch11-performance-pages-v1.js'),cx);
 vm.runInContext(files('cdu-standalone-v6/engine/ch11-route-pages-v1.js')
  .replace(' function invoke(s,pages,key,core){',' function invoke(s,pages,key,core){if(root.CDU_CH11_PERFORMANCE_PAGES.invoke(s,pages,key,core))return true;'),cx);
 vm.runInContext(files('cdu-standalone-v6/engine/cdu-engine.js'),cx);
 const core=cx.module.exports,defs=JSON.parse(files('cdu-standalone-v6/data/page-definitions.json')).pages;
 const st=core.makeState();st.chapter11RoutePages=true;st.page='INDEX';
 function key(code,text){if(text!==undefined)st.scratch=text;core.press(st,defs,'CDU_CAPT_'+code);}
 st.fmcOnGroundVerified=null;key('LSK_R1','SUPP');assert.notEqual(st.page,'SUPP_NAV');
 st.page='INDEX';st.fmcOnGroundVerified=true;key('LSK_R1','SUPP');assert.equal(st.page,'SUPP_NAV');
 key('LSK_R3','DEC19/26');assert.equal(st.userNav.effective,'2026-12-19');
 key('LSK_L1','TEST1');key('LSK_L2','N3500.0');key('LSK_R2','E05100.0');
 assert.equal(st.userNav.SUPP.length,0);key('EXEC');assert.equal(st.userNav.SUPP.length,1);
 assert.equal(nav.lookup(st,'WAYPOINT','TEST1',Date.parse('2026-12-18T23:59:59Z')),null);
 assert.equal(nav.lookup(st,'WAYPOINT','TEST1',Date.parse('2026-12-19T00:00:00Z')).source,'CREW_SUPP_NAV');
 assert.equal(nav.load(storage).SUPP[0].ident,'TEST1');
 key('LSK_L6');st.page='NAV_DATA';key('LSK_L1','TEMP1');key('LSK_L2','N3559.9');key('LSK_R2','E05100.0');key('EXEC');
 assert.equal(nav.lookup(st,'WAYPOINT','TEMP1').source,'CREW_TEMP_NAV');
 st.active.TO1='TEMP1';key('LSK_L1','DELETE');assert.equal(st.userNav.TEMP.length,1);delete st.active.TO1;
 assert.equal(nav.finish(st,{phase:'FLIGHT_COMPLETE',revision:4,reason:'LANDING_CONFIRMED',onGround:false},true),false);
 assert.equal(nav.finish(st,{phase:'FLIGHT_COMPLETE',revision:4,reason:'LANDING_CONFIRMED',onGround:true},true),true);
 assert.equal(st.userNav.TEMP.length,0);assert.equal(st.userNav.SUPP.length,1);
 st.userNav=nav.trackPilot(st,fixture('WAYPOINT',111));assert.equal(nav.finish(st,{phase:'FLIGHT_COMPLETE',revision:4,reason:'LANDING_CONFIRMED',onGround:true},true),false);
 assert.equal(st.userNav.TEMP.length,1);
 st.page='SUPP_NAV';st.scratch='';key('LSK_R2');assert.equal(cx.B737FmcUserNavV1.view(st).title,'TEMP NAV SUMMARY');key('NEXT_PAGE');assert.equal(cx.B737FmcUserNavV1.view(st).title,'SUPP NAV SUMMARY');key('LSK_L6');
 st.active.ORIGIN='OIII';key('LSK_R6');assert.equal(st.userNav.SUPP.length,1);
 delete st.active.ORIGIN;key('LSK_R6');assert.equal(st.userNav.SUPP.length,0);assert.equal(nav.load(storage).SUPP.length,0);assert.equal(st.userNav.TEMP.length,1);
});
