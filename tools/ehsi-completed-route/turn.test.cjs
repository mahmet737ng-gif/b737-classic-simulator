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

test('Mashhad altitude legs 3670→6000 keep the connection to MSD without PERF predictions',()=>{
 globalThis.B737RouteEngine=root.B737RouteEngine;
 globalThis.B737IranRoutePreviewV2=root.B737IranRoutePreviewV2;
 try{
  // ORDO1A / 31R from Unified's public training AIRAC 2611. No PERF INIT
  // forecast is supplied; this is the EHSI scenario that originally broke.
  const ref={lat:36.224014,lon:59.657142};
  const msd={lat:36.23116666666667,lon:59.65055556666667};
  const legs=[
   {Type:'ConstHdgtoAlt',Hdg_Crs_value:310,Altitude:3670},
   {Type:'ConstHdgtoAlt',Hdg_Crs_value:305,Altitude:6000},
   {Type:'Normal',Name:'MSD',Latitude:msd.lat,Longitude:msd.lon,Altitude:9000,Sp_Turn:'Right'},
   {Type:'Normal',Name:'ORDOB',Latitude:36.26916666666666,Longitude:58.417777783333335,Sp_Turn:'Right'}
  ];
  const program={version:root.B737IranRoutePreviewV2.VERSION,sourceOnly:true,fmcExecutable:false,input:{
   kind:'SID',start:ref,onGround:true,altFt:3266,headingMag:310,performance:{variationDeg:3.743},legs}};
  const source={connected:true,sourceOnly:true,fmcExecutable:false,activeContext:{origin:'OIMM',destination:'OIII'},
   activeRevision:1,active:{geometries:{'SID@OIMM':{kind:'SID',program}},selections:{'SID@OIMM':{ident:'ORDO1A'}}}};
  const session={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII'},activeNavFixEvidence:{ORIGIN:ref}};
  const sim=create(),evaluate=(lat,lon,altitudeFt,elapsedSec)=>sim.evaluate(session,source,
   {lat,lon,altitudeFt,elapsedSec,airborne:true,trueHeadingDeg:309,iasKt:175,gsKt:187},
   null,{power:true,positionValid:true,variation:3.743});
  evaluate(36.234,59.648,3560,1);
  const own={lat:36.248,lon:59.625};
  const seq=evaluate(own.lat,own.lon,4740,2).sequence;
  assert.equal(seq.activeIdent,'(6000)');
  assert.equal(seq.remainingLegs[0].lat,null);
  assert.equal(seq.history[0].ident,'(3670)');
  for(const mode of ['MAP','PLAN']){
   const base=makeRoute(seq,null,own,null,mode,offset);
   assert.equal(base.points.find(p=>p.name==='MSD').leg,'DISCONTINUITY','the old blank-preview path really breaks');
   const map=makeRoute(seq,null,own,null,mode,offset,source);
   const term=map.points.find(p=>p.name==='(6000)'),wp=map.points.find(p=>p.name==='MSD');
   assert.equal(term.estimated,true);
   assert.equal(map.points[map.activeIndex].name,'(6000)');
   assert.equal(wp.leg,'ACTIVE');
   assert(map.displayPaths.some(s=>s.points.some(p=>Math.abs(p.x-wp.x)<1e-6&&Math.abs(p.y-wp.y)<1e-6)),
    'the drawable route still reaches MSD');
  }
  const rejected=makeRoute(seq,null,own,null,'MAP',offset,{...source,activeContext:{origin:'OIII',destination:'OIMM'}});
  assert.equal(rejected.points.find(p=>p.name==='MSD').leg,'DISCONTINUITY','different flight must not supply a preview point');
  const realGap={...seq,remainingLegs:[seq.remainingLegs[0],{type:'GAP'},...seq.remainingLegs.slice(1)]};
  const gap=makeRoute(realGap,null,own,null,'MAP',offset,source);
  assert.equal(gap.points.find(p=>p.name==='MSD').leg,'DISCONTINUITY','real discontinuities still break the chart');
 }finally{
  delete globalThis.B737RouteEngine;
  delete globalThis.B737IranRoutePreviewV2;
 }
});
test('EHSI replaces the 6000-to-MSD chord with the exact predicted/captured LNAV arc',()=>{
 globalThis.B737RouteEngine=root.B737RouteEngine;
 const origin={lat:36.224014,lon:59.657142};
 const turnAt={lat:36.253,lon:59.612};
 const msd={lat:36.23116666666667,lon:59.65055556666667};
 const raw=[
  {Type:'ConstHdgtoAlt',Hdg_Crs:'TRK',Hdg_Crs_value:305,Altitude:6000},
  {Type:'Normal',Name:'MSD',Latitude:msd.lat,Longitude:msd.lon,Sp_Turn:'Right'}
 ];
 const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{
  geometries:{'SID@OIMM':{program:{version:'IRAN-ROUTE-PREVIEW-V2',input:{legs:raw}}}},selections:{'SID@OIMM':true}}};
 const session={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII'},activeNavFixEvidence:{ORIGIN:origin}};
 const sim=create(),conditions={power:true,positionValid:true,variation:4.5};
 const frame={...turnAt,altitudeFt:5990,airborne:true,trueHeadingDeg:309.5,trueTrackDeg:309.5,gsKt:250,iasKt:250,vsFpm:1600,elapsedSec:1};
 try {
  for(const [altitudeFt,elapsedSec,status] of [[5990,1,'PREDICTED'],[6005,2,'CAPTURED']]){
   const own={...frame,altitudeFt,elapsedSec};
   const n=sim.evaluate(session,source,own,null,conditions);
   const out=makeRoute(n.sequence,n.performance,own,null,'MAP',offset,source);
   const turn=n.sequence.directedTurns.find(x=>x.ident==='MSD'&&x.status===status);
   assert.ok(turn);
   const actual=out.displayPaths.find(x=>x.turnRadiusNm===turn.radiusNm);
   assert.deepEqual(actual.points,turn.points.map(x=>offset(own,x)));
  }
 }finally {delete globalThis.B737RouteEngine;}
});
