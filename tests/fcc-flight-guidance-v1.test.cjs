'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Guidance=require('../engine/afds/fcc-flight-guidance-v1.js');
const Flight=require('../engine/flight/flight-scenario-core-v1.js');
function mcp(){
 return {power:true,values:{heading:134,altitude:10000,verticalSpeed:2000,speed:241},
  controls:{fd:{left:true,right:true}},flightDirectorBarsRetracted:false,
  modes:{autopilot:'CMD_A',lateral:'HDG_SEL',vertical:'VS',thrust:'SPEED'},
  axisControl:{pitch:'CMD',roll:'CMD'},bankAngleLimit:20,
  speedDisplayMode:'IAS',nav:{loc:false,gs:false},capture:{pitch:null,roll:null}};
}
const evaluateMag=(state,mcp,frame,nav={magneticVariationDeg:5})=>
 Guidance.evaluate(state,mcp,frame,nav);
function frame(){
 return Flight.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
  speedKt:210,altitudeFt:8000,headingDeg:85,vsFpm:0});
}
test('CMD HDG SEL magnetic 134 commands true 139 with 5deg east variation and both FD commands',()=>{
 const m=mcp(),f=frame();
 const o=evaluateMag(Guidance.createState(),m,f);
 assert.equal(o.status,'COUPLED_CMD');
 assert.equal(o.fd.captain,true);assert.equal(o.fd.firstOfficer,true);
 assert.ok(o.actions.some(a=>a.type==='HEADING'&&a.value===139));
 assert.ok(o.actions.some(a=>a.type==='VS'&&a.value===2000));
 assert.ok(o.actions.some(a=>a.type==='BANK_LIMIT'&&a.value===20));
 assert.ok(o.rollCommandDeg>0);
 assert.ok(o.pitchCommandDeg>f.pitchDeg);
});
test('FD bars are independently gated by each mode, with CMD training guidance active',()=>{
 const m=mcp();m.controls.fd.right=false;
 let o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.fd.captain,true);assert.equal(o.fd.firstOfficer,true,
  'CMD training guidance stays available when one FD selector is off');
 m.modes.lateral='LNAV';
 o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.fd.captain,true);
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:false});
 assert.ok(o.reasons.includes('LNAV_ACTIVE_LEG_TRACK_NOT_VERIFIED'));
 m.modes.lateral='HDG_SEL';m.flightDirectorBarsRetracted=true;
 o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.fd.captain,false);
});
test('HDG bank command honors selected MCP bank angle limit',()=>{
 const m=mcp();m.bankAngleLimit=10;const o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.rollCommandDeg,10);
});
test('ALT HOLD captures actual altitude on engagement, not MCP altitude window',()=>{
 const m=mcp(),f=frame();m.modes.vertical='ALT_HLD';
 let o=evaluateMag(Guidance.createState(),m,f);
 assert.equal(o.actions.find(a=>a.type==='ALTITUDE').value,f.altitudeFt);
 const future={...f,altitudeFt:f.altitudeFt+300};
 o=evaluateMag(o.state,m,future);
 assert.equal(o.actions.find(a=>a.type==='ALTITUDE').value,f.altitudeFt);
});
test('V/S acquires based on actual rate and height, and ALT HOLD waits for ramp completion',()=>{
 const m=mcp();let f=frame();
 let o=evaluateMag(Guidance.createState(),m,f);
 assert.equal(o.altAcquireConfirmed,false);
 assert.ok(!o.actions.some(a=>a.type==='ALT_ACQ'));
 f={...f,altitudeFt:9800,vsFpm:1850};
 o=evaluateMag(o.state,m,f);
 assert.equal(o.altAcquireConfirmed,false,'200 ft is beyond the deceleration distance');
 f={...f,altitudeFt:9890,vsFpm:1850,elapsedSec:2};
 o=evaluateMag(o.state,m,f);
 assert.equal(o.altAcquireConfirmed,true);
 assert.ok(o.actions.some(a=>a.type==='ALT_ACQ'&&a.value===10000));
 const Capture=require('../engine/flight/altitude-capture-training-v1.js');
 let plan=Capture.begin({altitudeFt:f.altitudeFt,targetAltitudeFt:10000,vsFpm:f.vsFpm});
 while(plan.phase!=='HELD')plan=Capture.advance(plan,Math.min(1,plan.durationSec-plan.elapsedSec));
 m.capture.pitch='ALT_ACQ';
 f={...f,altitudeCapture:plan,
  altitudeFt:10000,vsFpm:0,elapsedSec:2+plan.durationSec};
 o=evaluateMag(o.state,m,f);
 assert.equal(o.altitudeHoldConfirmed,true);
 assert.ok(o.actions.some(a=>a.type==='ALTITUDE'&&a.value===10000));
});
test('F/D-only command modes show bars but never command flight actuators',()=>{
 const m=mcp();m.modes.autopilot=null;
 const o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.fd.captain,true);assert.equal(o.fd.firstOfficer,true);
 assert.equal(o.actions.length,0);
});
test('CWS does not fabricate a new HDG SEL pitch/roll command and retracts FD bars',()=>{
 const m=mcp();m.modes.autopilot='CWS_A';m.axisControl={pitch:'CWS',roll:'CWS'};
 const o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.fd.captain,false);
 assert.equal(o.actions.find(a=>a.type==='HEADING').value,frame().trueHeadingDeg);
 assert.equal(o.actions.find(a=>a.type==='ALTITUDE').value,frame().altitudeFt);
});
test('LVL CHG schedules pitch against MCP IAS error in climb and descent',()=>{
 const m=mcp();m.modes.vertical='LVL_CHG';m.values.speed=160;m.values.altitude=12000;
 const f=frame();
 const slowClimb=evaluateMag(Guidance.createState(),m,{...f,iasKt:150});
 const fastClimb=evaluateMag(Guidance.createState(),m,{...f,iasKt:170});
 const slowClimbVs=slowClimb.actions.find(a=>a.type==='VS').value;
 const fastClimbVs=fastClimb.actions.find(a=>a.type==='VS').value;
 assert.ok(slowClimbVs<fastClimbVs,'slow IAS reduces climb pitch; high IAS increases it');
 assert.ok(slowClimb.actions.some(a=>a.type==='SPEED'&&a.value===160&&a.mode==='MCP_LVL_CHG'));
 m.values.altitude=5000;
 const slowDescent=evaluateMag(Guidance.createState(),m,{...f,iasKt:150,altitudeFt:8000});
 const fastDescent=evaluateMag(Guidance.createState(),m,{...f,iasKt:170,altitudeFt:8000});
 assert.ok(slowDescent.actions.find(a=>a.type==='VS').value<
  fastDescent.actions.find(a=>a.type==='VS').value,
  'slow IAS deepens descent; high IAS shallows it');
});
test('LVL CHG follows MCP IAS with observed engine N1 in climb and descent',()=>{
 const run=(initial)=>{
  const m=mcp();m.modes.vertical='LVL_CHG';m.values.speed=160;
  m.values.altitude=initial.altitudeFt+(initial.direction==='CLIMB'?3000:-3000);
  let f=Flight.newScenario({airport:'OIII',preset:'MANUAL',airborne:true,
   speedKt:initial.iasKt,altitudeFt:initial.altitudeFt,headingDeg:85,vsFpm:0});
  let fccState=Guidance.createState();
  const engines={valid:true,engines:[
   {running:true,n1Percent:initial.n1},{running:true,n1Percent:initial.n1}]};
  for(let i=0;i<300;i++){
   const result=Guidance.evaluate(fccState,m,f);
   fccState=result.state;
   for(const action of result.actions)f=Flight.command(f,action);
   f=Flight.step(f,.1,engines);
  }
  assert.equal(f.target.speedHoldMode,'MCP_LVL_CHG');
  assert.equal(f.propulsion.speedHoldMode,'MCP_LVL_CHG');
  assert.equal(f.propulsion.verticalEnergyCoefficient,16);
  assert.ok(Math.abs(f.iasKt-160)<=2.5,
   'MCP IAS should converge despite observed N1: '+f.iasKt.toFixed(1));
  return f;
 };
 const climb=run({direction:'CLIMB',iasKt:150,altitudeFt:9000,n1:90});
 assert.ok(climb.altitudeFt>9000&&climb.vsFpm>0);
 const descent=run({direction:'DESCENT',iasKt:170,altitudeFt:12000,n1:38});
 assert.ok(descent.altitudeFt<12000&&descent.vsFpm<0);
});
test('LVL CHG creates pitch/speed guidance; VNAV lacks invented profile',()=>{
 const m=mcp();m.modes.vertical='LVL_CHG';
 let o=evaluateMag(Guidance.createState(),m,frame());
 assert.ok(o.actions.some(a=>a.type==='SPEED'&&a.value===241));
 assert.ok(o.actions.some(a=>a.type==='VS'));
 m.modes.vertical='VNAV';
 o=evaluateMag(Guidance.createState(),m,frame());
 assert.equal(o.pitchValid,false);
 assert.ok(o.reasons.includes('VNAV_FMC_VERTICAL_PROFILE_UNVERIFIED'));
});

