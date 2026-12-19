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
test('CMD LNAV + VNAV stay coupled during the right turn using the curved flight profile',()=>{
 require('../engine/fmc/trajectory-performance-v2.js');
 require('../engine/fmc/trajectory-predictor-v1.js');
 const m={...mode,values:{altitude:24000},modes:{...mode.modes,vertical:'VNAV'}};
 const perf={...rte,active:{...rte.active,GW_CG:'54/20',FUEL:'5',CI:'50',RESERVES:'2',CRZ_ALT:'FL240',CLB_SPEED:'291',CRZ_SPEED:'310'}};
 const source=src(),nav=Fmc.create();let fcc=Fcc.createState(),f={...seed(),altitudeFt:3715,radioAltitudeFt:460};
 const thrust={valid:true,engines:[{running:true,n1Percent:90},{running:true,n1Percent:90}],gearExtension:0};
 let curvedProfile=false,end=false,maxBelow=0;
 for(let i=0;i<1400;i++){
  const n=nav.evaluate(perf,source,f,m,{...cond,engines:2,n1Ready:true,fuelKg:5000,utcMs:i*250});
  assert.equal(n.fmcTrackValid,true);
  assert.equal(n.fmcVerticalValid,true,JSON.stringify({active:n.activeIdent,alt:f.altitudeFt,reason:n.verticalReason}));
  assert.equal(n.targetKt,f.altitudeFt<10000?250:291);
  if(f.altitudeFt<10000)maxBelow=Math.max(maxBelow,f.iasKt);
  if(n.activeIdent==='ORDOB'){end=true;break;}
  curvedProfile ||= n.performance?.ready===true&&n.performance.waypoints.some(p=>p.ident==='MSD'&&p.pathPoints?.length>5)&&n.performance.profile.length>0;
  const g=Fcc.evaluate(fcc,m,f,n);fcc=g.state;
  for(const a of g.actions)f=Flight.command(f,{...a,source:'FCC_CMD'});
  f=Flight.step(f,.25,thrust);
 }
 assert.ok(curvedProfile&&end&&f.altitudeFt>=9000&&f.iasKt>=287);
 assert.ok(maxBelow<250.5);
});
test('ORDO1A radius follows measured GS at 25°, uses a nominal fallback only without measured speed, and commits at 6000',()=>{
 const g=Fmc.create(),start={...seed(),windKt:0,trueTrackDeg:309.5,gsKt:225};
 const report=(vsFpm,gsKt,plan=rte)=>Fmc.create().evaluate(plan,src(),
  {...start,altitudeFt:4800,vsFpm,gsKt},mode,cond);
 const slow=report(850,225).sequence.directedTurns[0],fast=report(1800,225).sequence.directedTurns[0];
 const faster=report(1800,285).sequence.directedTurns[0];
 const expected=gs=>(gs*.514444)**2/(9.80665*Math.tan(25*Math.PI/180))/1852;
 assert.equal(fast.turnSpeedKt,225);assert.equal(fast.bankDeg,25);
 assert.equal(faster.turnSpeedKt,285);assert.equal(faster.bankDeg,25);
 assert.ok(Math.abs(fast.radiusNm-expected(225))<1e-10);
 assert.ok(Math.abs(faster.radiusNm-expected(285))<1e-10);
 assert.equal(slow.radiusNm,fast.radiusNm);
 assert.notDeepEqual(slow.points[0],fast.points[0]);
 const withConstraint={...rte,active:{...rte.active,LEG_CONSTRAINT_OIMM_OIII_2_MSD:'210/9000A'}};
 // A constraint is still retained but does not overwrite the observed
 // speed of a trainer already approaching the turn.
 const a=report(1800,225,withConstraint);
 assert.equal(a.sequence.directedTurns[0].turnSpeedKt,225);
 assert.equal(a.sequence.remainingLegs.find(l=>l.ident==='MSD').turnSpeedKt,210);
 const crossing={...start,lat:36.253,lon:59.612,altitudeFt:6001,gsKt:250,trueTrackDeg:309.5,elapsedSec:10};
 const unmeasured={...crossing,gsKt:null,tasKt:null,iasKt:null};
 for(const [plan,nominal] of [[rte,250],[withConstraint,210]]){
  const fallback=Fmc.create().evaluate(plan,src(),unmeasured,mode,cond).sequence.directedTurns[0];
  assert.equal(fallback.turnSpeedKt,nominal);
  assert.ok(Math.abs(fallback.radiusNm-expected(nominal))<1e-10);
 }
 g.evaluate(rte,src(),{...crossing,altitudeFt:5900,elapsedSec:9},mode,cond);
 const b=g.evaluate(rte,src(),crossing,mode,cond);
 const committed=b.sequence.directedTurns[0];
 assert.equal(committed.status,'CAPTURED');assert.equal(b.activeIdent,'MSD');
 assert.equal(committed.turnSpeedKt,250);assert.equal(committed.points[0].lat,crossing.lat);
 const c=g.evaluate(rte,src(),{...crossing,gsKt:211,vsFpm:970,elapsedSec:11},mode,cond);
 assert.deepEqual(c.sequence.directedTurns[0],committed);
 assert.ok(Number.isFinite(c.steeringHeadingDeg));
});
test('straight LNAV responds promptly to a half-mile lateral disturbance then recenters',()=>{
 const plan={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII',TO1:'TEST'},
  activeNavFixEvidence:{ORIGIN:runway,TO1:{ident:'TEST',lat:runway.lat+.36,lon:runway.lon}}};
 const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{}};
 const nav=Fmc.create();let fcc=Fcc.createState();
 let f={...seed(),lat:runway.lat+.04,lon:runway.lon+.01,trueHeadingDeg:0,trueTrackDeg:0,windKt:0};
 let capturedAt=null;
 for(let i=0;i<320;i++){
  const n=nav.evaluate(plan,source,f,mode,cond);
  if(i===0){const intercept=Flight.angle(0,n.trackDeg);assert.ok(n.crossTrackNm<-.4);assert.ok(intercept>=-20&&intercept<=-10);}
  if(Math.abs(n.crossTrackNm)<.1){capturedAt=i*.25;break;}
  let g=Fcc.evaluate(fcc,mode,f,n);fcc=g.state;
  for(const a of g.actions)f=Flight.command(f,{...a,source:'FCC_CMD'});
  f=Flight.step(f,.25);
 }
 assert.ok(capturedAt!==null&&capturedAt<=55,'recentered within 55 simulated seconds: '+capturedAt);
});
test('ORDOB published right-turn intercept keeps MSD-to-ORDOB centerline instead of rollout direct-to',()=>{
 const nav=Fmc.create(),msd={lat:legs[2].Latitude,lon:legs[2].Longitude};
 const ordo={lat:legs[3].Latitude,lon:legs[3].Longitude};
 const displaced={lat:36.197,lon:59.13},base={...seed(),altitudeFt:6100,windKt:0};
 nav.evaluate(rte,src(),{...base,...msd,trueHeadingDeg:240,trueTrackDeg:240,elapsedSec:1},mode,cond);
 const bearing=Fmc.segment(displaced,ordo,displaced,270,1).course;
 const f={...base,...displaced,trueHeadingDeg:bearing,trueTrackDeg:bearing,elapsedSec:2};
 const n=nav.evaluate(rte,src(),f,mode,cond);
 assert.equal(n.activeIdent,'ORDOB');
 assert.deepEqual(n.sequence.legStart,msd);
 assert.ok(Math.abs(n.crossTrackNm)>2.9);
 const expected=Fmc.greatCircleSegment(msd,ordo,f,f.trueTrackDeg,4).course;
 assert.ok(Math.abs(Flight.angle(expected,n.courseTrueDeg))<.001);
 const cmd=Fcc.evaluate(Fcc.createState(),mode,f,n).actions.find(a=>a.type==='HEADING');
 assert.ok(Math.abs(Flight.angle(bearing,cmd.value))>30,'do not replace cross-track with bearing-to');
});
test('downstream EXEC keeps actual conditional path on EHSI but does not rebase flown ATA',()=>{
 const nav=Fmc.create(),point={lat:36.28,lon:59.55};let tick=0;
 const sample=(p,h,ft=6100,plan=rte)=>nav.evaluate(plan,src(),
  {...seed(),...p,trueHeadingDeg:h,trueTrackDeg:h,altitudeFt:ft,elapsedSec:++tick},mode,{...cond,utcMs:tick*1000});
 sample(point,309.5,5995);
 let current=sample(point,309.5,6001),arc=current.sequence.directedTurns.find(x=>x.status==='CAPTURED');
 for(const p of arc.points)current=sample(p,arc.exitCourse);
 const old=current.sequence;
 const revised={...rte,routeRevision:2,active:{...rte.active,TO1:'TEST',VIA1:'DIRECT'},activeNavFixEvidence:{TO1:{ident:'TEST',lat:36.27,lon:57.9}}};
 const off={lat:arc.exit.lat+.005,lon:arc.exit.lon+.005};
 const next=sample(off,arc.exitCourse,6200,revised),q=next.sequence;
 assert.equal(next.activeIdent,'MSD');
 assert.deepEqual(q.legStart,old.legStart);
 assert.deepEqual(q.directedTurns[0].points,arc.points);
 assert.ok(Math.abs(next.crossTrackNm)>.3);
 assert.deepEqual(q.routePathHistory,old.routePathHistory);
 assert.ok(q.routePathHistory.some(x=>x.ident==='(6000)'&&x.lat===point.lat&&x.lon===point.lon));
 assert.ok(q.history.every(x=>x.routeRevision===1),'do not rebase ATA/RTA evidence');
 assert.ok(q.routePathHistory.every(x=>!Object.hasOwn(x,'ata')));
 const map=display(q,next.performance,off,null,'MAP',(_,p)=>({x:p.lon,y:p.lat}));
 assert.ok(map.points.some(p=>p.name==='(6000)'&&p.lat===point.lat&&p.lon===point.lon));
});
test('active LNAV reacquires the published ORDOB HOLD fix before choosing its entry',()=>{
 const fix={ident:'ORDOB',lat:legs[3].Latitude,lon:legs[3].Longitude};
 const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{}}};
 const m={power:true,modes:{autopilot:'CMD_A',lateral:'LNAV',vertical:'ALT_HOLD'},
  axisControl:{roll:'CMD',pitch:'CMD'},values:{altitude:17000}};
 const conditions={power:true,positionValid:true,variation:0,adcValid:false};
 for(const dir of ['R','L'])for(const windKt of [0,45]){
  const h={...fix,origin:'OIMM',dest:'OIII',inbound:260,dir,dist:4};
  const plan={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII',TO1:'ORDOB',VIA1:'DIRECT',HOLD_1:JSON.stringify(h)},
   activeNavFixEvidence:{ORIGIN:{lat:legs[2].Latitude,lon:legs[2].Longitude},TO1:fix}};
  const q=Fmc.create();let state=Fcc.createState(),f={...Flight.newScenario({
   airport:'OIMM',preset:'MANUAL',airborne:true,speedKt:225,altitudeFt:17000,headingDeg:270}),
   lat:fix.lat+.01,lon:fix.lon-.006,windKt,windFromDeg:40};
  let captured=false,lap=false;
  for(let t=0;t<900;t+=.5){
   const x=q.evaluate(plan,source,f,m,conditions);
   if(x.hold?.active&&!captured){
    assert.ok(x.distanceNm<.35,'The named fix must actually be crossed before entry starts');
    captured=true;
   }
   if(x.hold?.lap===1){lap=true;break;}
   const out=Fcc.evaluate(state,m,f,x);state=out.state;
   for(const a of out.actions)f=Flight.command(f,{...a,source:'FCC_CMD'});
   f=Flight.step(f,.5);
  }
  assert.ok(captured&&lap,dir+' / '+windKt+' kt');
  const inactive=Fmc.create(),mcp={...m,modes:{...m.modes,lateral:'HDG_SEL'}};
  const displaced={...f,lat:fix.lat+.07,lon:fix.lon-.015,trueHeadingDeg:270,trueTrackDeg:270,elapsedSec:1};
  inactive.evaluate(plan,source,displaced,mcp,conditions);
  const result=inactive.evaluate(plan,source,{...displaced,elapsedSec:2},mcp,conditions);
  assert.equal(result.lnavEngage,false);assert.equal(result.hold,null);
 }
});
