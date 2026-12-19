'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const repo=process.env.TC_TD_REPO||join(__dirname,'../..');
const {install,profilePoints,profileEvidence,projectProfilePoints,drawProfilePoints}=require('./overlay.cjs');
const trajectory=require(join(repo,'engine/fmc/trajectory-predictor-v1.js'));
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
const session={routeActivated:true,routeRevision:19,active:{ORIGIN:'OIMM',DEST:'OIII'}};
const key='ready-route-key';
const route={active:true,routeRevision:19,planKey:key,origin:'OIMM',dest:'OIII'};
const start={lat:36.23,lon:59.64};
const legs=[{lat:36,lon:57.5,ident:'SIM1',segmentNm:104,courseTrueDeg:260},{lat:35.7,lon:51.3,ident:'OIII',segmentNm:302,courseTrueDeg:268}];
const input={...route,legs,startPoint:start,startFt:3270,endFt:3962,crz:24000,gw:53000,fuelKg:5000,ci:50,origin:'OIMM',dest:'OIII',engines:2,onGround:true};
const read=(p)=>({quality:'VALID',value:{operational:true,failed:false,route,trainingPerformance:p}});
test('normal solver computes two valid forward map positions; EHSI reads one qualified forecast independently of CDU',()=>{
 const p=trajectory.solve(input),pts=profilePoints(read(p),session,key);
 assert.deepEqual(pts.map(x=>x.label),['T/C','T/D']);
 for(const m of pts){assert.ok(m.lon<start.lon&&m.lon>legs.at(-1).lon);}
 assert.ok(p.topOfClimb.distanceNm<p.topOfDescent.distanceNm);assert.equal(p.topOfClimb.altitudeFt,24000);
 const level=trajectory.solve({...input,onGround:false,startFt:24000});
 assert.deepEqual(profilePoints(read(level),session,key).map(x=>x.label),['T/D']);
});
test('partial, unknown landing elevation, insufficient cruise length, or OEI never manufactures T/D',()=>{
 const p=trajectory.solve(input),partial=trajectory.solve({...input,complete:false});
 assert.ok(profilePoints(read(partial),session,key).every(x=>x.label==='T/C'));
 assert.deepEqual(profilePoints(read({...p,assumptions:['DEST_ALT_ASSUMED']}),session,key).map(x=>x.label),['T/C']);
 const short=trajectory.solve({...input,legs:[{...legs[0],segmentNm:10}]});
 assert.deepEqual(profilePoints(read(short),session,key),[]);
 assert.deepEqual(profilePoints(read(trajectory.solve({...input,engines:1})),session,key),[]);
});
test('a lost, stale, changed, or not EXECuted FMC route cannot leave plotted profile points',()=>{
 const p=trajectory.solve(input);
 for(const [packet,context,expected] of [
  [{...read(p),quality:'STALE'},session,key],
  [{quality:'VALID',value:{...read(p).value,failed:true}},session,key],
  [read({...p,routeRevision:18}),session,key],
  [read(p),{...session,routeRevision:20},key],
  [read(p),{...session,routeActivated:false},key],
  [read(p),session,'new-route-key'],
  [read({...p,topOfClimb:{label:'T/C',distanceNm:0,lat:36,lon:59},topOfDescent:null}),session,key]
 ])assert.deepEqual(profilePoints(packet,context,expected),[]);
});
test('real renderer replacement parses and reuses the scroll/range projection',()=>{
 const pinned=process.env.TC_TD_PINNED?fs.readFileSync(process.env.TC_TD_PINNED):
  execFileSync('git',['show','159b868108df49f598c8c1ab620c610ad0f845e2:runtime/fast-unified/'+cockpit],{cwd:repo,maxBuffer:5e6});
 const bytes=new Map([[cockpit,pinned]]);
 install(bytes);
 const b=String(bytes.get(cockpit));
 assert.match(b,/profileEvidence\(snapshot\?\.\['fmc\.computed'\]/);
 assert.doesNotMatch(b,/B737TrajectoryPredictorV1\?\.getPreview\(session\)/);
 assert.match(b,/drawProfilePoints\(doc,screen,profile,project,anchor,sources\.offsets,/);
});
test('marker SVG uses supplied per-seat clip/projection and clears when inputs go invalid',()=>{
 const el=(tag)=>({tag,attributes:{},children:[],setAttribute(k,v){this.attributes[k]=v;},append(...nodes){this.children.push(...nodes)},appendChild(n){this.children.push(n);n.parentNode=this;n.remove=()=>{this.children=this.children.filter(x=>x!==n)}}});
 const svg=el('svg');svg.id='capt-ehsi';svg.querySelector=s=>s.includes('route-range')?true:svg.children.find(c=>c.attributes['data-fmc-profile-points']);
 const doc={URL:'https://test.invalid/#cockpit',createElementNS:(_,tag)=>el(tag)};
 const screen={svg,host:{dataset:{}}},markers=profileEvidence(read(trajectory.solve(input)),session,key);
 drawProfilePoints(doc,screen,markers,(x,y)=>[x,y],start,(_,p)=>({x:p.label==='T/C'?250:390,y:200}));
 assert.equal(screen.host.dataset.profilePointsRendered,'2');
 const g=svg.children[0];assert.match(g.attributes['clip-path'],/#capt-ehsi-route-range/);
 assert.equal(g.children[0].attributes['data-fmc-profile-point'],'T/C');
 assert.equal(g.children[3].textContent,'T/D');
 drawProfilePoints(doc,screen,{points:[],reason:'FMC_UNAVAILABLE'},null,start,()=>null);
 assert.equal(screen.host.dataset.profilePointsRendered,'0');assert.equal(svg.children.length,0);
});

test('default range accurately reports offscreen rather than missing forecast; range/PLAN changes are separate per seat',()=>{
 const {computeDisplay,routeProjection}=require(join(repo,'efis-display-lab/ehsi-v2.js'));
 const points=profilePoints(read(trajectory.solve(input)),session,key);
 const offsets=(anchor,p)=>({x:(p.lon-anchor.lon)*60*Math.cos(anchor.lat*Math.PI/180),y:(p.lat-anchor.lat)*60});
 const rs=(mode,range,anchor,track=263)=>{
  const model={mode,range,track,geoTrack:track};
  return projectProfilePoints(points,routeProjection(model),anchor,offsets,{mode,clipped:mode!=='PLAN',layout:computeDisplay(model).layout}).map(x=>x.label);
 };
 assert.deepEqual(rs('MAP',40,start),[]);
 assert.deepEqual(rs('MAP',80,start),['T/C']);
 assert.deepEqual(rs('CTR_MAP',80,start),['T/C']);
 assert.deepEqual(rs('MAP',80,start,80),[]);
 assert.deepEqual(rs('CTR_MAP',80,start,80),['T/C']);
 assert.deepEqual(rs('PLAN',80,{lat:35.8,lon:52.25}),['T/D']);
});
test('finished approach suppresses stale profile symbols; valid phase and originless lineage are strictly qualified',()=>{
 const packet=read(trajectory.solve(input));
 assert.equal(profileEvidence({...packet,value:{...packet.value,flightPhase:{phase:'FLIGHT_COMPLETE',onGround:true}}},session,key).reason,'PROFILE_POINTS_PASSED');
 assert.deepEqual(profilePoints({...packet,value:{...packet.value,trainingPerformance:{...packet.value.trainingPerformance,guidance:{phase:'DESCENT'}}}},session,key),[]);
 const noOrigin={...session,active:{DEST:'OIII'}};
 const p={...packet,value:{...packet.value,route:{...route,origin:''},trainingPerformance:{...packet.value.trainingPerformance,origin:''}}};
 assert.deepEqual(profilePoints(p,noOrigin,key).map(x=>x.label),['T/C','T/D']);
});
test('FMC preflight publication supplies valid PLAN markers without IRS or AFDS authority',()=>{
 const calculator=require(join(repo,'engine/integration/avionics-fmc-computer-v1.js'));
 const {create}=require(join(repo,'engine/afds/fmc-training-guidance-v1.js'));
 const s={routeActivated:true,routeRevision:19,active:{ORIGIN:'OIMM',DEST:'OIII',TO1:'DIRECT1',FUEL:'6.0',ZFW:'47',RESERVES:'5.0',CRZ_ALT:'FL250',CI:'30'},
  activeNavFixEvidence:{TO1:{ident:'DIRECT1',lat:35.65,lon:51.4},ORIGIN:{lat:36.23,lon:59.65,elevationFt:3263},DEST:{lat:35.686,lon:51.314,elevationFt:3962}}};
 const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{}}};
 const planKey=calculator.planKey(s),g=create().evaluate(s,source,null,null,{power:true,preflight:true,positionValid:false,fuelKg:null,variation:4});
 const record=(topic,value)=>({topic,quality:'VALID',origin:'TRAINING_SCENARIO',value});
 const owned={'aircraft.airground':{onGround:true},'electrical.fmcFeeds':{FMC1:{feed:'PRESENT'}},'crew.flightplan':{...route,planKey},'fmc.guidance':{...g,observedAtMs:Date.now()}};
 const computed=calculator.project({read:topic=>owned[topic]?record(topic,owned[topic]):{quality:'UNKNOWN'}});
 assert.equal(computed.position.quality,'UNKNOWN');
 assert.equal(computed.guidance.canCommandAircraft,false);
 assert.equal(computed.guidance.simulatorCoupled,false);
 assert.equal(g.vnavEngage,false);
 assert.deepEqual(profilePoints(record('fmc.computed',computed),s,planKey).map(x=>x.label),['T/C','T/D']);
});
