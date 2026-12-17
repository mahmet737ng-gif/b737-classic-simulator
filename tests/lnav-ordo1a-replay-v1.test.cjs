'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Fmc=require('../engine/afds/fmc-training-guidance-v1.js');
const Fcc=require('../engine/afds/fcc-flight-guidance-v1.js');
const Flight=require('../engine/flight/flight-scenario-core-v1.js');
const display=require('../tools/ehsi-completed-route/route.cjs');
// Published training data from the owner's AIRAC 2611 OIMM package.
const runway={lat:36.224014,lon:59.657142,alt:3266};
const legs=[
 {Type:'ConstHdgtoAlt',Hdg_Crs_value:'310',Hdg_Crs:'TRK',Altitude:'3670'},
 {Type:'ConstHdgtoAlt',Hdg_Crs_value:'305',Hdg_Crs:'TRK',Altitude:'6000'},
 {Type:'Normal',Name:'MSD',Latitude:36.23116666666667,Longitude:59.65055556666667,
  Altitude:'9000',AltitudeRestriction:'Above',Sp_Turn:'Right'},
 {Type:'Normal',Name:'ORDOB',Latitude:36.26916666666666,Longitude:58.417777783333335,Sp_Turn:'Right'}
];
const src=(procedure=legs)=>({connected:true,activeContext:{origin:'OIMM',destination:'OIII'},
 active:{selections:{'SID@OIMM':true},geometries:{'RUNWAY_DEP@OIMM':{fixes:[runway]},
  'SID@OIMM':{program:{version:'IRAN-ROUTE-PREVIEW-V2',input:{legs:procedure}}}}}});
const rte={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII'}};
const mode={power:true,values:{altitude:16000,verticalSpeed:1550},
 axisControl:{pitch:'CMD',roll:'CMD'},modes:{autopilot:'CMD_A',lateral:'LNAV',vertical:'VS'}};
const cond={power:true,positionValid:true,variation:4.5};
const seed=()=>({...Flight.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,speedKt:225,
 altitudeFt:3500,headingDeg:322,vsFpm:1550}),lat:runway.lat,lon:runway.lon,windKt:28,windFromDeg:50});
test('closed-loop ORDO1A maintains wind-corrected track until 6000, then right turn and MSD capture',()=>{
 const fmc=Fmc.create();let fcc=Fcc.createState(),f=seed(),banks=[],reachedMsD=false,terminal=null;
 for(let i=0;i<1400;i++){
  const n=fmc.evaluate(rte,src(),f,mode,cond);
  if(f.altitudeFt>4400&&f.altitudeFt<5999){
   assert.equal(n.activeIdent,'(6000)');
   assert.ok(Math.abs(Flight.angle(309.5,f.trueTrackDeg))<1);
   assert.ok(Math.abs(n.crossTrackNm)<.1);
  }
  if(n.activeIdent==='MSD'){
   assert.ok(f.altitudeFt>=6000);
   reachedMsD=true;banks.push(f.bankDeg);
   terminal=n.sequence.history.find(h=>h.ident==='(6000)');
  }
  if(n.activeIdent==='ORDOB')break;
  const g=Fcc.evaluate(fcc,mode,f,n);fcc=g.state;
  for(const a of g.actions)f=Flight.command(f,{...a,source:'FCC_CMD'});
  f=Flight.step(f,.25);
 }
 assert.ok(reachedMsD&&terminal?.altitudeFt>=6000);
 assert.ok(Math.max(...banks)>24&&Math.max(...banks)<=25);
 assert.ok(banks.some(x=>x>20)&&Math.min(...banks)>-2);
 const last=fmc.evaluate(rte,src(),f,mode,cond);
 assert.equal(last.activeIdent,'ORDOB');
 assert.ok(last.sequence.history.some(h=>h.ident==='MSD'));
});
test('6,000-ft turn projects farther with a slower climb, both before and after the first altitude leg',()=>{
 const offset=(o,p)=>({x:p.lon-o.lon,y:p.lat-o.lat});
 function draw(alt,vs){
  const f={...seed(),altitudeFt:alt,vsFpm:vs},g=Fmc.create();
  const a=g.evaluate(rte,src(),f,mode,cond);
  const map=display(a.sequence,a.performance,f,null,'MAP',offset);
  assert.ok(map.points.some(p=>p.name==='MSD'&&p.leg==='ACTIVE'));
  const turn=map.points.find(p=>p.name==='(6000)');
  assert.ok(turn?.estimated);
  return Math.hypot(turn.x,turn.y);
 }
 for(const altitude of [3550,4200])assert.ok(draw(altitude,850)>draw(altitude,1700)*1.7);
});
test('published HDG remains a heading while published TRK receives wind correction',()=>{
 const f=seed();
 const track=Fmc.create().evaluate(rte,src(),f,mode,cond);
 const heading=Fmc.create().evaluate(rte,src([{...legs[0],Hdg_Crs:'HDG'},...legs.slice(1)]),f,mode,cond);
 assert.equal(heading.steeringHeadingDeg,314.5);
 assert.ok(Math.abs(track.steeringHeadingDeg-heading.steeringHeadingDeg)>3);
});
test('CMD LNAV + VNAV stay coupled during the right turn despite optimistic straight-chord altitude timing',()=>{
 require('../engine/fmc/trajectory-performance-v2.js');
 require('../engine/fmc/trajectory-predictor-v1.js');
 const m={...mode,values:{altitude:24000},modes:{...mode.modes,vertical:'VNAV'}};
 const perf={...rte,active:{...rte.active,GW_CG:'54/20',FUEL:'5',CI:'50',RESERVES:'2',CRZ_ALT:'FL240',CLB_SPEED:'291',CRZ_SPEED:'310'}};
 const source=src(),nav=Fmc.create();let fcc=Fcc.createState(),f={...seed(),altitudeFt:3715,radioAltitudeFt:460};
 const thrust={valid:true,engines:[{running:true,n1Percent:90},{running:true,n1Percent:90}],gearExtension:0};
 let advisory=false,end=false,maxBelow=0;
 for(let i=0;i<1400;i++){
  const n=nav.evaluate(perf,source,f,m,{...cond,engines:2,n1Ready:true,fuelKg:5000,utcMs:i*250});
  assert.equal(n.fmcTrackValid,true);
  assert.equal(n.fmcVerticalValid,true,JSON.stringify({active:n.activeIdent,alt:f.altitudeFt,reason:n.verticalReason}));
  assert.equal(n.targetKt,f.altitudeFt<10000?250:291);
  if(f.altitudeFt<10000)maxBelow=Math.max(maxBelow,f.iasKt);
  if(n.activeIdent==='ORDOB'){end=true;break;}
  advisory ||= n.verticalReason==='TURN_ALTITUDE_FORECAST_LIMITED';
  const g=Fcc.evaluate(fcc,m,f,n);fcc=g.state;
  for(const a of g.actions)f=Flight.command(f,{...a,source:'FCC_CMD'});
  f=Flight.step(f,.25,thrust);
 }
 assert.ok(advisory&&end&&f.altitudeFt>=9000&&f.iasKt>=287);
 assert.ok(maxBelow<250.5);
});
