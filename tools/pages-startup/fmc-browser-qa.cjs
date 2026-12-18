'use strict';
// Browser module acceptance, independent of protected navdata and physical artwork.
// Runs against the actual loaded public build, using synthetic test-only inputs
// in local instances; never publishes those values to live cockpit owners.
async function verifyFmcBrowser(page){
 const assert=require('node:assert/strict');
 await page.waitForFunction(()=>window.B737UnifiedFmc?.snapshot&&window.B737UnifiedFmc?.subscribe&&
  window.B737FmcTrainingGuidanceV1?.compile&&window.B737TrajectoryPredictorV1?.solve&&
  window.B737TrajectoryPerformanceV2?.make&&window.B737AvionicsFmcComputerV1?.advancePhase&&
  window.B737UnifiedAvionicsNetworkV1?.getSignal('fmc.computed')?.quality==='VALID',
  null,{timeout:30000});
 const out=await page.evaluate(()=>{
  const computer=window.B737AvionicsFmcComputerV1,predictor=window.B737TrajectoryPredictorV1,perf=window.B737TrajectoryPerformanceV2;
  const session=window.B737UnifiedFmc.snapshot();
  const live=window.B737UnifiedAvionicsNetworkV1.getSignal('fmc.computed').value;
  const provider=perf.make({model:'737-300',rating:22000,weightKg:50000,isa:10});
  const route={startPoint:{lat:35,lon:50},legs:[
   {ident:'A',lat:35,lon:52,segmentNm:98,courseTrueDeg:90},
   {ident:'B',lat:35,lon:56,segmentNm:196,courseTrueDeg:90},
   {ident:'DEST',lat:35,lon:58,segmentNm:98,courseTrueDeg:90}],
   startFt:1000,endFt:1500,crz:33000,gw:52000,fuelKg:6000,ci:40,isa:5,windFromDeg:270,windKt:25,
   nowMs:1700000000000,origin:'AAAA',dest:'BBBB',reservesKg:2000,model:'737-300',rating:22000};
  const r=predictor.solve(route);
  const a={active:{ORIGIN:'AAAA',DEST:'BBBB',TO1:'TEST',VIA1:'DIRECT'},routeActivated:true,routeRevision:1,
   activeNavFixEvidence:{ORIGIN:{ident:'AAAA',lat:35,lon:50},TO1:{ident:'TEST',lat:35,lon:52},DEST:{ident:'BBBB',lat:35,lon:58}}};
  const source={connected:true,origin:'AAAA',destination:'BBBB',active:{geometries:{},selections:{}}};
  const plan=window.B737FmcTrainingGuidanceV1.compile(a,source);
  let p=computer.initialPhase(),phases=[];
  for(const e of [{onGround:true},{onGround:true,togaTakeoff:true},{onGround:false,climbThrustSelected:true},
   {onGround:false,topOfClimb:true},{onGround:false,descentStarted:true},{onGround:false,approachEntry:true},
   {onGround:true,landed:true}]){
    p=computer.advancePhase(p,{power:true,...e});phases.push(p.phase);
  }
  return {liveSchema:live.schema,livePhase:live.flightPhase,authority:live.guidance.canCommandAircraft,
   sessionAvailable:!!session,planLeg:plan?.legs?.[0]?.ident,
   performance:provider.lrc(31000,50000)?.fuelFlowPerEngineKgHr,
   quality:r.quality,destination:r.destination?.ident,toc:r.topOfClimb?.distanceNm,tod:r.topOfDescent?.distanceNm,
   fuel:r.destination?.fuelKg,phases};
 });
 assert.equal(out.liveSchema,'B737_FMC_COMPUTED_V1');assert.equal(out.authority,false);
 assert.ok(out.sessionAvailable);assert.ok(out.livePhase&&Object.hasOwn(out.livePhase,'phase'));
 assert.equal(out.planLeg,'TEST');assert.equal(out.performance,1150);
 assert.equal(out.quality,'TRAINING_ESTIMATE');assert.equal(out.destination,'BBBB');
 assert.ok(Number.isFinite(out.toc)&&Number.isFinite(out.tod)&&out.toc<out.tod);
 assert.ok(Number.isFinite(out.fuel));assert.deepEqual(out.phases,['PREFLIGHT','TAKEOFF','CLIMB','CRUISE','DESCENT','APPROACH','FLIGHT_COMPLETE']);
 // Verify QRH-generated calculator and both actual loaded CDU modules, not a local mock.
 await page.waitForFunction(()=>window.B737QrhOeiV1?.evaluate&&window.B737UnifiedFmc?.revision&&
  ['CAPT','FO'].every(seat=>document.getElementById('cduFrame'+seat)?.contentWindow?.CDU_CH11_PERFORMANCE_PAGES?.view),null,{timeout:30000});
 const oei=await page.evaluate(()=>{
  const api=window.B737QrhOeiV1,core=window.B737FlightScenarioCoreV1;
  const x={variant:'737-300@20000',massKg:55000,isa:10,altitudeFt:33000,engineAI:false,wingAI:false,packs:'AUTO',apuRunning:true,groundNm:400,headwindKt:0};
  const results=['LT','RT'].map(side=>api.evaluate({...x,side})),refs=['LT','RT'].map(side=>api.calibration({...x,side}));
  const physical=refs.map(ref=>{
   if(!ref)return null;
   const state=core.newScenario({preset:'MANUAL',airport:'OIII',airborne:true,altitudeFt:ref.altitudeFt,speedKt:ref.kias,massKg:ref.massKg,vsFpm:0});
   const engines=[{running:ref.failedSide!=='LT',n1Percent:ref.failedSide!=='LT'?ref.n1Pct:0},{running:ref.failedSide!=='RT',n1Percent:ref.failedSide!=='RT'?ref.n1Pct:0}];
   const p=core.step(state,.1,{valid:true,engines,gearExtension:0,ratedThrustLbf:20000,oeiCalibration:ref}).propulsion;
   return {side:ref.failedSide,calibrated:p.calibrated,availableClimbFpm:p.availableClimbFpm};
  });
  const displays=['CAPT','FO'].map(seat=>{
   const page=document.getElementById('cduFrame'+seat).contentWindow.CDU_CH11_PERFORMANCE_PAGES;
   const state={page:'ENG_OUT',active:{CRZ_ALT:'FL330'},pending:{},scratch:'',fmcPageInputs:{engineOut:{options:{LT:results[0],RT:results[1]}}}};
   const ctx={addMessage(s,m){s.message=m},choose(s,p,v){s.page=v}};
   page.invoke(state,{},'LSK_L4',ctx);const left=page.view(state);
   page.invoke(state,{},'LSK_R4',ctx);const right=page.view(state);
   return {seat,left:left.rows[1].valueL,right:right.rows[1].valueL,leftSelected:left.rows[3].reverseL,rightSelected:right.rows[3].reverseR,pending:Object.keys(state.pending).length};
  });
  return {sides:results.map(r=>({side:r.failedSide,quality:r.quality,speed:r.drift?.speedKt,levelOff:r.drift?.levelOffAltitudeFt,fuel:r.trip?.fuelKg,minutes:r.trip?.timeMin,pages:r.pages})),physical,displays,revision:window.B737UnifiedFmc.revision()};
 });
 assert.ok(oei.sides.every(s=>s.quality==='QRH_SOURCE_ADVISORY'&&s.fuel>0&&s.minutes>0&&s.pages.length));
 assert.equal(oei.sides[0].speed,oei.sides[1].speed);assert.equal(oei.sides[0].levelOff,oei.sides[1].levelOff);
 assert.ok(oei.physical.every(p=>p?.calibrated===true&&Math.abs(p.availableClimbFpm-100)<1));
 assert.ok(oei.displays.every(d=>d.left===d.right&&d.leftSelected===true&&d.rightSelected===true&&d.pending===0));
 const extra=await page.evaluate(()=>{
  const api=window.B737QrhOeiV1;
  return api.supplementalVariants.map(variant=>{
   const x={variant,massKg:56000,isa:10,altitudeFt:33000,mach:.74,tatC:-20,packs:'AUTO',engineAI:false,wingAI:false,apuRunning:true,groundNm:400,headwindKt:0};
   const results=['LT','RT'].map(side=>api.evaluate({...x,side}));
   const seats=['CAPT','FO'].map(seat=>{
    const p=document.getElementById('cduFrame'+seat).contentWindow.CDU_CH11_PERFORMANCE_PAGES;
    const s={page:'ENG_OUT',active:{CRZ_ALT:'FL330'},pending:{},scratch:'',fmcPageInputs:{engineOut:{options:{LT:results[0],RT:results[1]}}}};
    const c={addMessage(s,m){s.message=m},choose(s,p,v){s.page=v}};
    p.invoke(s,{},'LSK_L4',c);const l=p.view(s).rows[1].valueL;p.invoke(s,{},'LSK_R4',c);return {seat,l,r:p.view(s).rows[1].valueL,pending:Object.keys(s.pending).length};
   });
   return {variant,results:results.map(r=>({quality:r.quality,fuel:r.trip?.fuelKg,side:r.failedSide})),seats};
  });
 });
 assert.equal(extra.length,2);
 assert.ok(extra.every(v=>v.results.every(r=>r.quality==='FCOM_SOURCE_ADVISORY'&&r.fuel>0)&&v.seats.every(s=>s.l==='220KT'&&s.r===s.l&&s.pending===0)));
 console.log('LIVE_400_OEI_BROWSER_EVIDENCE '+JSON.stringify(extra));
 const normal=await page.evaluate(()=>{
  const q=window.B737QrhNormalV1;
  const variants=window.B737QrhOeiV1.variants;
  const ref=q.vref('737-300@20000',35000,40);
  const n1=q.n1('737-300@20000','GA',{alt_ft:0,tat_c:20,engines:2,packs:'AUTO',engine_ai:false,wing_ai:false});
  const screens=['CAPT','FO'].map(seat=>{
   const m=document.getElementById('cduFrame'+seat).contentWindow.CDU_CH11_PERFORMANCE_PAGES;
   const s={page:'APP_REF',active:{},pending:{},scratch:'',fmcPageInputs:{approachReference:{massKg:35000,gaN1:n1,speeds:{40:ref}}}};
   const before=m.view(s).rows[2].valueR;const ctx={addMessage(s,m){s.message=m},choose(s,p,v){s.page=v}};m.invoke(s,{},'LSK_R3',ctx);m.invoke(s,{},'LSK_R3',ctx);return {vref:before,ga:m.view(s).rows[1].valueL,selected:s.active.VREF_SELECTED_KT,pending:Object.keys(s.pending).length};
  });
  return {ref,n1,screens,coverage:variants.map(v=>({v,hasVref:[15,30,40].every(f=>q.vref(v,45000,f)!==null),hasGA:!!q.n1(v,'GA',{alt_ft:0,tat_c:20,engines:2,packs:'AUTO',engine_ai:false,wing_ai:false}),hasCLB:!!q.n1(v,'CLB',{alt_ft:10000,tat_c:0,engines:2,packs:'AUTO',engine_ai:false,wing_ai:false})})),afm:q.takeoff('737-300@20000',{massKg:50000,flaps:5,altFt:0,oatC:20}),unsupported:q.takeoff('737-500@20000',{massKg:50000,flaps:5,altFt:0,oatC:20})};
 });
 assert.equal(normal.ref.speedKt,107);assert.ok(normal.n1?.n1Pct>0);assert.ok(normal.coverage.every(x=>x.hasVref&&x.hasGA&&x.hasCLB));assert.equal(normal.unsupported,null);assert.equal(normal.afm?.quality,'TRAINING_ESTIMATE');assert.equal(normal.afm?.V1,null);assert.ok(normal.afm.V2>=normal.afm.VR);
 assert.ok(normal.screens.every(s=>s.vref==='107'&&s.ga===normal.n1.n1Pct.toFixed(1)+'/'+normal.n1.n1Pct.toFixed(1)+'%'&&s.selected==='107'&&s.pending===0));
 const fieldSmoke=await page.evaluate(()=>{
  return ['CAPT','FO'].map(seat=>{
   const w=document.getElementById('cduFrame'+seat).contentWindow,c=w.CDU_ENGINE,p=w.CDU_PAGES,r=w.CDU_CH11_ROUTE_PAGES;
   const errors=[];let count=0;
   for(const name of Object.keys(p))for(let i=1;i<=6;i++)for(const side of ['L','R']){
    const s=c.makeState(name);s.chapter11RoutePages=true;
    try{c.press(s,p,'LSK_'+side+i);r.view(s);count++;}catch(e){errors.push({page:name,key:side+i,error:String(e)});}
   }
   const s=c.makeState('APP_REF');s.chapter11RoutePages=true;s.fmcPageInputs={approachReference:{variant:'737-300@20000',massKg:45000,speeds:{30:{speedKt:127}}}};
   s.scratch='50.0';c.press(s,p,'LSK_L1');const trial=r.view(s).rows[0].valueL;c.press(s,p,'LSK_L5');c.choose(s,p,'APP_REF');const returned=r.view(s).rows[0].valueL;
   const rt=c.makeState('PERF_LIMITS');rt.chapter11RoutePages=true;c.press(rt,p,'LSK_R6');
   return {seat,pages:Object.keys(p).length,count,errors,trial,returned,rtaPage:rt.subpage,rtaTitle:r.view(rt)?.title};
  });
 });
 assert.ok(fieldSmoke.every(x=>x.pages>=38&&x.count===x.pages*12&&x.errors.length===0&&x.trial==='50.0'&&x.returned==='45.0'&&x.rtaPage===3&&x.rtaTitle==='RTA PROGRESS'),JSON.stringify(fieldSmoke));
 console.log('LIVE_CDU_FIELD_SMOKE '+JSON.stringify(fieldSmoke));
 console.log('LIVE_NORMAL_QRH_BROWSER_EVIDENCE '+JSON.stringify(normal));
 console.log('LIVE_OEI_QRH_BROWSER_EVIDENCE '+JSON.stringify(oei));
 console.log('LIVE_FMC_BROWSER_MODULE_EVIDENCE '+JSON.stringify(out));
 return out;
}
module.exports={verifyFmcBrowser};
