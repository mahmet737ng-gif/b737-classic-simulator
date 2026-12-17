'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const makeRoute=require('./route.cjs');
const {create}=require('../../engine/afds/fmc-training-guidance-v1.js');
const start={lat:35,lon:51};
const pos=lon=>({lat:35,lon});
const offset=(a,b)=>({x:b.lon-a.lon,y:b.lat-a.lat});
const route=(q,own=start,center=null,mode='MAP',forecast=null)=>makeRoute(q,forecast,own,center,mode,offset);
const row=(index,ident,lon)=>({index,ident,...pos(lon),type:'FIX'});

test('native simulation sequence advances LEGS while EHSI retains previous lines through end of route',()=>{
 const points=[row(0,'FIRST',51.1),row(1,'SECOND',51.2),row(2,'THIRD',51.3)];
 const session={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIII',DEST:'OIMM'},activeNavFixEvidence:{ORIGIN:start}};
 for(const [i,p] of points.entries()){
  session.active['TO'+(i+1)]=p.ident;
  session.activeNavFixEvidence['TO'+(i+1)]=p;
 }
 const source={connected:true,activeContext:{origin:'OIII',destination:'OIMM'},activeRevision:1,active:{geometries:{}}};
 const sim=create();
 const evaluate=(lon,elapsedSec)=>sim.evaluate(session,source,{...pos(lon),altitudeFt:10000,airborne:true,trueHeadingDeg:90,iasKt:240,gsKt:240,elapsedSec},null,{power:true,positionValid:true});
 assert.equal(route(evaluate(51.01,1).sequence),null,'existing pre-sequence route overlay remains');
 const passed=evaluate(51.1,2).sequence;
 assert.deepEqual(passed.remainingLegs.map(l=>l.ident),['SECOND','THIRD']);
 const map=route(passed,pos(51.1)),first=map.points[1];
 assert.deepEqual(map.points.map(p=>p.name),['','FIRST','SECOND','THIRD']);
 assert.equal(first.leg,'ACTIVE');assert.equal(map.points[map.activeIndex].name,'SECOND');
 const ended=(evaluate(51.2,3),evaluate(51.3,4)).sequence;
 assert(ended.ended);assert.equal(ended.remainingLegs.length,0);
 const review=route(ended,pos(51.3),{...pos(51.1),ident:'FIRST'},'PLAN');
 assert.deepEqual(review.points.map(p=>p.name),['','FIRST','SECOND','THIRD']);
 assert.equal(review.activeIndex,-1);assert.equal(review.points[1].x,0);
 assert.equal(ended.history[0].ident,'FIRST');
 // Explicitly changing the executed route must not resurrect removed points.
 delete session.active.TO1;delete session.activeNavFixEvidence.TO1;session.routeRevision++;
 const changed=evaluate(51.2,5).sequence;
 assert.equal(changed.flownLegs.some(l=>l.ident==='FIRST'),false);
 assert.equal(route(changed)?.points.some(l=>l.name==='FIRST')??false,false);
 session.routeActivated=false;
 assert.equal(evaluate(51.3,6).sequence,undefined);
});

test('discontinuity stays broken; observed condition is used only for the matching leg/revision',()=>{
 const q={activeIndex:4,routeRevision:2,routeStart:start,legStart:pos(51.3),
  flownLegs:[row(0,'A',51.1),{index:1,ident:'(7000)',type:'ALTITUDE'},{index:2,type:'GAP'},row(3,'B',51.3)],
  remainingLegs:[row(4,'C',51.4)],
  history:[{index:1,routeRevision:2,ident:'(7000)',type:'ALTITUDE',...pos(51.21)}]};
 const model=route(q);
 assert.deepEqual(model.points.map(p=>p.name),['','A','(7000)','B','C']);
 assert.equal(model.points[2].lon,51.21);
 assert.equal(model.points[3].leg,'DISCONTINUITY');assert.equal(model.points[4].leg,'ACTIVE');
 q.routeRevision=3;
 assert.deepEqual(route(q).points.map(p=>p.name),['','A','B','C']);
 assert.equal(route(q).points[2].leg,'DISCONTINUITY');
});

test('active intercept preserves its actual start without inventing a connecting segment',()=>{
 const q={activeIndex:2,routeRevision:1,routeStart:start,legStart:pos(51.25),
  flownLegs:[row(0,'A',51.1),{index:1,ident:'(7000)',type:'ALTITUDE'}],
  remainingLegs:[row(2,'B',51.3)]};
 const out=route(q);
 assert.deepEqual(out.points.map(p=>p.name),['','A','','B']);
 assert.equal(out.points[2].hidden,true);
 assert.equal(out.points[2].leg,'DISCONTINUITY');
 assert.equal(out.points[out.activeIndex].name,'B');
});
