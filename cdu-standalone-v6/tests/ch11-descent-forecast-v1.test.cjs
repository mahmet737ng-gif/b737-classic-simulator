'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../engine/ch11-performance-pages-v1');
const predictor=require('../../engine/fmc/trajectory-predictor-v1');
function fixture(){const s={page:'DES_FORECAST',active:{},pending:{},scratch:'',message:''},c={addMessage(s,m){s.message=m;},choose(s,p,page){s.page=page;}};return {s,c,enter(k,v){s.scratch=v;p.invoke(s,{},k,c);}};}
test('three forecast levels, pending fields, sorted atomically on EXEC',()=>{
 const {s,c,enter}=fixture();for(const [k,v]of [['LSK_L3','FL100'],['LSK_R3','270/40'],['LSK_L4','FL250'],['LSK_R4','090/30'],['LSK_L5','FL180'],['LSK_R5','000/20']])enter(k,v);
 assert.equal(p.view(s).rows.length,6);assert.deepEqual(s.active,{});assert.equal(p.invoke(s,{},'EXEC',c),false);
 assert.equal(s.pending.DESC_ALT1,'FL250');assert.equal(s.pending.DESC_WIND3,'270/40');
});
test('incomplete and duplicate levels block EXEC even away from forecast; ERASE preserves unrelated changes',()=>{
 const {s,c,enter}=fixture();enter('LSK_L3','FL100');s.page='CRZ';assert.equal(p.invoke(s,{},'EXEC',c),true);assert.equal(s.message,'ENTER ALT/WIND');
 s.page='DES_FORECAST';enter('LSK_R3','270/40');enter('LSK_L4','FL100');enter('LSK_R4','000/20');assert.equal(p.invoke(s,{},'EXEC',c),true);assert.equal(s.message,'DUPLICATE ALT');
 s.pending.CI='40';p.invoke(s,{},'LSK_R6',c);assert.deepEqual(s.pending,{CI:'40'});assert.equal(s.page,'DES');
});
test('wind vector interpolation crosses north without reversing wind',()=>{
 const w=predictor.descentWind([{altitudeFt:10000,from:350,kt:20},{altitudeFt:20000,from:10,kt:20}],15000,{from:0,kt:0});
 assert.ok(Math.min(w.from,360-w.from)<1);assert.ok(w.kt>19);
});
