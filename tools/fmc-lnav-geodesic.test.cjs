'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const fmc=require(process.env.LNAV_S31_OWNER||path.join(__dirname,'../engine/afds/fmc-training-guidance-v1.js'));
const rad=Math.PI/180,earth=3440.065;
const angle=(a,b)=>Math.abs(((b-a+540)%360)-180);
test('SHI LNAV acquisition at most 3 NM or forward <=90°, strictly before the active fix',()=>{
 const a={lat:0,lon:10},b={lat:0,lon:15};
 const sample=(nm,lon,h)=>fmc.greatCircleSegment(a,b,{lat:nm/earth/rad,lon},h);
 assert.ok(sample(2.99,13,270).engage,'any heading inside 3 NM');
 assert.ok(!sample(3.01,13,270).engage);
 assert.ok(sample(6,13,180).engage,'right angle intercept reaches the leg before the fix');
 assert.ok(!sample(6,13,181).engage,'the course intersection is over 90 degrees');
 assert.ok(!sample(6,16,180).engage,'intersects the continuation beyond the waypoint');
 assert.ok(!sample(6,15,180).engage,'at the active waypoint is not before it');
 assert.ok(!sample(6,9,180).engage,'intersects the track behind the leg start');
 assert.ok(sample(-6,13,0).engage,'mirrored approach from the other side');
 assert.ok(!sample(6,13,90).engage,'no forward intersection lying inside this leg');
});
test('standard fixed legs use changing geodesic course and latitude, including around the dateline',()=>{
 for(const rotate of [0,179]){
  const lon=x=>((x+180+rotate)%360+360)%360-180;
  const from={lat:60,lon:lon(-60)},to={lat:60,lon:lon(60)};
  const center={lat:Math.atan(Math.tan(60*rad)/Math.cos(60*rad))/rad,lon:lon(0)};
  const a=fmc.greatCircleSegment(from,to,from,90),b=fmc.greatCircleSegment(from,to,center,90);
  assert.ok(a.course<40&&a.course>30);
  assert.ok(Math.abs(b.along-b.len/2)<1e-8);
  assert.ok(Math.abs(b.xtk)<1e-8);assert.ok(angle(b.course,90)<1e-7);
  const oldParallel=fmc.greatCircleSegment(from,to,{lat:60,lon:lon(0)},90);
  assert.ok(Math.abs(oldParallel.xtk)>800,'parallel of latitude is not this great circle');
 }
});
test('executed FMC route publishes the geodesic active course to guidance, not the next fix bearing',()=>{
 const a={lat:60,lon:-60},b={ident:'EAST',lat:60,lon:60},d={ident:'DEST',lat:59,lon:62};
 const lat=Math.atan(Math.tan(60*rad)/Math.cos(60*rad))/rad;
 const route={routeActivated:true,routeRevision:1,active:{ORIGIN:'TEST',DEST:'DEST',TO1:'EAST',TO2:'DEST'},activeNavFixEvidence:{ORIGIN:a,TO1:b,TO2:d,DEST:d}};
 const source={connected:true,activeContext:{origin:'TEST',destination:'DEST'},active:{geometries:{}}};
 const frame={lat,lon:-5,trueHeadingDeg:90,trueTrackDeg:90,iasKt:240,gsKt:250,tasKt:250,altitudeFt:14000,airborne:true,elapsedSec:2};
 const output=fmc.create().evaluate(route,source,frame,{modes:{lateral:'LNAV'},values:{altitude:14000}},{power:true,positionValid:true,variation:0});
 assert.equal(output.activeIdent,'EAST');assert.ok(output.fmcTrackValid);assert.ok(output.lnavEngage);
 assert.ok(output.courseTrueDeg<90&&output.courseTrueDeg>80);
 assert.ok(angle(output.courseTrueDeg,fmc.greatCircleSegment(a,b,frame,90).course)<1e-8);
 assert.deepEqual(output.sequence.legStart,a);
});
