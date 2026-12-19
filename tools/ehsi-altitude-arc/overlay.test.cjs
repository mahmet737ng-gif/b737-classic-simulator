'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const git=require('node:child_process').execFileSync;
const path=require('node:path');
const vm=require('node:vm');
const {altitudeRangeArc,install}=require('./overlay.cjs');
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
const display='efis-display-lab/desktop-bundle-d98e6f1d2a33c62b.js';
const pinned=p=>git('git',['-C',path.resolve(__dirname,'../..'),'show',
 '159b868108df49f598c8c1ab620c610ad0f845e2:runtime/fast-unified/'+p],{maxBuffer:5e6});
function sample(){
 const src={displayPowered:true,video:true,track:0,groundSpeed:240,
  adc:{pressureAltitudeFt:3000},mcp:{powered:true,altitudeSelectedFt:9000,verticalSpeedSelectedFpm:6000}};
 const ground={quality:'VALID',value:{onGround:false}},flight={airborne:true,vsFpm:2000};
 return {src,ground,flight,arc:(mode='MAP',range=40)=>altitudeRangeArc(src,ground,flight,mode,range)};
}
test('uses observed climb/descent and GS, not selected vertical rate or dependence on LNAV',()=>{
 const x=sample();
 assert.deepEqual(x.arc(),{current:3000,target:9000,verticalSpeed:2000}); // 12 NM
 assert.equal(x.arc('MAP',11.9),null);
 assert.ok(x.arc('MAP',12));
 x.src.groundSpeed=360;assert.equal(x.arc('MAP',17.9),null);assert.ok(x.arc('MAP',18));
 x.src.mcp.altitudeSelectedFt=1000;x.flight.vsFpm=-1000;
 assert.deepEqual(x.arc('CTR_MAP'),{current:3000,target:1000,verticalSpeed:-1000});
});
test('hides offscale, level, target passed, on ground, power/data faults, and other modes',()=>{
 for(const bad of [
  x=>x.flight.vsFpm=0,x=>x.flight.vsFpm=100,x=>x.flight.vsFpm=-2000,
  x=>x.src.mcp.altitudeSelectedFt=3000,x=>x.ground.value.onGround=true,
  x=>x.ground.quality='STALE',x=>x.flight.airborne=false,x=>x.src.displayPowered=false,
  x=>x.src.video=false,x=>x.src.mcp.powered=false,x=>x.src.track=null,
  x=>x.src.adc=null,x=>x.src.groundSpeed=0,x=>x.src.groundSpeed=null,
 ]){const x=sample();bad(x);assert.equal(x.arc(),null);}
 const x=sample();
 for(const mode of ['PLAN','FULL_NAV','EXP_NAV','EXP_VOR_ILS','FULL_VOR_ILS'])assert.equal(x.arc(mode),null);
});
test('live patch mounts inside CAPT / FO model loop on actual Pages source',()=>{
 const bytes=new Map([[cockpit,pinned(cockpit)]]);
 install(bytes);
 const c=String(bytes.get(cockpit));
 assert.match(c,/for\(const seat of SEATS\)\{\s+const screen=display\(seat,native\);[\s\S]+if\(!preview\)model\.altitudeArc=altitudeRangeArc/);
 assert.match(c,/aircraft\.airground[^\n]*\|\|\/\^\(airdata\|navigation\)/);
 assert.match(c,/flight-scenario-stopped/);
});
test('existing pinned renderer draws green centered at predicted distance and moves with observed rate',()=>{
 const snippet=String(pinned(display)).match(/function altitudeArc\(svg,m,l\)\{[\s\S]*?\n\}/)?.[0];
 assert.ok(snippet);
 const calls=[];
 const draw=vm.runInNewContext('('+snippet+')',{
  COLORS:{green:'#0f0'},layer:(_svg,name)=>name,rosePoint:(_l,a,d)=>[a,d],
  stroke:(...args)=>calls.push(args)
 });
 const x=sample();
 for(const mode of ['MAP','CTR_MAP']){
  for(const [vs,fraction] of [[2000,.3],[4000,.15]]){
   x.flight.vsFpm=vs;
   draw({}, {mode,range:40,groundSpeed:x.src.groundSpeed,altitudeArc:x.arc(mode)}, {radius:220});
   const [layer,points,color]=calls.pop();
   assert.equal(layer,'altitude-range-arc');assert.equal(color,'#0f0');
   assert.equal(points[12][0],0);assert.equal(points[12][1],fraction);
  }
 }
});