test('HDG SEL without a valid magnetic variation cannot quietly treat MAG as TRUE',()=>{
 const o=Guidance.evaluate(Guidance.createState(),mcp(),frame(),{magneticVariationDeg:null});
 assert.equal(o.rollValid,false);
 assert.equal(o.fd.captain,true);
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:false});
 assert.ok(o.reasons.includes('HDG_SEL_MAGNETIC_VARIATION_UNAVAILABLE'));
 assert.ok(!o.actions.some(a=>a.type==='HEADING'));
});
test('west/east variation changes true MCP target but displayed magnetic bug is unchanged',()=>{
 const west=evaluateMag(Guidance.createState(),mcp(),frame(),{magneticVariationDeg:-7});
 const east=evaluateMag(Guidance.createState(),mcp(),frame(),{magneticVariationDeg:5});
 assert.equal(west.actions.find(a=>a.type==='HEADING').value,127);
 assert.equal(east.actions.find(a=>a.type==='HEADING').value,139);
 assert.equal(mcp().values.heading,134);
});

test('CWS R keeps pitch bar only; CWS P keeps roll bar only; blank axes stay blank',()=>{
 const m=mcp(),f=frame();
 m.axisControl={pitch:'CMD',roll:'CWS'};
 let o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:false});
 m.axisControl={pitch:'CWS',roll:'CMD'};
 o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:false,roll:true});
 m.axisControl={pitch:'CMD',roll:'CMD'};
 m.modes.vertical=null;m.modes.lateral='HDG_SEL';
 o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:false,roll:true});
 m.modes.lateral=null;
 o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:false,roll:false});
 m.modes.vertical='VS';
 o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:false});
 m.controls.fd.left=false;
 o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:false});
 assert.deepEqual(o.fdAxes.firstOfficer,{pitch:true,roll:false});
 // Without an engaged CMD A/P, the individual physical switches own the bars.
 m.modes.autopilot=null;
 o=evaluateMag(Guidance.createState(),m,f);
 assert.deepEqual(o.fdAxes.captain,{pitch:false,roll:false});
 assert.deepEqual(o.fdAxes.firstOfficer,{pitch:true,roll:false});
});

