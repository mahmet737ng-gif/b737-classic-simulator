'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Core=require('../../engine/flight/flight-scenario-core-v1.js'),FCC=require('../../engine/afds/fcc-flight-guidance-v1.js');
const FMC=require('../../engine/afds/fmc-training-guidance-v1.js'),Mcp=require('../../engine/afds/mcp-mode-core-v1.js');
const Dyn=require('../../engine/integration/isn-engine-start-dynamics-v1.js'),Servo=require('../../engine/afds/autothrottle-speed-servo-v1.js');
const Sim=require('../standalone-sim-v1.js');
require('../../engine/fmc/trajectory-predictor-v1.js');require('../../engine/fmc/trajectory-performance-v2.js');
const WMM=require('../../engine/efis/wmm2025-magnetic-model-v1.js'),date=new Date('2026-12-19T12:00:00Z');
const newModel=()=>Sim.create({Core,FCC,FMC,Mcp,Dyn,Servo},{variationAt:p=>WMM.evaluate({lat:p.lat,lon:p.lon,altitudeFt:p.altitudeFt??0,date}).declinationDeg,utcMs:()=>+date});
// Focused numeric fixtures from the installed public AIRAC 2611 bank, not ARP
// substitutes: RWY 29L and its reciprocal 11R at OIII, DAXI1A procedure.
const row=(runway,lat,lon,alt,hdg)=>({runway,threshold_lat:lat,threshold_lon:lon,airport_elevation_ft:alt,magnetic_heading_deg:hdg});
const record={icao:'OIII',source_cycle:'AIRAC-2611',published_runways:['29L','11R'],runways:[row('29L',35.682414,51.333628,3962,285),row('11R',35.692703,51.298344,3962,105)]};
const anchor=Sim.threshold(Core,record,'29L');
const to=(lat,lon,ident)=>({lat,lon,ident});
const rus=to(35.445472216666666,50.90536111666667,'RUS'),dax=to(34.85972221666667,49.58166666666666,'DAXIL');
const a2=(point,name)=>({...Core.move(point.lat,point.lon,70,100),ident:name});
function fixture(crz='FL250'){
 const s={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIII',DEST:'OIMM',TO1:'TEST1',VIA1:'DCT',CRZ_ALT:crz,ZFW:'48.0',FUEL:'6.0',RESERVES:'2.0',CI:'15',RUNWAY:'29L'},
  activeNavFixEvidence:{TO1:a2(dax,'TEST1'),DEST:{...Core.AIRPORTS.OIMM,ident:'OIMM'}}};
 const legs=[{Type:'ConstHdgtoAlt',Hdg_Crs_value:'285',Hdg_Crs:'TRK',Altitude:'4360'},...([rus,dax].map(p=>({Type:'Normal',Name:p.ident,Latitude:p.lat,Longitude:p.lon})))];
 const bank={connected:true,activeRevision:1,activeContext:{origin:'OIII',destination:'OIMM'},active:{runways:{'DEP@OIII':'29L'},geometries:{'SID@OIII':{program:{version:'IRAN-ROUTE-PREVIEW-V2',input:{legs}}}},selections:{'SID@OIII':{runway:'29L'}}}};
 return {s,bank};
}
function run(m,s,bank,sec){for(let n=0;n<sec;n++)m.step(s,bank,1);}
test('verified threshold is exact, with separate physical line-up and final positions',()=>{
 assert.ok(anchor);assert.equal(anchor.lat,record.runways[0].threshold_lat);assert.equal(anchor.lon,record.runways[0].threshold_lon);
 assert.equal(anchor.courseTrueDeg,Core.bearing(anchor,{lat:record.runways[1].threshold_lat,lon:record.runways[1].threshold_lon}));
 assert.equal(Sim.threshold(Core,{...record,source_cycle:'OTHER'},'29L'),null);
 assert.equal(Sim.threshold(Core,{...record,runways:[record.runways[0]]},'29L'),null);
 const m=newModel();m.load(anchor);
 assert.deepEqual([m.view().flight.lat,m.view().flight.lon,m.view().flight.altitudeFt,m.view().flight.iasKt],[anchor.lat,anchor.lon,3962,0]);
 m.load(anchor,'LINE_UP');assert.ok(Math.abs(Core.distanceNm(m.view().flight,anchor)*6076.1155-200)<1e-5);assert.equal(m.view().flight.airborne,false);
 m.load(anchor,'FINAL_5');assert.equal(m.view().flight.airborne,true);assert.ok(Math.abs(Core.distanceNm(m.view().flight,anchor)-5)<1e-7);
});
test('Start rejects non-EXEC, conflicting runway or origin, and unqualified first legs',()=>{
 const {s,bank}=fixture(),m=newModel();m.load(anchor);
 assert.equal(m.start({...s,routeActivated:false},bank),false);
 assert.equal(m.start({...s,active:{...s.active,RUNWAY:'29R'}},bank),false);
 assert.match(m.view().notice,/RUNWAY MUST MATCH 29L/);
 assert.equal(m.start({...s,active:{...s.active,ORIGIN:'OIMM'}},bank),false);
 assert.match(m.view().notice,/ORIGIN MUST MATCH OIII/);
 const broken={...bank,active:{...bank.active,geometries:{}}};
 assert.equal(m.start(s,broken),false);
});
test('shared propulsion rotates and captures actual LNAV/VNAV, sequencing rather than replaying',()=>{
 const {s,bank}=fixture(),m=newModel();m.load(anchor);assert.equal(m.start(s,bank),true);
 run(m,s,bank,28);const roll=m.view();assert.equal(roll.flight.airborne,false);assert.ok(roll.flight.iasKt>60);
 run(m,s,bank,72);const air=m.view();assert.equal(air.flight.airborne,true);
 assert.ok(air.flight.radioAltitudeFt>400);assert.equal(air.afds.modes.autopilot,'CMD_A');
 assert.equal(air.afds.modes.lateral,'LNAV');assert.equal(air.afds.modes.vertical,'VNAV');
 assert.equal(air.guide.sequence.flownLegs[0].ident,'(4360)');assert.equal(air.guide.activeIdent,'RUS');
 assert.ok(Math.abs(air.guide.crossTrackNm)<1);assert.ok(air.engine.fuelUsedKg>0);
 const lat=air.flight.lat,lon=air.flight.lon;
 m.prepare({...s,routeRevision:2,active:{...s.active,CRZ_ALT:'FL240'}},{...bank,activeRevision:2});
 assert.deepEqual([m.view().flight.lat,m.view().flight.lon],[lat,lon]);
 assert.ok(m.halt());run(m,s,bank,5);assert.equal(m.view().flight.lon,lon);
 assert.ok(m.halt());run(m,s,bank,5);assert.notEqual(m.view().flight.lon,lon);
});
test('missing PERF does not assert VNAV or leave takeoff thrust on indefinitely',()=>{
 const {s,bank}=fixture(''),m=newModel();m.load(anchor);m.start(s,bank);run(m,s,bank,240);
 const x=m.view();assert.equal(x.afds.modes.vertical,null);assert.equal(x.afds.modes.thrust,'SPEED');
 assert.ok(x.flight.iasKt>175&&x.flight.iasKt<238);assert.ok(x.flight.radioAltitudeFt<1800);
});
test('jump positions 2 or 5 NM inbound, paused and without mutating EXEC',()=>{
 const {s,bank}=fixture(),m=newModel();m.load(anchor);m.prepare(s,bank);
 for(const nm of [2,5]){assert.ok(m.jump(s,bank,2,nm));m.prepare(s,bank);
  const x=m.view();assert.equal(x.status,'PAUSED');assert.equal(x.flight.airborne,true);
  assert.ok(Math.abs(Core.distanceNm(x.flight,dax)-nm)<1e-7);assert.equal(s.active.QRH_START_LEG,undefined);
 }
});
test('training PERF preset only fills missing fields without overriding crew selections',()=>{
 const s={active:{CI:'',GW_CG:'56.0/19',CRZ_ALT:'FL240',RESERVES:'3.0'},pending:{CI:'25'}};
 Sim.seedPerfDefaults(s);
 assert.deepEqual(s.active,{CI:'',GW_CG:'56.0/19',CRZ_ALT:'FL240',RESERVES:'3.0',FUEL:'6.0'});
 Sim.seedPerfDefaults(s);assert.deepEqual(s.pending,{CI:'25'});
 const reset={active:{CI:''},pending:{}};
 Sim.seedPerfDefaults(reset);assert.deepEqual(reset.active,{CI:'15',ZFW:'48.0',FUEL:'6.0',RESERVES:'2.0'});
});
