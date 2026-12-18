'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Fmc=require('../engine/afds/fmc-training-guidance-v1.js');
const Fcc=require('../engine/afds/fcc-flight-guidance-v1.js');
const Flight=require('../engine/flight/flight-scenario-core-v1.js');
const perf={GW_CG:'54/20',FUEL:'5',CI:'50',RESERVES:'2',CRZ_ALT:'FL240',CLB_SPEED:'291',CRZ_SPEED:'310'};
const mcp={power:true,values:{altitude:24000},modes:{vertical:'VNAV',autopilot:'CMD_A'},axisControl:{pitch:'CMD',roll:'CMD'}};
const seed=(ft,ias)=>Flight.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,altitudeFt:ft,speedKt:ias,headingDeg:310,vsFpm:2200});
function vn(f,leg={},a=perf,phase='CLIMB',target=phase==='CLIMB'?291:310){
 const g={phase,targetKt:target,profileGradientFtNm:300,cruiseTargetFt:24000,nextMaximumFt:24000,source:'UNIFIED_TRAJECTORY_V2'};
 return Fmc.vertical({performance:a},leg,f,mcp,0,50,5000,{engines:2,n1Ready:true,forecast:{quality:'TRAINING_ESTIMATE',guidance:g}});
}
test('250 below 10000, tighter limits preserved, climb schedule above, not CRZ',()=>{
 assert.equal(vn(seed(9999,245)).targetKt,250);
 assert.equal(vn(seed(10000,245)).targetKt,291);
 assert.equal(vn(seed(10900,270),{speed:225}).targetKt,225);
 assert.equal(vn(seed(5000,245),{},{...perf,CLB_REST:'270/8000'}).targetKt,250);
 assert.equal(vn(seed(11000,245),{},{...perf,CLB_REST:'230/12000'}).targetKt,230);
 assert.equal(vn(seed(12000,270),{},{...perf,CLB_SPEED:'280'},'CLIMB',291).targetKt,280);
 const econ={...perf,CLB_SPEED:''}, f=seed(12000,270);
 assert.equal(vn(f,{},econ,'CLIMB',340).targetKt,Fmc.phaseSpeed(econ,Fmc.perfInputs(econ,5000),'CLIMB',f.altitudeFt,f.trueHeadingDeg).targetKt);
 assert.equal(vn(seed(24000,306),{},perf,'CRUISE').targetKt,310);
});
function replay(ft,ias,seconds){
 let f=seed(ft,ias), state=Fcc.createState(),underCap=[],aboveCap=[];
 const thrust={valid:true,engines:[{running:true,n1Percent:90},{running:true,n1Percent:90}],gearExtension:0};
 for(let i=0;i<seconds*10;i++){
  const v=vn(f),nav={fmcVerticalValid:true,vnavMode:v.mode,vertical:v,vsFpm:v.vsFpm,targetKt:v.targetKt,targetAltitudeFt:v.targetAltitudeFt};
  const r=Fcc.evaluate(state,mcp,f,nav);state=r.state;
  assert.equal(r.actions.find(a=>a.type==='SPEED').value,f.altitudeFt<10000?250:291);
  assert.equal(r.actions.find(a=>a.type==='VS').verticalAuthority,'FMC_VNAV_CLIMB_SPEED');
  for(const a of r.actions)f=Flight.command(f,{...a,source:'FCC_CMD'});
  f=Flight.step(f,.1,thrust);
  if(f.altitudeFt<10000)underCap.push(f.iasKt);else aboveCap.push(f.iasKt);
 }
 return {f,underCap,aboveCap};
}
test('CMD VNAV SPD sheds observed-engine overspeed, then accelerates only after crossing 10000',()=>{
 const slow=replay(4300,275,78);
 assert.ok(slow.f.altitudeFt<10000);
 assert.ok(Math.abs(slow.f.iasKt-250)<2, JSON.stringify({ias:slow.f.iasKt,alt:slow.f.altitudeFt}));
 assert.ok(slow.underCap.slice(-40).every(x=>x<=252));
 const crossing=replay(8600,245,145);
 assert.ok(crossing.underCap.length>30&&crossing.aboveCap.length>50);
 assert.ok(Math.max(...crossing.underCap)<=250.5);
 assert.ok(Math.abs(crossing.f.iasKt-291)<2, JSON.stringify({ias:crossing.f.iasKt,alt:crossing.f.altitudeFt}));
});
test('VNAV PTH and untrusted commands cannot get VNAV speed-on-pitch authority',()=>{
 const f=seed(13000,275),descentMcp={...mcp,values:{...mcp.values,altitude:9000}},o=Fcc.evaluate(Fcc.createState(),descentMcp,f,{fmcVerticalValid:true,vnavMode:'VNAV PTH',
  vertical:{phase:'DESCENT'},vsFpm:-1500,targetKt:270,targetAltitudeFt:9000});
 assert.equal(o.actions.find(a=>a.type==='VS').verticalAuthority,undefined);
 assert.equal(Flight.command(f,{type:'VS',value:4000,verticalAuthority:'FMC_VNAV_CLIMB_SPEED'}).target.verticalAuthority,undefined);
});
test('forecast cache revises commanded speed exactly at 10000',()=>{
 require('../engine/fmc/trajectory-predictor-v1.js');
 const f=seed(9999,245), make=(ident,lat,lon)=>({type:'FIX',kind:'RTE',ident,lat,lon});
 const p={origin:'OIMM',dest:'OIII',revision:1,performance:perf,legs:[make('SIM1',36,56)],destinationPoint:make('OIII',35.7,51.3)};
 const c={fuelKg:5000,variation:0,engines:2,utcMs:1000};
 const below=Fmc.routeForecast(p,0,f,c),above=Fmc.routeForecast(p,0,{...f,altitudeFt:10000},c);
 assert.equal(below.guidance?.phase,'CLIMB');assert.equal(above.guidance?.phase,'CLIMB');
 assert.equal(below.guidance?.targetKt,250);assert.equal(above.guidance?.targetKt,291);
});
