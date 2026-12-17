'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const makeRoute=require('./route.cjs');
const {install,patchNav}=require('./turn-overlay.cjs');
const {create}=require('../../engine/afds/fmc-training-guidance-v1.js');
const PIN='159b868108df49f598c8c1ab620c610ad0f845e2';
const scratch=process.env.EHSI_PINNED_FILE_DIRECTORY;
const source=(p)=>scratch?fs.readFileSync(scratch+'/'+p.split('/').at(-1)):
 execFileSync('git',['show',PIN+':runtime/fast-unified/'+p],{maxBuffer:10*1024*1024});
const nav='engine/fmc/iran-navdata-client-v2.js';
const svg='efis-display-lab/desktop-bundle-d98e6f1d2a33c62b.js';
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
const root={};vm.runInNewContext(patchNav(source(nav).toString()),root);
const rows=[
 {type:'FIX',index:0,ident:'FIRST',lat:35,lon:51.1,turnSpeedKt:180},
 {type:'FIX',index:1,ident:'SECOND',lat:35.1,lon:51.1,turnSpeedKt:210},
 {type:'FIX',index:2,ident:'THIRD',lat:35.1,lon:51.2,turnSpeedKt:210}
];
const start={lat:35,lon:51};
const offset=(a,b)=>({x:b.lon-a.lon,y:b.lat-a.lat});
const turn=(route)=>route.displayPaths.find(p=>p.turnRadiusNm!==null).turnRadiusNm;

test('pinned source turn honors waypoint speed and ignores differing current groundspeeds',()=>{
 const raw=rows.map(p=>({Name:p.ident,Latitude:p.lat,Longitude:p.lon,Speed:p.turnSpeedKt,Type:'Normal'}));
 const program={version:root.B737IranRoutePreviewV2.VERSION,sourceOnly:true,fmcExecutable:false,input:{kind:'SID',start,legs:raw}};
 const flight=(gsKt)=>({airborne:true,gsKt,vsFpm:1800});
 const first=root.B737IranRoutePreviewV2.trajectory(program,flight(150));
 const second=root.B737IranRoutePreviewV2.trajectory(program,flight(310));
 assert.equal(first,second,'live speed cannot change chart geometry');
 const arcs=first.segments.filter(s=>s.type==='FLY_BY');assert.equal(arcs.length,2);
 assert.equal(arcs[0].radiusNm,root.B737RouteEngine.radius(180,25));
 assert.equal(arcs[1].radiusNm,root.B737RouteEngine.radius(210,25));
});

test('native LEGS override reaches active and flown route chart with stable radius',()=>{
 globalThis.B737RouteEngine=root.B737RouteEngine;
 const active={ORIGIN:'OIII',DEST:'OIMM'},evidence={ORIGIN:start};
 for(const [i,p] of rows.entries()){active['TO'+(i+1)]=p.ident;evidence['TO'+(i+1)]=p;}
 const session={routeActivated:true,routeRevision:1,active,activeNavFixEvidence:evidence};
 const source={connected:true,activeContext:{origin:'OIII',destination:'OIMM'},activeRevision:1,active:{geometries:{}}};
 const sim=create();
 const evaluate=(lon,gsKt,elapsedSec)=>sim.evaluate(session,source,
 {lat:35,lon,altitudeFt:10000,airborne:true,trueHeadingDeg:90,iasKt:gsKt,gsKt,elapsedSec},
 null,{power:true,positionValid:true});
 const project=(seq)=>makeRoute(seq,null,start,null,'MAP',offset);
 assert.equal(project(evaluate(51.01,150,1).sequence),null,'unconstrained preview remains unchanged');
 active.LEG_CONSTRAINT_OIII_OIMM_0_FIRST='180/-----';session.routeRevision++;
 const slow=evaluate(51.01,150,2).sequence,fast=evaluate(51.01,310,3).sequence;
 assert.equal(slow.remainingLegs[0].turnSpeedKt,180);
 assert.equal(turn(project(slow)),turn(project(fast)));
 const passed=evaluate(51.1,310,4).sequence;
 assert.equal(passed.remainingLegs[0].ident,'SECOND');
 assert.equal(passed.flownLegs[0].turnSpeedKt,180);
 assert.equal(turn(project(passed)),turn(project(fast)));
 active.LEG_CONSTRAINT_OIII_OIMM_0_FIRST='240/-----';session.routeRevision++;
 assert.equal(turn(project(evaluate(51.1,310,5).sequence)),root.B737RouteEngine.radius(240,25));
 delete globalThis.B737RouteEngine;
});

test('overlay rewrites the mounted EHSI painter and no live HOLD speed predictor',()=>{
 const map=new Map([[nav,source(nav)],[svg,source(svg)],[cockpit,source(cockpit)]]);
 install(map);
 assert.match(String(map.get(svg)),/data-leg-turn-radius-nm/);
 assert.match(String(map.get(cockpit)),/positive\(leg\?\.turnSpeedKt,hold\.speed,planned,previewSpeed\)/);
});
