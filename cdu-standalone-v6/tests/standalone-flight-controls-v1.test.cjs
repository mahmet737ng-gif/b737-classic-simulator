'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const m=require('../standalone-flight-controls-v1.js');
const fix=(ident,lat,lon)=>({ident,lat,lon,type:'FIX'});
const A=fix('OIII',35,51),B=fix('FIRST',35,51.25),C=fix('NEXT',35.3,51.5),End=fix('FINAL',35.6,51.7);
const fixture=()=>({routeActivated:true,routeRevision:3,active:{ORIGIN:'OIII',DEST:'OIMM'},pending:{TO1:'BOGUS'}});
const bank={connected:true};
test('executed route starts and sequences at simulated speed; stops at gap',()=>{
 const r=m.route(fixture(),()=>({originPoint:A,legs:[B,C,{type:'ALTITUDE'},End]}),bank);let c=m.begin(r);assert.equal(c.status,'RUNNING');
 c=m.tick(r,c,2*3600/250);assert.ok(Math.abs(m.position(r,c).left-(m.arc(A,B).nm-2))<1e-8);
 c=m.tick(r,c,1e4);assert.equal(c.status,'BLOCKED');assert.equal(c.last.ident,'NEXT');assert.equal(c.i,1);
 assert.equal(m.jump(r,3,5),null);
});
test('2 and 5 NM jumps preserve exact inbound great-circle distance and pause',()=>{
 const r=m.route(fixture(),()=>({originPoint:A,legs:[B,C]}),bank);
 for(const n of [2,5]){const c=m.jump(r,1,n);const p=m.position(r,c);assert.equal(c.status,'PAUSED');assert.ok(Math.abs(m.arc(p.point,C).nm-n)<1e-7);assert.equal(m.tick(r,c,99),c);}
});
test('unverified fixes never become synthetic legs',()=>{
 const s=fixture();s.active.TO1='FIRST';s.active.VIA1='X';s.activeNavFixEvidence={ORIGIN:A,TO1:B};
 assert.equal(m.route(s),null);s.active.VIA1='DCT';assert.equal(m.route(s).rows[0].target.ident,'FIRST');
 s.routeActivated=false;assert.equal(m.route(s),null);
});
test('terminal and hold stop progression without inventing legs',()=>{
 for(const [leg,status] of [[{...B,terminal:true},'COMPLETE'],[{...B,hold:{turn:'R'}},'HOLD']]){
  const r=m.route(fixture(),()=>({originPoint:A,legs:[leg,C]}),bank);assert.equal(m.tick(r,m.begin(r),1e4).status,status);
 }
});
test('with no departure threshold, a connected first fixed leg starts at its first fix and never skips an initial gap',()=>{
 const r=m.route(fixture(),()=>({originPoint:null,legs:[B,C]}),bank);
 assert.equal(m.begin(r).i,1);assert.equal(m.position(r,m.begin(r)).point.lat,B.lat);
 const gap=m.route(fixture(),()=>({originPoint:null,legs:[{type:'GAP'},B,C]}),bank);
 assert.equal(m.begin(gap),null);
});
