'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const {core:overlay}=require('./init-ref-routing.cjs');
const relative='../../cdu-standalone-v6/engine/cdu-engine.js';
const scripts=[['canonical CDU',fs.readFileSync(path.join(__dirname,relative),'utf8')]];
if(process.env.INIT_REF_PINNED_CORE)scripts.push(['compiled Unified CDU',overlay(fs.readFileSync(process.env.INIT_REF_PINNED_CORE,'utf8'))]);
for(const [name,source] of scripts)test(name+' routes each physical INIT REF key using FMC position',()=>{
 const window={},context=vm.createContext({window});
 vm.runInContext(source,context);
 const {makeState,press}=window.CDU_ENGINE;
 const valid={latitudeDeg:35.688,longitudeDeg:51.314,quality:'VALID'};
 const pages=Object.fromEntries(['IDENT','MENU','POS_REF','APP_REF','PERF_INIT','INDEX'].map(p=>[p,{title:p,rows:[]}]));
 for(const seat of ['CAPT','FO'])for(const [position,onGround,target] of [[null,true,'POS_REF'],[null,false,'POS_REF'],[valid,true,'PERF_INIT'],[valid,false,'APP_REF'],[valid,null,'PERF_INIT'],[{...valid,quality:'STALE'},true,'POS_REF'],[{...valid,latitudeDeg:91},true,'POS_REF']]){
  const state=makeState('MENU');state.fmcOnGroundVerified=onGround;
  state.fmcPageInputs={position};state.active.IRS_POS='N3541.3 E05119.4';
  state.pending.CI='35';state.scratch='CHECK';state.message='OLD';
  press(state,pages,'CDU_'+seat+'_INIT_REF');
  assert.equal(state.page,target);
  assert.equal(state.lastKey,'INIT_REF');
  assert.equal(state.subpage,1);
  assert.equal(state.pending.CI,'35');
  assert.equal(state.scratch,'CHECK');
 }
});
