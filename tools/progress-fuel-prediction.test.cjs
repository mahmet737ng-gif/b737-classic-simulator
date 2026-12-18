'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
require('../engine/fmc/trajectory-performance-v2.js');
const solver=require('../engine/fmc/trajectory-predictor-v1.js');
const tuner=require('../engine/afds/fmc-training-guidance-v1.js');
const computer=require('../engine/integration/avionics-fmc-computer-v1.js');
const progress=require('../cdu-standalone-v6/engine/ch11-progress-v2.js');
const now=Date.UTC(2026,11,18,20,45),p={lat:36.23,lon:59.66},end={ident:'OIII',lat:35.69,lon:51.31,elevationFt:3962};
function session(origin='OIMM'){
 return {routeActivated:true,routeRevision:3,active:{...(origin?{ORIGIN:origin}:{}),DEST:'OIII',TO1:'TEST1',TO2:'TEST2',TO3:'OIII',CRZ_ALT:'FL290',CI:'40',ZFW:'45',RESERVES:'2'},
  activeNavFixEvidence:{OIMM:{ident:'OIMM',...p,elevationFt:3260},ORIGIN:{ident:'OIMM',...p,elevationFt:3260},TO1:{ident:'TEST1',lat:36.3,lon:58},TO2:{ident:'TEST2',lat:36.1,lon:54},TO3:end,DEST:end}};
}
const source=(origin='OIMM')=>({connected:true,activeContext:{origin,destination:'OIII'},active:{geometries:{},selections:{}}});
const frame={...p,altitudeFt:4200,airborne:true,trueHeadingDeg:265,tasKt:255,gsKt:255,iasKt:240,vsFpm:2000,elapsedSec:10};
const conditions={power:true,positionValid:true,adcValid:true,engines:2,fuelKg:5900,forecastPhase:'CLIMB',fuelFlowKgHr:4050,utcMs:now,variation:5,forecastAir:{pressureAltitudeFt:4200,satC:8,windKt:25,windFromDeg:270}};
function cells(v,i){return v.rows[i].progressColumns.values.map(x=>x.text);}
const ui=(s,f)=>progress.view({...s,page:'PROG',pending:{},fmcPageInputs:f},{sequence:()=>f.sequence,modified:()=>false});
test('whole executed route returns cumulative DTG, UTC ETA and declining FOB for all targets in PROG',()=>{
 const s=session(),a=tuner.create().evaluate(s,source(),frame,{altitude:29000},conditions);
 const p=a.performance;
 assert.equal(p.quality,'TRAINING_ESTIMATE');assert.equal(p.progressTerminalVerified,true);assert.ok(p.complete);
 assert.ok(p.active.distanceNm>70&&p.active.distanceNm<p.next.distanceNm&&p.next.distanceNm<p.destination.distanceNm);
 assert.ok(p.active.fuelKg<5900&&p.next.fuelKg<p.active.fuelKg&&p.destination.fuelKg<p.next.fuelKg);
 assert.ok(p.active.etaMs>now&&p.next.etaMs>p.active.etaMs&&p.destination.etaMs>p.next.etaMs);
 assert.ok(p.fuelSources.includes('NEAR_TERM_MEASURED_FLOW_BLEND'));
 assert.equal(p.progressInput.wind,'SIMULATOR_OBSERVED_WIND_PERSISTENCE');
 const v=ui(s,{trainingPerformance:p,guidance:{routeProgress:a.routeProgress},fuel:{quality:'VALID',totalKg:5900}});
 for(const i of [1,2,3])assert.ok(cells(v,i).every(Boolean),JSON.stringify(cells(v,i)));
 assert.equal(v.rows[4].valueR,'5.9');
});
test('headwind costs fuel and time; entered forecast wind supersedes observed wind; reserve compares trip burn',()=>{
 const a=session(),t=tuner.compile(a,source());
 const f=(c)=>tuner.routeForecast(t,0,frame,c);
 const head=f(conditions),tail=f({...conditions,forecastAir:{...conditions.forecastAir,windFromDeg:90}});
 assert.ok(head.destination.etaMs>tail.destination.etaMs);assert.ok(head.requiredFuelKg>tail.requiredFuelKg);
 const c=session();c.active.CRZ_WIND='270/80';const x=tuner.routeForecast(tuner.compile(c,source()),0,frame,conditions);
 assert.equal(x.progressInput.wind,'ENTERED_CRUISE_FORECAST');assert.ok(x.requiredFuelKg>head.requiredFuelKg);
 const low=f({...conditions,fuelKg:2250});assert.ok(low.reserveWarnings.some(s=>/RESERVE|RSV|INSUFFICIENT/.test(s)));
});
test('fuel and ETA stop at an invalid leg; validated prefix is still calculated and never grants VNAV',()=>{
 const a=session(),t=tuner.compile(a,source());
 t.legs.splice(1,0,{type:'GAP',reason:'ROUTE_DISCONTINUITY'});
 const partial=tuner.routeForecast(t,0,frame,conditions);
 assert.equal(partial.complete,false);assert.equal(partial.destination,null);assert.ok(partial.active.fuelKg<5900);
 const start=session();delete start.activeNavFixEvidence.TO1;const first=tuner.create().evaluate(start,source(),frame,{altitude:29000},conditions);
 assert.equal(first.reason,'UNVERIFIED_AIRWAY');assert.equal(first.sequence.blocked,true);assert.equal(first.vnavEngage,false);
 const inf=solver.solve({startPoint:p,legs:[{ident:'EARLY',segmentNm:70,courseTrueDeg:270},{ident:'UNREACH',segmentNm:1,courseTrueDeg:270,constraint:'----/32000A'}],
  startFt:4200,endFt:0,crz:24000,gw:53000,fuelKg:5900,ci:40,nowMs:now,complete:false});
 assert.equal(inf.quality,'UNABLE');assert.equal(inf.guidance.complete,false);assert.equal(inf.ready,false);
 assert.equal(inf.progressPrefix.active.ident,'EARLY');assert.ok(inf.progressPrefix.active.fuelKg<5900);
});
test('unverified nominal destination is not displayed; legal ORIGIN-less route only gives advisory predictions',()=>{
 const s=session(''),nav=source(''),r=tuner.create().evaluate(s,nav,frame,{altitude:29000},conditions);
 assert.equal(r.sequence.origin,'');assert.equal(r.lnavEngage,false);assert.equal(r.vnavEngage,false);assert.ok(r.performance.destination.fuelKg>0);
 const missing=session();delete missing.active.TO3;delete missing.activeNavFixEvidence.TO3;
 const f=tuner.routeForecast(tuner.compile(missing,source()),0,frame,conditions);
 assert.equal(f.progressTerminalVerified,false);
 const v=ui(missing,{trainingPerformance:f});
 assert.deepEqual(cells(v,3),['OIII','','','']);
});
test('current-route projection rejects stale/mismatched data, supports explicit originless evidence',()=>{
 const s=session(''),key=computer.planKey(s),g={active:{ident:'ONE',distanceNm:42}};
 const v={quality:'VALID',value:{operational:true,route:{active:true,origin:'',dest:'OIII',routeRevision:3,planKey:key},progressEstimate:g,guidance:{},predictions:null}};
 assert.equal(computer.pageInputs(v,s).progressEstimate,g);
 assert.equal(computer.pageInputs(v,{...s,routeRevision:4}).progressEstimate,null);
});
test('a live signed altitude leg with measured flow has near-term ETA and fuel without guessing destination',()=>{
 const s=session();delete s.active.CI;
 const src=source();src.active.selections['SID@OIMM']={ident:'TEST'};
 src.active.geometries['SID@OIMM']={program:{version:'IRAN-ROUTE-PREVIEW-V2',input:{legs:[{Type:'ConstHdgtoAlt',Hdg_Crs:'HDG',Hdg_Crs_value:312,Altitude:5200}]}}};
 const g=tuner.create().evaluate(s,src,frame,{altitude:29000},conditions);
 assert.equal(g.performance.requiredInput,'COST_INDEX');assert.equal(g.progressEstimate.source,'MEASURED_CONDITIONAL_PROJECTION');
 const active=g.progressEstimate.active;
 assert.equal(active.ident,'(5200)');assert.equal(active.etaMs-now,30000);assert.equal(active.fuelKg,5900-4050/120);
 assert.equal(g.progressEstimate.destination,undefined);assert.equal(g.vnavEngage,false);
});
