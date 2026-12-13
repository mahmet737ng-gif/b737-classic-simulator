'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../engine/flight/flight-scenario-core-v1.js');
function advance(s,seconds,dt=.1,propulsion=null){for(let i=0;i<Math.ceil(seconds/dt);i++)s=Core.step(s,dt,propulsion);return s;}
function almost(actual,expected,tolerance=.02){assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);}
test('pitot-static CAS to TAS and Mach remain available at FL370 without engine telemetry',()=>{
 let s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:37000,speedKt:180,headingDeg:290,vsFpm:0});
 assert.ok(s.tasKt>325&&s.tasKt<330,'180 KCAS at FL370 should be about 327 KTAS');
 assert.ok(Math.abs(s.gsKt-s.tasKt)<.001,'with zero wind, initial groundspeed equals TAS');
 const next=Core.step(s,.1,null);
 assert.equal(next.iasKt,180,'IAS is held when the ECU feed is absent');
 assert.ok(next.tasKt>325&&next.tasKt<330,'air-data conversion does not depend on engine telemetry');
 assert.ok(next.mach>.56&&next.mach<.58);
 assert.equal(next.maxClimbFpm,0,'no positive climb is fabricated without engine observations');
 assert.equal(next.flightPerformance,null,'stale engine performance is cleared on source loss');
});
test('all airport runway options have the correct 5 and 10 NM reciprocal final geometry',()=>{
 for(const icao of ['OIMM','OIII','OISS']){
  const a=Core.AIRPORTS[icao];
  for(const runway of Object.keys(a.runways)){
   for(const [preset,nm] of [['FINAL_5',5],['FINAL_10',10]]){
    const s=Core.newScenario({airport:icao,runway,preset});
    almost(Core.distanceNm(s,s.threshold),nm,.001);
    assert.equal(s.phase,'FINAL_APPROACH');assert.equal(s.airborne,true);
    assert.equal(s.trueHeadingDeg,a.runways[runway]);
    assert.ok(s.altitudeFt>a.elevationFt);
    assert.equal(s.georefQuality,'PROVISIONAL_ARP');
   }
  }
 }
});
test('ready runway stays stationary and ground altitude is runway elevation',()=>{
 let s=Core.newScenario({airport:'OIII',runway:'29L',preset:'RUNWAY_READY'});
 const before=[s.lat,s.lon];s=advance(s,80);
 assert.equal(s.airborne,false);assert.equal(s.phase,'GROUND_READY');
 assert.equal(s.altitudeFt,Core.AIRPORTS.OIII.elevationFt);
 assert.equal(s.radioAltitudeFt,0);assert.equal(s.iasKt,0);
 assert.deepEqual([s.lat,s.lon],before);
});
test('manual ground input cannot put the aircraft 3000 ft above airport while on ground',()=>{
 const s=Core.newScenario({airport:'OISS',preset:'MANUAL',airborne:false,
  altitudeFt:10000,headingDeg:270,speedKt:150,vsFpm:2500});
 assert.equal(s.altitudeFt,Core.AIRPORTS.OISS.elevationFt);
 assert.equal(s.iasKt,0);assert.equal(s.vsFpm,0);assert.equal(s.airborne,false);
});
test('ground roll requires observed engine N1 and eventually enters climb under takeoff thrust',()=>{
 let s=Core.newScenario({airport:'OIMM',preset:'RUNWAY_READY'});
 assert.throws(()=>Core.command(s,{type:'PAUSE_WRONG'}));
 s=Core.command(s,{type:'TAKEOFF_ROLL'});
 s=advance(s,20);
 assert.equal(s.iasKt,0,'no connected engine must not create speed');
 assert.equal(s.propulsion.source,'NO_ENGINE_OBSERVATION_NO_SYNTHETIC_THRUST');
 const idle={valid:true,engines:[{running:true,n1Percent:22},{running:true,n1Percent:22}]};
 s=advance(s,20,.1,idle);
 assert.equal(s.iasKt,0,'two engines at idle cannot cause synthetic takeoff roll');
 const takeoff={valid:true,engines:[{running:true,n1Percent:95},{running:true,n1Percent:95}]};
 s=advance(s,85,.1,takeoff);
 assert.equal(s.airborne,true);assert.equal(s.phase,'INITIAL_CLIMB');
 assert.ok(s.altitudeFt>Core.AIRPORTS.OIMM.elevationFt);
 assert.ok(s.vsFpm>0);assert.ok(s.iasKt>125);
});
test('at 73 kt engine idle yields negative speed trend, while real N1 spool yields positive trend',()=>{
 let s=Core.command(Core.newScenario({airport:'OIII',preset:'RUNWAY_READY'}),{type:'TAKEOFF_ROLL'});
 s={...s,iasKt:73,tasKt:73,gsKt:73};
 const idle={valid:true,engines:[{running:true,n1Percent:22},{running:true,n1Percent:22}]};
 const decel=Core.step(s,1,idle);
 assert.ok(decel.iasKt<73);
 assert.ok(decel.propulsion.accelerationKtSec<0);
 assert.equal(decel.propulsion.source,'EPFSI_PHYSICAL_GROUND_ROLL_MODEL');
 const missing=Core.step(s,1);
 assert.ok(missing.iasKt<73,'lost engine feedback cannot create acceleration');
 const takeoff={valid:true,engines:[{running:true,n1Percent:95},{running:true,n1Percent:95}]};
 const accel=Core.step(s,1,takeoff);
 assert.ok(accel.iasKt>73);
 assert.ok(accel.propulsion.accelerationKtSec>0);
 const oneEngine=Core.step(s,1,{valid:true,engines:[
  {running:true,n1Percent:95},{running:false,n1Percent:0}]});
 assert.ok(oneEngine.iasKt<accel.iasKt,'two engines should outperform one');
});
test('heading command banks and smoothly changes true heading without teleporting',()=>{
 let s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:10000,speedKt:220,headingDeg:0});
 s=Core.command(s,{type:'HEADING',value:90});const old=s.trueHeadingDeg;
 s=Core.step(s,.1);assert.ok(s.bankDeg>0&&s.bankDeg<3);
 s=advance(s,25);
 assert.ok(s.trueHeadingDeg>old+10&&s.trueHeadingDeg<90);
 assert.ok(s.bankDeg<=25);
});
test('fixed bank demand creates a coordinated turn with finite motion',()=>{
 let s=Core.newScenario({airport:'OISS',preset:'MANUAL',airborne:true,
  altitudeFt:12000,speedKt:210,headingDeg:10,bankDeg:20});
 s=advance(s,20);assert.ok(s.trueHeadingDeg>30);
 almost(s.bankDeg,20,1);
 for(const x of ['lat','lon','altitudeFt','trueHeadingDeg','trueTrackDeg','pitchDeg'])assert.ok(Number.isFinite(s[x]),x);
});
test('vertical speed command changes pressure-independent MSL altitude over time',()=>{
 let s=Core.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,
  altitudeFt:12000,speedKt:200,headingDeg:90,vsFpm:0});
 s=Core.command(s,{type:'VS',value:-1500});
 s=advance(s,60);assert.ok(s.altitudeFt<10800&&s.altitudeFt>9500);
 assert.ok(s.vsFpm<-1400);assert.ok(s.pitchDeg<2);
});
test('target altitude capture never overshoots commanded altitude',()=>{
 let s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:9000,speedKt:200,headingDeg:290});
 s=Core.command(s,{type:'ALTITUDE',value:10000});
 const climb={valid:true,engines:[{running:true,n1Percent:92},{running:true,n1Percent:92}]};
 s=advance(s,130,.1,climb);almost(s.altitudeFt,10000,30);
 assert.ok(s.vsFpm<=500);
});
test('EP-FSI serial 29340 rejects mass above AFM max takeoff weight',()=>{
 assert.throws(()=>Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:5000,speedKt:180,massKg:58060}),RangeError);
 const s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:5000,speedKt:180,massKg:58059});
 assert.equal(s.massKg,58059);
 assert.throws(()=>Core.command(s,{type:'AERO_CONFIG',massKg:58060,
  flapLever:0,flapActual:0,slatsFull:false,gearPosition:'UP'}),RangeError);
});

