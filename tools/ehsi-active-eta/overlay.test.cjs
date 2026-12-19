'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {activeEta,install,drawWaypointEta}=require('./overlay.cjs');
function sample(){
 const session={routeActivated:true,routeRevision:3,active:{ORIGIN:'OIMM',DEST:'OIII'}};
 const src={groundSpeed:240,fmc:{operational:true,route:{active:true,planKey:'key'},guidance:{
  lnavActive:true,activeLeg:{ident:'MSD',index:2,distanceNm:1},sequence:{activeIdent:'MSD',activeIndex:2,routeRevision:3,planKey:'key',origin:'OIMM',dest:'OIII'}
 }}};
 const clock={quality:'VALID',value:{epochMs:Date.UTC(2026,0,1,23,59,50)}};
 return {session,src,clock,eta:()=>activeEta(src,clock,session,'key')};
}
test('UTC ETA uses HHMMZ and strips seconds, including noon and midnight rollover',()=>{
 const x=sample();assert.equal(x.eta(),'0000Z');
 x.clock.value.epochMs=Date.UTC(2026,0,1,11,59,50);assert.equal(x.eta(),'1200Z');
 x.src.fmc.guidance.activeLeg.distanceNm=0;assert.equal(x.eta(),'1159Z');
 x.clock.value.epochMs=Date.UTC(2026,0,1,8,15,59);assert.equal(x.eta(),'0815Z');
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

test('renderer writes one accessible four-digit ETA with smaller adjacent Z',()=>{
 const fake={};
 const renderer=require('node:vm').runInNewContext('('+drawWaypointEta.toString()+')',{
  PHOTO_COLORS:{white:'#fff'},photoText:()=>assert.fail('wrong renderer'),
  make:(p,tag,attrs,text)=>{const n={tag,attrs,text};(p.children??=[]).push(n);return n;},
  glyph:{svg:(value,x,y,size)=>[value,x,y,size].join(',')}
 });
 renderer(fake,'0815Z',487,28);
 const g=fake.children[0],parts=g.children.filter(x=>x.tag==='path');
 assert.equal(g.attrs['data-text'],'0815Z');assert.equal(g.attrs['aria-label'],'0815Z');assert.equal(parts.length,2);
 assert.equal(parts[0].attrs.d.split(',')[0],'0815');assert.equal(parts[1].attrs.d.split(',')[0],'Z');
 assert.ok(parts[1].attrs['data-glyph-size']<parts[0].attrs['data-glyph-size']);
});
