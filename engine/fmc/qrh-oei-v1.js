/* QRH Rev.06 / FCOM Ch11.31.47–49, 11.42.38–39.
 * Simulator-only advisory arrangement. No throttle, MCP or flight actuator commands.
 * One lookup owner: the Calculator's existing source tables and interpolation code. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737QrhOeiV1=api;})(typeof globalThis==='object'?globalThis:null,function(root){
 'use strict';
 const finite=Number.isFinite, sides=['LT','RT'];
 const variants=new Set(['737-300@20000','737-300@22000','737-300W@20000','737-300W@22000','737-500@18500','737-500@20000','737-500W@18500']);
 const ratings={'CFM56-3B1':18500,'CFM56-3B3':20000,'CFM56-3B2':22000,'CFM56-3C1':23500};
 const source='QRH_REV06_CALCULATOR';
 const safe=fn=>{try{return fn()}catch(e){if(e instanceof RangeError)return {error:e.message};throw e;}};
 const value=r=>r&&!r.error?r:null;
 function variant(profile){const model=profile?.aircraftModel??profile?.model,rating=profile?.ratingLbf??profile?.rating??ratings[profile?.engineVariant];const id=model+'@'+rating;return variants.has(id)||root?.B737Oei400FcomV1?.has(id)?id:null;}
 function failedSide(snapshot,airborne){
  const e=snapshot?.engines;if(airborne!==true||typeof e?.engine1?.running!=='boolean'||typeof e?.engine2?.running!=='boolean'||e.engine1.running===e.engine2.running)return null;
  return e.engine1.running?'RT':'LT';
 }
 let installed=null,bleed=null;
 // Event fallback is only for startup before the central avionics network exists.
 if(typeof root?.addEventListener==='function')root.addEventListener('b737:duct-pressure-live-inputs',e=>{
  const d=e.detail;if(d?.pack&&d?.antiIce?.schema==='B737_PNEUMATIC_TAI_TRAINING_V1'){
   bleed={at:Date.now(),pack:d.pack,antiIce:d.antiIce,apuRunning:d.apuRunning};
  }
 });
 function config(side,network=root?.B737UnifiedAvionicsNetworkV1){
  if(!sides.includes(side))return {};
  const b=v=>typeof v==='boolean'?v:null,read=k=>{const r=network?.read?.(k)??network?.getSignal?.(k);return r?.quality==='VALID'?r.value:null;};
  let pack=null,engineAI=null,wingAI=null,apuRunning=null;
  const engine=side==='LT'?'engine2':'engine1';
  if(network){
   const pneumatic=read('pneumatics.state'),ice=read('antiice.state'),apu=read('apu.state');
   pack=pneumatic?.pack??null;engineAI=b(ice?.engineAntiIce?.[engine]);wingAI=b(ice?.wingAntiIce);apuRunning=b(apu?.running);
  }else if(bleed&&Date.now()-bleed.at<=2500){
   pack=bleed.pack;engineAI=b(bleed.antiIce[engine]?.active);wingAI=b(bleed.antiIce.wing?.active);apuRunning=b(bleed.apuRunning);
  }
  const channels=pack?['L','R'].map(k=>pack[k]):null;
  const known=channels?.every(p=>typeof p?.operational==='boolean');
  const flows=known?channels.map(p=>p.operational===false?'OFF':p.flow==='NORMAL'?'AUTO':['HIGH','APU_HIGH'].includes(p.flow)?'HIGH':null):null;
  // Chart detents must not be inferred from controls, nor mixed actual
  // flows silently represented by one QRH configuration.
  const packs=flows&&flows[0]!==null&&flows[0]===flows[1]?flows[0]:null;
  return {packs,packCount:known?channels.filter(p=>p.operational).length:null,
   highPack:flows&&flows.every(v=>v!==null)?flows.includes('HIGH'):null,
   engineAI,wingAI,apuRunning,packFlows:flows,configurationSource:'ACTUAL_MODELED_SYSTEM_OUTPUTS'};
 }
 function create({core,reviewed,driftRange,routeFuel,oeiLrcCapability,oeiLrcControl,tables}){
  if(typeof core?.lookup!=='function'||typeof reviewed?.n1!=='function')throw Error('QRH_OWNER_REQUIRED');
  const extra=root.B737Oei400FcomV1,modelCore={lookup:(v,n,x)=>extra?.has(v)?extra.lookup(v,n,x):core.lookup(v,n,x)},modelReviewed={n1:(v,n,x)=>extra?.has(v)?extra.n1(v,n,x):reviewed.n1(v,n,x)};
  const surface=root.B737OeiPerformanceModelV2?.create({tables:{...tables,...extra?.tables},core:modelCore,reviewed:modelReviewed,oeiLrcCapability})??null;
  function evaluate(x){
   const v=x.variant,side=x.side;
   if(extra?.has(v))return extra.evaluate(x);
   const result={schema:'B737_QRH_OEI_V1',source,simulationOnly:true,variant:v,failedSide:side,operatingSide:side==='LT'?'RT':side==='RT'?'LT':null,quality:'UNAVAILABLE',issues:[],pages:[],drift:null,capability:null,lrc:null,mct:null,trip:null};
   if(!variants.has(v)||!sides.includes(side)||!finite(x.massKg)||!finite(x.isa)){result.issues.push('EXACT_VARIANT_WEIGHT_ISA_REQUIRED');return result;}
   function add(key,fn){const r=safe(fn);if(r?.error){result.issues.push(key+':'+r.error);return null;}result.pages.push(...(r?.pages||[]));return r;}
   const d=add('DRIFT',()=>core.lookup(v,'oei_driftdown',{start_kg:x.massKg,isa_delta_c:x.isa}));
   if(d&&[d.values.level_kg,d.values.kias,d.values.level_ft].every(finite))result.drift={speedKt:d.values.kias,levelOffAltitudeFt:d.values.level_ft,levelOffMassKg:d.values.level_kg,criterionFpm:100,pages:d.pages};
   const ai=typeof x.engineAI==='boolean'&&typeof x.wingAI==='boolean'&&(!x.wingAI||x.engineAI)?x.wingAI?'engine_wing':x.engineAI?'engine':'off':null;
   if(ai){const c=add('CAPABILITY',()=>oeiLrcCapability(core,v,{mass_kg:x.massKg,isa_delta_c:x.isa,anti_ice:ai}));if(c)result.capability={maxAltitudeFt:c.values.capability_ft,baseAltitudeFt:c.values.base_capability_ft,penaltyFt:c.values.anti_ice_penalty_ft,pages:c.pages};}
   else result.issues.push('ANTI_ICE_CONFIGURATION_UNAVAILABLE');
   const h=x.altitudeFt,drift=result.drift,above=finite(h)&&finite(drift?.levelOffAltitudeFt)&&h>drift.levelOffAltitudeFt+100;
   result.phase=finite(h)&&drift?(above?(finite(x.verticalSpeedFpm)&&x.verticalSpeedFpm< -100?'DRIFT_DOWN':'DRIFT_DOWN_REQUIRED'):'ENGINE_OUT_CRUISE'):null;
   // Cruise control at the actual level, not the hypothetical level-off altitude.
   if(finite(h)&&typeof x.apuRunning==='boolean'){const l=add('LRC',()=>oeiLrcControl(core,v,{mass_kg:x.massKg,alt_ft:h,apu_allowance:x.apuRunning}));if(l)result.lrc={speedKt:l.values.kias,mach:l.values.mach,n1Pct:l.values.n1_pct,fuelKgHr:l.values.cruise_fuel_flow_kg_h,pages:l.pages};}
   else result.issues.push('LRC_ALTITUDE_OR_APU_UNKNOWN');
   // MCT at current pressure altitude and actual temperature, using the QRH speed schedule.
   if(ai&&x.packs==='AUTO'&&finite(h)&&finite(x.tatC)){
    const initial=finite(x.mach)&&Math.abs(x.mach-.74)<=.005&&h>=27000;
    const kias=above?drift?.speedKt:finite(x.iasKt)?x.iasKt:result.lrc?.speedKt;
    const m=initial?add('MCT',()=>reviewed.n1(v,'MCT_INITIAL',{alt_ft:h,tat_c:x.tatC,engines:1,packs:'AUTO',engine_ai:x.engineAI,wing_ai:x.wingAI,mach:.74})):finite(kias)?add('MCT',()=>reviewed.n1(v,'MCT_OEI',{alt_ft:h,tat_c:x.tatC,kias,engines:1,packs:'AUTO',engine_ai:x.engineAI,wing_ai:x.wingAI})):null;
    if(m&&finite(m.n1_pct))result.mct={n1Pct:m.n1_pct,pages:m.pages,schedule:m.schedule,temperatureSource:x.tatSource??'OBSERVED_TAT'};
   }else result.issues.push('MCT_TAT_OR_BLEED_CONFIGURATION_UNAVAILABLE');
   // These printed chart components are combined range estimates, not a drift-down-only time/distance.
   if(finite(x.groundNm)&&x.groundNm>0&&finite(x.headwindKt)&&finite(h)&&drift){
    // Published drift range includes APU; do not subtract a guessed allowance.
    const r=above?(ai==='off'&&x.packs==='AUTO'?add('DRIFT_RANGE',()=>driftRange(core,v,{distance_source:'ground',start_kg:x.massKg,ground_nm:x.groundNm,headwind_kt:x.headwindKt})):null)
      :add('DIVERSION',()=>routeFuel(core,v,'diversion',{ground_nm:x.groundNm,headwind_kt:x.headwindKt,alt_ft:h,mass_kg:x.massKg}));
    if(r)result.trip={kind:above?'DRIFT_DOWN_PLUS_LRC':'OEI_DIVERSION',airNm:r.air_nm,timeMin:r.time_min,fuelKg:finite(r.fuel_kg)?r.fuel_kg:null,includesApu:above?true:null,pages:r.pages,weightAdjusted:above||r.status==='WEIGHT_ADJUSTED'};
   }
   result.pages=[...new Set(result.pages)].sort((a,b)=>a-b);
   result.quality=result.drift?'QRH_SOURCE_ADVISORY':'UNAVAILABLE';return result;
  }
  function calibration(x,air){
   // The QRH drift-down chart is clean-aircraft, packs AUTO, anti-ice off.
   // Its 100 fpm level-off point anchors the existing energy model only;
   // a full manufacturer thrust/drag or drift-down gradient curve is not supplied.
   if(x.engineAI!==false||x.wingAI!==false||x.packs!=='AUTO'||typeof air!=='function')return null;
   const d=evaluate({...x,altitudeFt:null,groundNm:null}).drift;
   if(!d)return null;
   const h=d.levelOffAltitudeFt,kias=d.speedKt,flight=air(kias,h,x.isa);
   const sat=15-1.9812*Math.min(h,36089)/1000+x.isa;
   if(!finite(flight?.mach))return null;
   const tat=(sat+273.15)*(1+.2*flight.mach*flight.mach)-273.15;
   const m=value(safe(()=>modelReviewed.n1(x.variant,'MCT_OEI',{alt_ft:h,tat_c:tat,kias,engines:1,packs:'AUTO',engine_ai:false,wing_ai:false})));
   if(!finite(m?.n1_pct))return null;
   return {quality:'QRH_ANCHORED_TRAINING',variant:x.variant,failedSide:x.side,altitudeFt:h,massKg:d.levelOffMassKg,kias,n1Pct:m.n1_pct,criterionFpm:100,pages:[...new Set([...d.pages,...m.pages])],temperatureSource:'TRAINING_IDEAL_TAT_FROM_ISA_AND_MACH',source:extra?.has(x.variant)?'FCOM_400_SUPPLEMENT':source};
  }
  const annotate=(x,r)=>r&&extra?.has(x.variant)?{...r,source:'FCOM_400_SUPPLEMENT',provenance:{...r.provenance,reference:'FCOM_400_SAME_RATING',certification:'SIMULATION_ONLY'}}:r;
  return Object.freeze({evaluate,calibration,point:x=>annotate(x,surface?.point(x)??null),profile:x=>annotate(x,surface?.profile(x)??null),database:()=>surface?.database()??null});
 }
 function install(deps){installed=create(deps);return installed;}
 function evaluate(x){return installed?.evaluate(x)??{schema:'B737_QRH_OEI_V1',source,quality:'UNAVAILABLE',failedSide:x?.side,issues:['QRH_DATA_NOT_LOADED']};}
 function flightInputs(session,frame,network){
  const read=k=>{const r=network?.getSignal?.(k)??network?.read?.(k);return r?.quality==='VALID'?r.value:null;};
  const adc=read('airdata.adc1')??read('airdata.adc2'),ctx=read('flightcontext.state'),fuel=read('fuel.quantity');
  const p=session?.active??{},altitudeFt=[adc?.pressureAltitudeFt,frame?.altitudeFt,ctx?.pressureAltitudeFt].find(finite);
  const perf=root?.B737FmcTrainingGuidanceV1?.perfInputs?.(p,finite(fuel?.totalKg)?fuel.totalKg:null);
  const massKg=[perf?.gw,frame?.massKg,ctx?.massKg].find(finite),massSource=finite(perf?.gw)?'FMC_GW_OR_ZFW_PLUS_FUEL':finite(frame?.massKg)?'SCENARIO_MASS':'ECU_MASS';
  const iasKt=[adc?.casKt,frame?.iasKt,ctx?.iasKt].find(finite),entered=String(p.ISA_DEV??'').trim();
  const std=finite(altitudeFt)?15-1.9812*Math.min(altitudeFt,36089)/1000:null;
  let isa=null,temperatureSource=null;
  if(finite(adc?.satC)&&finite(std)){isa=adc.satC-std;temperatureSource='ADC_SAT';}
  else if(/^[+-]?\d+(?:\.\d+)?$/.test(entered)){isa=Number(entered);temperatureSource='PERF_INIT_ISA';}
  else if(p.PERF_TEMP_SOURCE==='OAT'&&String(p.TC_OAT??'').trim()!==''&&finite(perf?.isa)){isa=perf.isa;temperatureSource='PERF_INIT_OAT';}
  else if(finite(ctx?.oatC)&&finite(std)){isa=ctx.oatC-std;temperatureSource='SIMULATED_ECU_OAT';}
  const air=finite(iasKt)&&finite(altitudeFt)&&finite(isa)?root?.B737TrajectoryPredictorV1?.air?.(iasKt,altitudeFt,isa):null;
  const mach=[adc?.mach,air?.mach].find(finite);
  const t=read('environment.tat');let tatC=[t?.tatC,t?.temperatureC].find(finite),tatSource=finite(tatC)?(t?.source??'OBSERVED_TAT'):null;
  if(!finite(tatC)&&finite(std)&&finite(isa)&&finite(mach)){tatC=(std+isa+273.15)*(1+.2*mach*mach)-273.15;tatSource='TRAINING_IDEAL_TAT_FROM_SAT_MACH';}
  return {massKg,massSource,isa,temperatureSource,altitudeFt,iasKt,mach,tatC,tatSource,verticalSpeedFpm:frame?.vsFpm??frame?.verticalSpeedFpm};
 }
 function point(x){return installed?.point(x)??null;}
 function profile(x){return installed?.profile(x)??null;}
 function database(){return installed?.database()??null;}
 function calibration(x){return installed?.calibration(x,root?.B737TrajectoryPredictorV1?.air)??null;}
 function runtimeContext(side,overrides={},network=root?.B737UnifiedAvionicsNetworkV1){
  const profile=root?.B737AircraftProfileStore?.get?.();
  const actualRating=root?.B737PerformanceEngineV07?.selectedRating?.(profile?.aircraftModel);
  return {...config(side,network),variant:variant({...profile,...(finite(actualRating)?{ratingLbf:actualRating}:{})}),side,...overrides};
 }
 return Object.freeze({create,install,evaluate,variant,failedSide,config,runtimeContext,flightInputs,calibration,point,profile,database,variants:[...variants],supplementalVariants:root?.B737Oei400FcomV1?.variants??[]});
});