test('EP-FSI allows AFM max taxi mass on ground but blocks TAKEOFF_ROLL above max takeoff mass',()=>{
 const ground=Core.newScenario({airport:'OIII',preset:'RUNWAY_READY',massKg:58286});
 assert.equal(ground.massKg,58286);
 assert.throws(()=>Core.command(ground,{type:'TAKEOFF_ROLL'}),RangeError);
 assert.throws(()=>Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:5000,speedKt:180,massKg:58286}),RangeError);
 assert.throws(()=>Core.newScenario({airport:'OIII',preset:'RUNWAY_READY',massKg:58287}),RangeError);
});

test('takeoff rotation speed is weight/flap dependent and liftoff waits for wing lift support',()=>{
 const observed={valid:true,engines:[{running:true,n1Percent:92},{running:true,n1Percent:92}]};
 let s=Core.newScenario({airport:'OIII',preset:'RUNWAY_READY',massKg:58059});
 s=Core.command(s,{type:'AERO_CONFIG',flapLever:5,flapActual:5,slatsFull:false,
  gearPosition:'DOWN',massKg:58059});
 s=Core.command(s,{type:'TAKEOFF_ROLL'});
 s=Core.step(s,.1,observed);
 const stall=s.groundPerformance.aero.stallIasKt;
 const vr=Math.max(145,stall*1.10);
 assert.ok(s.rotationSpeedKt>=stall*1.10-1e-6);
 const below={...s,iasKt:vr,gsKt:vr,pitchDeg:7.5,rotationStarted:true,
  takeoffAutoMode:false,target:{...s.target,verticalMode:'PITCH',pitchDeg:8}};
 const notLifting=Core.step(below,.1,observed);
 assert.equal(notLifting.airborne,false,'speed alone cannot force liftoff before wing lift supports weight');
 const supported=Core.step(notLifting,.1,observed);
 assert.equal(supported.airborne,true,'liftoff becomes available after lift reaches aircraft weight');
});

