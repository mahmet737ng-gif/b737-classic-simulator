'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const FMC=require('../engine/afds/fmc-training-guidance-v1.js');
const FCC=require('../engine/afds/fcc-flight-guidance-v1.js');
const session={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII',TO1:'ORDO3'},
 activeNavFixEvidence:{ORIGIN:{lat:35,lon:50,elevationFt:2000},TO1:{ident:'ORDO3',lat:35,lon:51}}};
const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{}}};
const modes=lateral=>({power:true,modes:{autopilot:'CMD_A',lateral},axisControl:{roll:'CMD'},values:{heading:90}});
test('valid off-track correction is still applied in active LNAV outside initial capture envelope',()=>{
 for(const [lat,correction] of [[35.1,135],[34.9,45]]){
  const flight={schema:'B737_FLIGHT_SCENARIO_STATE_V1',lat,lon:50.25,trueHeadingDeg:90,trueTrackDeg:90,iasKt:278,gsKt:381,altitudeFt:20120,airborne:true,elapsedSec:42};
  const mcp=modes('LNAV'),nav=FMC.create().evaluate(session,source,flight,mcp,{power:true,positionValid:true,variation:0});
  assert.equal(nav.fmcTrackValid,true);
  assert.equal(nav.lnavEngage,false,'initial acquisition remains withheld');
  assert.equal(nav.lnavRecenterVerified,true);
  assert.equal(FCC.evaluate(FCC.createState(),mcp,flight,{...nav,lnavRecenterVerified:false}).actions.some(a=>a.type==='HEADING'),false,'explicit lost capture without centerline proof remains inhibited');
  assert.equal(nav.sequence.legStart.lon,50);
  assert.ok(Number.isFinite(nav.bearingTrueDeg));
  assert.notEqual(Math.round(nav.bearingTrueDeg),correction,'turn must not simply target next fix');
  const actual=FCC.evaluate(FCC.createState(),mcp,flight,nav);
  const hh=actual.actions.find(a=>a.type==='HEADING');
  assert.equal(Math.round(hh.value),correction);
  assert.equal(hh.lateralAuthority,'FMC_LNAV');
  assert.equal(FCC.evaluate(FCC.createState(),modes('HDG_SEL'),flight,{...nav,magneticVariationDeg:0}).actions.find(a=>a.type==='HEADING')?.value,90);
  assert.equal(FCC.evaluate(FCC.createState(),mcp,flight,{...nav,fmcTrackValid:false}).actions.some(a=>a.type==='HEADING'),false);
 }
});