test('screenshot case: V/S plus CWS R with CMD selected produces pitch bar only for both seats',()=>{
 const m=mcp();
 m.axisControl={pitch:'CMD',roll:'CWS'};
 m.modes.lateral=null;
 m.controls.fd.left=false;m.controls.fd.right=false;
 const s=evaluateMag(Guidance.createState(),m,frame());
 assert.deepEqual(s.fdAxes.captain,{pitch:true,roll:false});
 assert.deepEqual(s.fdAxes.firstOfficer,{pitch:true,roll:false});
 assert.equal(s.pitchValid,true);
 assert.equal(s.rollCommandDeg,0);
 assert.equal(s.rollValid,true);
 assert.equal(s.status,'COUPLED_CMD');
});


test('TOGA axis cues appear for both pilots with FD switches OFF only when pop-up qualified',()=>{
 const m=mcp(),f=frame();m.modes.autopilot=null;
 m.modes.vertical=null;m.modes.lateral=null;m.controls.fd.left=false;m.controls.fd.right=false;
 const nav={togaActive:true,togaFdAutoPopUp:true,togaPitchDeg:15,togaTrackDeg:270};
 let o=evaluateMag(Guidance.createState(),m,f,nav);
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:true});
 assert.deepEqual(o.fdAxes.firstOfficer,{pitch:true,roll:true});
 assert.equal(o.pitchCommandDeg,15);
 assert.equal(o.actions.length,0,'F/D-only TOGA must never drive AP servos');
 o=evaluateMag(Guidance.createState(),m,f,{...nav,togaFdAutoPopUp:false});
 assert.equal(o.fd.captain,false);assert.equal(o.fd.firstOfficer,false);
 m.flightDirectorBarsRetracted=true;
 o=evaluateMag(Guidance.createState(),m,f,nav);
 assert.equal(o.fd.captain,false);assert.equal(o.fd.firstOfficer,false);
});
test('CMD TOGA pitch uses same commanded position as FD, without inventing roll mode',()=>{
 const m=mcp(),f=frame();m.modes.lateral=null;
 const o=evaluateMag(Guidance.createState(),m,f,
  {togaActive:true,togaFdAutoPopUp:false,togaPitchDeg:9,togaTrackDeg:270});
 assert.equal(o.pitchCommandDeg,9);
 assert.ok(o.actions.some(a=>a.type==='PITCH'&&a.value===9));
 assert.deepEqual(o.fdAxes.captain,{pitch:true,roll:true});
});