test('EP-FSI maximum operating altitude prevents climb above 37,000 ft but permits descent',()=>{
 let s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:36999,speedKt:180,headingDeg:290,vsFpm:2000});
 const takeoffRating={valid:true,engines:[
  {running:true,n1Percent:98},{running:true,n1Percent:98}]};
 s=advance(s,5,.1,takeoffRating);
 assert.equal(s.maxOperatingAltitudeFt,37000);
 assert.equal(s.altitudeFt,37000,'the aircraft cannot climb through the AFM operating ceiling');
 assert.equal(s.operatingAltitudeLimitActive,true);
 assert.equal(s.vsFpm,0,'positive vertical motion is stopped at the limit');
 s=Core.command(s,{type:'VS',value:-1000});
 s=advance(s,5,.1,takeoffRating);
 assert.ok(s.altitudeFt<37000,'the altitude limit does not block a commanded descent');
});

test('AFM FL370 operating altitude limit blocks further climb regardless of excess power',()=>{
 const observed={valid:true,engines:[{running:true,n1Percent:98},{running:true,n1Percent:98}]};
 let s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:37000,speedKt:180,vsFpm:1500});
 assert.equal(s.maxOperatingAltitudeFt,37000);
 assert.equal(s.operatingAltitudeLimitActive,true);
 s={...s,vsFpm:1500,target:{...s.target,verticalMode:'VS',vsFpm:1500}};
 const next=Core.step(s,.1,observed);
 assert.equal(next.altitudeFt,37000,'positive engine excess power cannot exceed AFM max operating altitude');
 assert.equal(next.vsFpm,0,'vertical speed is stopped at the operating limit');
 assert.equal(next.operatingAltitudeLimitActive,true);
});

test('AFM FL370 operating limit blocks positive vertical speed even with two engines',()=>{
 const observed={valid:true,engines:[{running:true,n1Percent:98},{running:true,n1Percent:98}]};
 const initial=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:37000,speedKt:180,vsFpm:1500});
 assert.equal(initial.maxOperatingAltitudeFt,37000);
 assert.equal(initial.operatingAltitudeLimitActive,true);
 const commandState={...initial,vsFpm:1500,
  target:{...initial.target,verticalMode:'VS',vsFpm:1500}};
 const next=Core.step(commandState,.1,observed);
 assert.equal(next.altitudeFt,37000);
 assert.equal(next.vsFpm,0);
 assert.equal(next.operatingAltitudeLimitActive,true);
});

test('OEI ALT ACQ does not advance an upward capture profile without positive excess power at FL410',()=>{
 let s=Core.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  altitudeFt:41000,speedKt:180,headingDeg:290,vsFpm:1500});
 s=Core.command(s,{type:'ALT_ACQ',value:42000});
 const oei={valid:true,engines:[{running:true,n1Percent:98},{running:false,n1Percent:0}]};
 const initialAltitude=s.altitudeFt,initialElapsed=s.altitudeCapture.elapsedSec;
 for(let i=0;i<50;i++)s=Core.step(s,.1,oei);
 assert.equal(s.altitudeFt,initialAltitude,'capture curve cannot add altitude without computed excess power');
 assert.equal(s.altitudeCapture.elapsedSec,initialElapsed,'blocked capture remains resumable if power becomes available');
 assert.ok(Number.isFinite(s.altitudeCapture.durationSec));
 assert.equal(s.maxClimbFpm,0);
});

test('final starts descending on glideslope and can touch down',()=>{
 let s=Core.newScenario({airport:'OIII',runway:'29L',preset:'FINAL_5'});
 const initial=s.altitudeFt;
 s=advance(s,20);
 assert.ok(s.altitudeFt<initial-150,`final failed to descend: ${s.altitudeFt}`);
 s=advance(s,120);
 assert.equal(s.airborne,false);assert.equal(s.phase,'LANDING_ROLL');
 assert.equal(s.altitudeFt,Core.AIRPORTS.OIII.elevationFt);
});
test('invalid limits and airports are rejected instead of silently clamped',()=>{
 assert.throws(()=>Core.newScenario({airport:'ZZZZ'}),RangeError);
 assert.throws(()=>Core.newScenario({airport:'OIMM',runway:'88'}),RangeError);
 assert.throws(()=>Core.newScenario({preset:'FINAL_12'}),RangeError);
 assert.throws(()=>Core.newScenario({preset:'MANUAL',airborne:true,speedKt:0,altitudeFt:10000}),RangeError);
 assert.throws(()=>Core.step(Core.newScenario(),NaN),RangeError);
});

test('fuel imbalance banks the trainer toward the heavier wing in flight',()=>{
 const state=Core.newScenario({airport:'OIII',runway:'29L',preset:'FINAL_10'});
 const balanced=Core.step(state,.5,{fuelImbalanceKg:0});
 const right=Core.step(state,.5,{fuelImbalanceKg:906});
 const left=Core.step(state,.5,{fuelImbalanceKg:-906});
 assert.ok(right.bankDeg>balanced.bankDeg);
 assert.ok(left.bankDeg<balanced.bankDeg);
 assert.equal(right.fuelBalance.rollBiasDegSec,.24);
});
