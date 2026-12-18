'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const {install,weights,core}=require('./overlay.cjs');
const release='159b868108df49f598c8c1ab620c610ad0f845e2';
const source=p=>execFileSync('git',['show',release+':runtime/fast-unified/'+p],{maxBuffer:10*1024*1024});
const bytes=new Map([[core,source(core)]]);install(bytes);
const context=vm.createContext({structuredClone});
context.window=context;
for(const script of [bytes.get(core),source('cdu-standalone-v6/data/page-definitions.js'),source('engine/config/cdu-ident-installation-v1.js')])vm.runInContext(String(script),context);
const engine=context.CDU_ENGINE,pages=context.CDU_PAGES;
const st=(registration,ground=true)=>{
 const s=engine.makeState('PERF_INIT');s.engineInstallation={registration};s.fmcOnGroundVerified=ground;return s;
};
const setFuel=(s,totalKg)=>{s.fmcPageInputs={fuel:{quality:'VALID',totalKg}};return s;};
const key=(s,k,v)=>{s.scratch=String(v);s.message='';engine.press(s,pages,'LSK_L'+k);return s.message;};
test('all transcribed registrations reject the next tenth above their exact separate ceilings',()=>{
 assert.equal(Object.keys(weights).length,11);
 assert.deepEqual(weights['EP-FSI'],[47627,58059]);
 assert.deepEqual(weights['EP-FSV'],[48307,61234]);
 assert.deepEqual(weights['EP-FSA'],[46493,60554]);
 assert.deepEqual(weights['EP-FSQ'],[46493,55999]);
 const reg=context.B737CDUIdentInstallationV1.select({aircraftModel:'737-500W',engineVariant:'CFM56-3B1'}).registration;
 assert.equal(reg,'EP-FSG');
 for(const [tail,[maxZ,maxG]] of [...Object.entries(weights),[reg,weights['EP-FSQ']]]){
  const z=st(tail),g=st(tail);
  const maxEntry=kg=>Math.floor(kg/100)/10;
  assert.equal(key(z,3,maxEntry(maxZ)),'',tail);
  assert.equal(key(z,3,(maxEntry(maxZ)+.1).toFixed(1)),'MAX ZFW EXCEEDED',tail);
  assert.equal(z.active.ZFW,maxEntry(maxZ).toFixed(1));
  assert.equal(key(g,1,maxEntry(maxG)),'',tail);
  assert.equal(key(g,1,(maxEntry(maxG)+.1).toFixed(1)),'MAX TOW EXCEEDED',tail);
 }
});
test('a valid entry is still rejected if fuel makes the other weight exceed its ceiling',()=>{
 const z=setFuel(st('EP-FSG'),10000);
 assert.equal(key(z,3,'46.0'),'MAX TOW EXCEEDED');
 assert.equal(z.active.ZFW,undefined);
 const g=setFuel(st('EP-FSG'),6000);
 assert.equal(key(g,1,'53.0/18.5'),'MAX ZFW EXCEEDED');
 assert.equal(g.active.GW_CG,undefined);
 const normal=setFuel(st('EP-FSG'),9999);assert.equal(key(normal,3,'46.0'),'');
 assert.equal(engine.perfData(normal).gw,55.999);
 setFuel(normal,10000);assert.equal(engine.perfData(normal).weightWarning,'MAX TOW EXCEEDED');
 assert.equal(engine.perfData(normal).ready,false);
});
test('derived ZFW keeps precision; an invalid pending weight never EXECs',()=>{
 const s=setFuel(st('EP-FSA'),6473);
 assert.equal(key(s,1,'52.9/20.0'),'');assert.equal(Number(s.active.ZFW),46.427);
 assert.equal(engine.perfData(s).gw,52.9);
 const mod=st('EP-FSA',false);
 assert.equal(key(mod,3,'46.0'),''); assert.equal(key(mod,2,'10.0'),'');
 mod.engineInstallation={registration:'EP-FSG'};
 engine.press(mod,pages,'EXEC');assert.equal(mod.message,'MAX TOW EXCEEDED');
 assert.equal(mod.active.ZFW,undefined);assert.equal(mod.pending.ZFW,'46.0');
});
test('no cap is invented for registrations absent from the source',()=>{
 assert.equal(key(st('EP-AOA'),3,'48.0'),'');
 assert.equal(key(st('EP-AOA'),1,'64.5'),'');
});
