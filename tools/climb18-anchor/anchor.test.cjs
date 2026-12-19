'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib');
const path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),fixture=process.env.QRH_AEO_BASE||root;
const Core=require(path.join(root,'engine/flight/flight-scenario-core-v1.js'));
const {install,coreBundle,panelBundle}=require('./overlay.cjs');
const source=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const readData=()=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(fixture,'panel-mosaic-lab/calculator/performance.json.gz')))).tables;
const qrh=readData();
const precise=(ft,mach)=>{
 const dr=(1-6.87535e-6*ft)**5.2559;
 return 661.4788*Math.sqrt(5*((1+dr*((1+.2*mach**2)**3.5-1))**(2/7)-1));
};
function sample({ft=27000,kt=275,mass=54000,n1=90,isa=0,gear=0,flaps=0,model='737-500',rating=18500,eo=false,pressure=ft,anchor=true,mode='VS',vs=350}={}){
 let state=Core.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,lat:35,lon:50.18,headingDeg:90,altitudeFt:ft,speedKt:kt,vsFpm:vs,massKg:mass});
 if(flaps)state=Core.command(state,{type:'AERO_CONFIG',flapLever:flaps,flapActual:flaps,slatsFull:true,massKg:mass});
 if(mode==='LEVEL_OFF'){
  state=Core.command(state,{type:'ALTITUDE',value:ft});state.target.verticalMode='ALTITUDE'; state.target.altitudeFt=ft;
 }
 const observation={valid:true,engines:[{running:true,n1Percent:n1},{running:!eo,n1Percent:eo?0:n1}],ratedThrustLbf:rating,gearExtension:gear,
  ...(anchor?{aeoClimbContext:{pressureAltitudeFt:pressure,isaDeltaC:isa,variant:model+'@'+rating}}:{})};
 return {state,observation,next:Core.step(state,.1,observation)};
}
test('exact QRH values for both variants; no invented mass/altitude corners',()=>{
 const body=source('engine/flight/flight-scenario-core-v1.js');
 const data=JSON.parse(body.match(/const climb185QRH=(.*);/)[1]);
 for(const [variant,charts] of Object.entries(data))for(const [chart,columns] of Object.entries(charts))for(const [axis,rows] of Object.entries(columns)){
  const records=qrh[variant+'/'+chart].records;
  assert.deepEqual(rows,chart==='n1_CLB'?records.filter(r=>r[0]===+axis).map(r=>[r[1],r[2]]):records.filter(r=>r[1]===+axis).map(r=>[r[0],r[3]]));
 }
 const unused=sample({ft:35000,mass:64000}); assert.equal(unused.next.propulsion.aeoClimbCalibration,null);
 const nonstandard=sample({model:'737-400'});assert.equal(nonstandard.next.propulsion.aeoClimbCalibration,null);
});
test('same clean 54t FL270/275 IAS/90% case: physical capacity 354 → 1328 ft/min; low N1, warm, and high speeds reduce it',()=>{
 const before=sample({anchor:false}).next.propulsion,after=sample().next.propulsion;
 assert.equal(Math.round(before.signedExcessFpm),354);assert.equal(Math.round(after.signedExcessFpm),1328);
 assert.ok(sample({n1:65}).next.propulsion.signedExcessFpm<0);
 assert.ok(sample({kt:308}).next.propulsion.signedExcessFpm<after.signedExcessFpm);
 assert.ok(sample({isa:25}).next.propulsion.signedExcessFpm<after.signedExcessFpm);
 assert.ok(sample({mass:64000}).next.propulsion.signedExcessFpm<after.signedExcessFpm);
 assert.ok(sample({pressure:28000}).next.propulsion.aeoClimbCalibration.pressureAltitudeFt===28000);
});
test('matched chart speed and QRH climb N1 preserve p368 1500/1400/800 ft/min points',()=>{
 for(const [ft,kt,mach,roc] of [[25000,280,null,1500],[30000,precise(30000,.73),.73,1400],[35000,precise(35000,.73),.73,800]]){
  const tr=1-6.87535e-6*ft;
  const m=mach??Math.sqrt(5*((1+((1+.2*(kt/661.4788)**2)**3.5-1)/tr**5.2559)**(2/7)-1));
  const tat=288.15*tr*(1+.2*m*m)-273.15,rows=qrh['737-500@18500/n1_CLB'].records.filter(r=>r[0]===ft);
  const i=rows.findIndex(r=>r[1]>=tat),a=rows[i-1],b=rows[i],n1=a[2]+(b[2]-a[2])*((tat-a[1])/(b[1]-a[1]));
  const got=sample({ft,kt,n1}).next.propulsion;
  assert.ok(Math.abs(got.signedExcessFpm-roc)<1e-6,JSON.stringify({ft,n1,kt,got}));
 }
});
test('single engine remains unchanged, unclean aircraft not substituted, level-off not overridden',()=>{
 for(const cfg of [{eo:true},{gear:1},{flaps:15},{rating:20000}]){
  const old=sample({...cfg,anchor:false}).next.propulsion;
  const now=sample(cfg).next.propulsion;
  assert.equal(now.aeoClimbCalibration,null);
  assert.equal(old.signedExcessFpm,now.signedExcessFpm);
 }
 let {state,observation}=sample({mode:'LEVEL_OFF',vs:0});
 for(let i=0;i<60;i++)state=Core.step(state,.1,observation);
 assert.ok(Math.abs(state.vsFpm)<5);assert.ok(Math.abs(state.altitudeFt-27000)<1);
});
test('pinned real Pages flight and propulsion owners compile with identical added anchor',()=>{
 const pin='159b868108df49f598c8c1ab620c610ad0f845e2';
 const get=p=>execFileSync('git',['show',pin+':runtime/fast-unified/'+p],{cwd:fixture,maxBuffer:16e6});
 const bytes=new Map([[coreBundle,get(coreBundle)],[panelBundle,get(panelBundle)],[ 'panel-mosaic-lab/cockpit/index.html',get('panel-mosaic-lab/cockpit/index.html')]]);
 const fp=require(path.join(fixture,'tools/flight-performance/overlay.cjs'));
 // Legacy overlay export operates on extracted modules in deployed bundles.
 for(const [file,fn,name] of [[coreBundle,fp.patchCore,'flight-scenario-core-v1.js'],[panelBundle,fp.patchPanel,'flight-scenario-panel-v1.js']]){
  const body=String(bytes.get(file));
  const m=body.match(new RegExp('^/\\* [^\\n]*?/'+name.replaceAll('.','\\.')+'\\?[^\\n]* \\*/\\ntry\\{\\n','m'));
  const start=m.index+m[0].length,end=body.indexOf('\n\n}catch(error){queueMicrotask(()=>{throw error});}',start);
  assert.ok(m&&end>start);bytes.set(file,Buffer.from(body.slice(0,start)+fn(body.slice(start,end))+body.slice(end)));
 }
 install({bytes,root});
 assert.match(String(bytes.get(coreBundle)),/if\(climb185\)thrust\*=climb185.scale/);
 assert.match(String(bytes.get(panelBundle)),/aeoClimbContext=\{variant:model\+'@18500'/);
});
test('FMC VNAV SPD → FCC → scenario: same selected IAS, physically improved climb and normal level-off',()=>{
 const Fmc=require(path.join(fixture,'engine/afds/fmc-training-guidance-v1.js'));
 const Fcc=require(path.join(fixture,'engine/afds/fcc-flight-guidance-v1.js'));
 const perf={GW_CG:'54/20',FUEL:'5',CI:'50',RESERVES:'2',CRZ_ALT:'FL270',CLB_SPEED:'275'};
 const run=(anchor,seconds,ceiling)=>{
  let {state,observation}=sample({ft:26200,n1:90,anchor});
  let fccState=Fcc.createState();
  const mcp={power:true,values:{altitude:ceiling},modes:{vertical:'VNAV',autopilot:'CMD_A'},axisControl:{pitch:'CMD',roll:'CMD'}};
  const v=(f)=>Fmc.vertical({performance:perf},{},f,mcp,0,50,5000,{engines:2,n1Ready:true,forecast:{quality:'TRAINING_ESTIMATE',guidance:{
   phase:'CLIMB',targetKt:275,profileGradientFtNm:300,cruiseTargetFt:ceiling,nextMaximumFt:ceiling,source:'UNIFIED_TRAJECTORY_V2'}}});
  for(let i=0;i<seconds*10;i++){
   const h=v(state);
   if(h.valid!==true)throw Error('VNAV replay invalid '+JSON.stringify(h));
   const ctrl=Fcc.evaluate(fccState,mcp,state,{fmcVerticalValid:true,vnavMode:h.mode,vertical:h,vsFpm:h.vsFpm,targetKt:h.targetKt,targetAltitudeFt:h.targetAltitudeFt});
   fccState=ctrl.state;
   for(const a of ctrl.actions)state=Core.command(state,{...a,source:'FCC_CMD'});
   if(observation.aeoClimbContext) observation.aeoClimbContext.pressureAltitudeFt=state.altitudeFt;
   state=Core.step(state,.1,observation);
  }
  return state;
 };
 const before=run(false,30,33000),after=run(true,30,33000);
 console.log('ACTUAL FMC-FCC-CORE CLIMB REPLAY',{before:{alt:before.altitudeFt,vs:before.vsFpm,ias:before.iasKt},after:{alt:after.altitudeFt,vs:after.vsFpm,ias:after.iasKt}});
 assert.ok(before.vsFpm<500&&after.vsFpm>1000);
 assert.ok(Math.abs(after.iasKt-275)<3);
 const final=run(true,180,27000);
 assert.ok(Math.abs(final.altitudeFt-27000)<75,JSON.stringify({alt:final.altitudeFt,vs:final.vsFpm}));
 assert.ok(final.vsFpm<80);
});
test('simulated ADC SAT follows pressure-altitude lapse plus the entered ISA value without freezing ground OAT',()=>{
 const vm=require('node:vm');
 const f=source('panel-mosaic-lab/cockpit/flight-scenario-panel-v1.js').match(/ function climb185Sat\(frame\)\{[\s\S]*?\n \}/)?.[0];
 let model='737-500',rating=18500,isa=0;
 const calc=vm.runInNewContext('('+f+')',{win:{
  B737AircraftProfileStore:{get:()=>({aircraftModel:model})},
  B737PerformanceEngineV07:{selectedRating:()=>rating},
  B737UnifiedFmc:{snapshot:()=>({active:{ISA_DEV:String(isa)}})},
  B737FmcTrainingGuidanceV1:{perfInputs:a=>({isa:Number(a.ISA_DEV)})}
 }});
 assert.ok(Math.abs(calc({airborne:true,altitudeFt:27000})-(-38.4924))<1e-6);
 isa=12;
 assert.ok(Math.abs(calc({airborne:true,altitudeFt:27000})-(-26.4924))<1e-6);
 assert.equal(calc({airborne:true,altitudeFt:27000,oatC:-28}),-28);
 assert.equal(calc({airborne:false,altitudeFt:3200}),null);
 rating=20000;assert.equal(calc({airborne:true,altitudeFt:27000}),null);
 rating=18500;model='737-400';assert.equal(calc({airborne:true,altitudeFt:27000}),null);
});
