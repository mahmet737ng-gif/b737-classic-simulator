'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {activeEta,install}=require('./overlay.cjs');
function sample(){
 const session={routeActivated:true,routeRevision:3,active:{ORIGIN:'OIMM',DEST:'OIII'}};
 const src={groundSpeed:240,fmc:{operational:true,route:{active:true,planKey:'key'},guidance:{
  lnavActive:true,activeLeg:{ident:'MSD',index:2,distanceNm:1},sequence:{activeIdent:'MSD',activeIndex:2,routeRevision:3,planKey:'key',origin:'OIMM',dest:'OIII'}
 }}};
 const clock={quality:'VALID',value:{epochMs:Date.UTC(2026,0,1,23,59,50)}};
 return {session,src,clock,eta:()=>activeEta(src,clock,session,'key')};
}
test('UTC ETA rounds tenths across midnight and noon',()=>{
 const x=sample();assert.equal(x.eta(),'00:00.1Z');
 x.clock.value.epochMs=Date.UTC(2026,0,1,11,59,50);assert.equal(x.eta(),'12:00.1Z');
 x.src.fmc.guidance.activeLeg.distanceNm=0;assert.equal(x.eta(),'11:59.8Z');
});
test('stale, invalid, unexecuted, blocked or non-LNAV inputs are blank',()=>{
 for(const broke of [x=>x.clock.quality='STALE',x=>x.src.groundSpeed=0,x=>x.session.routeActivated=false,
  x=>x.src.fmc.guidance.lnavActive=false,x=>x.src.fmc.guidance.sequence.blocked=true,
  x=>x.src.fmc.guidance.sequence.planKey='old',x=>x.src.fmc.guidance.activeLeg.index=1,
  x=>x.src.fmc.guidance.activeLeg.distanceNm=null]){const x=sample();broke(x);assert.equal(x.eta(),null);}
});
test('patch applies to the actual pinned Pages controller and renderer',()=>{
 const git=require('node:child_process').execFileSync;
 const r=process.env.EHSI_PIN_REPO||require('node:path').resolve(__dirname,'../..');
 const paths=['panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js','efis-display-lab/desktop-bundle-d98e6f1d2a33c62b.js'];
 const m=new Map(paths.map(p=>[p,git('git',['-C',r,'show','159b868108df49f598c8c1ab620c610ad0f845e2:runtime/fast-unified/'+p],{maxBuffer:5e6})]));
 install(m);
 assert.match(String(m.get(paths[0])),/model\.nav\.activeEta=activeEta/);
 assert.match(String(m.get(paths[1])),/m\.nav\.etaLnavOnly\?m\.nav\.activeEta/);
});
