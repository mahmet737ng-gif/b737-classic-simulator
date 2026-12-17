'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const Net=require('../avionics-data-network-v1.js'),Fmc=require('../../integration/avionics-fmc-computer-v1.js');
const makeSession=()=>({routeActivated:true,routeRevision:3,originResetRevision:1,active:{ORIGIN:'OIII',DEST:'OIMM',CRZ_ALT:'FL310'},pending:{}});
function fixture(){
 let now=Date.now();const n=Net.createNetwork({now:()=>now});const session=makeSession();
 const route=n.producer('CDU'),fcc=n.producer('FCC'),feed=n.producer('FMC_FEEDS'),gps=n.producer('GPS');
 const pub=(p,t,v)=>p.publish(t,v,{origin:'TRAINING_SCENARIO'});
 const refreshRoute=()=>pub(route,'crew.flightplan',{origin:'OIII',dest:'OIMM',active:true,routeRevision:session.routeRevision,planKey:Fmc.planKey(session),rnpManualNm:session.active.RNP_MANUAL_NM});
 const fresh=(complete=true)=>pub(fcc,'fmc.guidance',{observedAtMs:Date.now(),fmcTrackValid:true,fmcVerticalValid:true,activeIdent:'FIXA',activeIndex:1,crossTrackNm:.12,
  sequence:{origin:'OIII',dest:'OIMM',routeRevision:session.routeRevision,planKey:Fmc.planKey(session),lastPassed:'FIX0',flownLegs:[{type:'FIX'}],remainingLegs:[{type:'FIX'},{type:complete?'FIX':'GAP'}]},
  performance:{origin:'OIII',dest:'OIMM',routeRevision:session.routeRevision,quality:'TRAINING_ESTIMATE',complete,waypoints:[{ident:'FIXA',etaUtcMs:100}],destination:{ident:'OIMM'},fuelAtDestinationKg:2500}});
 pub(feed,'electrical.fmcFeeds',{FMC1:{feed:'PRESENT'}});pub(gps,'navigation.gps1',{fixValid:true,lat:35,lon:51,anpNm:.15});refreshRoute();
 const view=()=>Fmc.pageInputs({quality:'VALID',value:Fmc.project(n)},session);
 return {n,session,refreshRoute,fresh,view,expire:()=>now+=2100,feed,pub};
}
test('ACT plan identity is shared; MOD cannot replace current forecast until executed',()=>{
 const f=fixture(),key=Fmc.planKey(f.session);f.fresh();
 assert.equal(f.view().routeMatches,true);assert.equal(f.view().predictions.fuelAtDestinationKg,2500);
 f.session.pending.CRZ_ALT='FL290';assert.equal(Fmc.planKey(f.session),key);assert.equal(f.view().predictions.from,'FIX0');
 f.session.active.CRZ_ALT='FL290';f.refreshRoute();assert.equal(f.view().predictions.quality,'UNKNOWN');
 f.fresh();assert.equal(f.view().predictions.fuelAtDestinationKg,2500);
});
test('both CDU projections reject expired FCC telemetry, discontinuity destination and FMC failure',()=>{
 const f=fixture();f.fresh(false);
 const a=f.view(),b=f.view();assert.deepEqual(a,b);assert.equal(a.route.hasDiscontinuity,true);
 assert.equal(a.predictions.destination,null);assert.equal(a.predictions.fuelAtDestinationKg,null);
 f.expire();f.refreshRoute();f.pub(f.feed,'electrical.fmcFeeds',{FMC1:{feed:'PRESENT'}});assert.equal(f.view().predictions.quality,'UNKNOWN');assert.equal(f.view().sequence,null);
 f.pub(f.feed,'electrical.fmcFeeds',{FMC1:{feed:'PRESENT'},failed:true});assert.equal(f.view(),null);
});
test('ANP and RNP evidence are separate from physical switch and lateral error',()=>{
 const f=fixture();f.session.active.RNP_MANUAL_NM='.10';f.refreshRoute();f.fresh();
 assert.equal(f.view().navigationAccuracy.status,'EXCEEDED');
 assert.ok(f.view().alerts.includes('UNABLE REQD NAV PERF-RNP'));
});
