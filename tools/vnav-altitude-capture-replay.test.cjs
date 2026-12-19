'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const Core=require('../engine/flight/flight-scenario-core-v1.js');
const FCC=require('../engine/afds/fcc-flight-guidance-v1.js');
const Capture=require('../engine/flight/altitude-capture-training-v1.js');
require('../engine/fmc/trajectory-performance-v2.js');
require('../engine/fmc/trajectory-predictor-v1.js');
const FMC=require('../engine/afds/fmc-training-guidance-v1.js');
const {patchCore}=require('./flight-performance/overlay.cjs');
const target=30000,mcp={power:true,modes:{autopilot:'CMD_A',vertical:'VNAV'},axisControl:{pitch:'CMD'},values:{altitude:target}};
const state=(altitudeFt,vsFpm)=>({...Core.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,altitudeFt,vsFpm,speedKt:291}),
 lat:36.23,lon:59.66,radioAltitudeFt:22000});
const qualified=vsFpm=>({fmcVerticalValid:true,vnavEngage:true,vsFpm,targetKt:291,targetAltitudeFt:target,vnavMode:'VNAV SPD',
 vertical:{phase:vsFpm>0?'CLIMB':'DESCENT',captureAltitudeFt:target}});
function simulate({f,dt,source,simSeconds=180,samples,propulsion,m=mcp}){
 let fcc=FCC.createState(),entry=null,settled=null;const initial=f;
 const direction=Math.sign(initial.vsFpm);
 for(let i=0;i<simSeconds/dt;i++){
  const nav=source(f,i*dt);
  const c=FCC.evaluate(fcc,m,f,nav);fcc=c.state;
  const before=f;
  for(const a of c.actions){
   if(a.type==='ALT_ACQ'&&entry===null)entry={elapsed:i*dt,vsFpm:f.vsFpm,gap:target-f.altitudeFt};
   f=Core.command(f,{...a,source:'FCC_CMD'});
  }
  f=Core.step(f,dt,propulsion);
  samples?.({f,before,c,nav,entry,direction,i});
  if(settled===null&&Math.abs(f.altitudeFt-target)<.01&&Math.abs(f.vsFpm)<1)settled=i*dt;
 }
 return {f,entry,settled};
}
test('VNAV 250–3000 fpm captures both sides of FL300 without a snap or overshoot at 1×/2×/4× steps',()=>{
 for(const dt of [.1,.2,.4])for(const rate of [250,800,1800,3000,-250,-800,-1800,-3000]){
  const r=simulate({f:state(target-Math.sign(rate)*700,rate),dt,source:()=>qualified(rate),
   samples({f,before,c,entry,direction}){
    assert.ok((f.altitudeFt-target)*direction<.00001);
    assert.ok(Math.abs(f.vsFpm-before.vsFpm)<=230*dt+.0001,'bounded V/S step');
    assert.equal(c.altAcquireConfirmed,false);assert.equal(c.altitudeHoldConfirmed,false);
    if(!entry)assert.ok(c.actions.some(a=>a.type==='VS'&&a.value===rate),'no close-in proportional taper before capture');
   }});
  const lead=Capture.opportunity({altitudeFt:target-r.entry.gap,targetAltitudeFt:target,vsFpm:r.entry.vsFpm,predictive:true});
  assert.ok(lead.acquire);assert.ok(Math.abs(r.entry.gap)<=lead.distanceNeededFt+1e-6);
  assert.notEqual(r.settled,null);assert.equal(r.f.altitudeFt,target);assert.equal(r.f.vsFpm,0);
 }
});
function actualFmcRate(direction){
 const fmc=FMC.create(),e={ident:'OIII',lat:35.69,lon:51.31,elevationFt:3962};
 const active={ORIGIN:'OIMM',DEST:'OIII',TO1:'TEST1',TO2:'TEST2',TO3:'OIII',
  CRZ_ALT:direction>0?'FL300':'FL310',CI:'40',ZFW:'45',RESERVES:'2',CLB_SPEED:'291',CRZ_SPEED:'291',
  ...(direction<0?{DES_NOW:'OIMM/OIII/0',DES_MODE:'SPEED',DES_SPEED:'291'}:{})};
 const session={routeActivated:true,routeRevision:3,active,activeNavFixEvidence:{
  ORIGIN:{ident:'OIMM',lat:36.23,lon:59.66,elevationFt:3260},TO1:{ident:'TEST1',lat:36.25,lon:55},
  TO2:{ident:'TEST2',lat:36.1,lon:53},TO3:e,DEST:e}};
 const source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{},selections:{}}};
 return (f,t)=>fmc.evaluate(session,source,f,mcp,{power:true,positionValid:true,adcValid:true,engines:2,
  fuelKg:5900,forecastPhase:direction>0?'CLIMB':'DESCENT',variation:5,utcMs:Date.UTC(2026,11,18,20,45)+1000*t});
}
test('executed route actual FMC→FCC→plant captures MCP/CRZ exactly from climb and DES NOW',()=>{
 for(const direction of [1,-1]){
  const run=simulate({f:state(target-direction*700,direction*1800),dt:.2,source:actualFmcRate(direction),simSeconds:70,
   samples({f,nav,c}){
    assert.equal(nav.vnavEngage,true);assert.equal(nav.vertical.captureAltitudeFt,target);
    assert.equal(c.altAcquireConfirmed,false);
    assert.ok((f.altitudeFt-target)*direction<.00001);
   }});
  assert.ok(run.entry&&Math.abs(run.entry.gap)>55,'captures before old 50–80 ft hold shortcut');
  assert.ok(run.settled!==null&&run.settled<45);
  assert.equal(run.f.altitudeFt,target);assert.equal(run.f.vsFpm,0);
 }
});
test('idle engines cannot simulate climbing to selected altitude; manual ALT HOLD still holds actual altitude',()=>{
 const idle={valid:true,engines:[{running:true,n1Percent:22},{running:true,n1Percent:22}],gearExtension:0};
 const low=simulate({f:state(target-90,0),dt:.2,source:()=>qualified(1800),simSeconds:12,propulsion:idle});
 assert.equal(low.entry,null);assert.ok(low.f.altitudeFt<target-70);
 const hold={...mcp,modes:{...mcp.modes,vertical:'ALT_HLD'}},flight=state(target-80,0);
 const command=FCC.evaluate(FCC.createState(),hold,flight);
 assert.deepEqual(command.actions.find(a=>a.type==='ALTITUDE'),{type:'ALTITUDE',value:target-80});
});
test('published altitude capture module marker and scoped plant bridge preserve predictive handoff',()=>{
 const archive=process.env.ALT_CAPTURE_PINNED;
 const p='panel-mosaic-lab/cockpit/desktop-bundle-e4da0a11b25f3c4b.js';
 const script=archive?fs.readFileSync(archive,'utf8'):execFileSync('git',['show',
  '159b868108df49f598c8c1ab620c610ad0f845e2:runtime/fast-unified/'+p],{encoding:'utf8',maxBuffer:10e6});
 assert.match(script,/altitude-capture-training-v1\.js[^\n]*\ntry\{\n\/\* Instructor-only altitude acquisition/);
 const i=script.indexOf('/* Unified Flight Scenario Core'),end=script.indexOf('\n}catch(error)',i);
 const patched=patchCore(script.slice(i,end));new Function(patched);
 assert.match(patched,/predictive:action\.predictive===true/);
 assert.match(patched,/captureStep\?\.predictive===true&&captureStep\.phase==='HELD'/);
});
