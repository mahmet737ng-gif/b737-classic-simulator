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
 function variant(profile){const model=profile?.aircraftModel??profile?.model,rating=profile?.ratingLbf??profile?.rating??ratings[profile?.engineVariant];const id=model+'@'+rating;return variants.has(id)?id:null;}
 function failedSide(snapshot,airborne){
  const e=snapshot?.engines;if(airborne!==true||typeof e?.engine1?.running!=='boolean'||typeof e?.engine2?.running!=='boolean'||e.engine1.running===e.engine2.running)return null;
  return e.engine1.running?'RT':'LT';
 }
 let installed=null,bleed=null;
 if(typeof root?.addEventListener==='function')root.addEventListener('b737:duct-pressure-live-inputs',e=>{const d=e.detail;if(d?.controls&&d?.antiIce)bleed={at:Date.now(),controls:{...d.controls},antiIce:{...d.antiIce},apuRunning:d.apuRunning};});
 function config(side){
  if(!sides.includes(side)||!bleed||Date.now()-bleed.at>2500)return {};
  const c=bleed.controls,a=bleed.antiIce,engine=a[side==='LT'?'engine2':'engine1'],wing=a.wing;
  const packs=c.packL===c.packR&&['AUTO','OFF','HIGH'].includes(c.packL)?c.packL:null;
  return {packs,engineAI:['ON','OFF'].includes(engine)?engine==='ON':null,wingAI:['ON','OFF'].includes(wing)?wing==='ON':null,apuRunning:typeof bleed.apuRunning==='boolean'?bleed.apuRunning:null};
 }
 function create({core,reviewed,driftRange,routeFuel,oeiLrcCapability,oeiLrcControl}){
  if(typeof core?.lookup!=='function'||typeof reviewed?.n1!=='function')throw Error('QRH_OWNER_REQUIRED');
  function evaluate(x){
   const v=x.variant,side=x.side;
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
  return Object.freeze({evaluate});
 }
 function install(deps){installed=create(deps);return installed;}
 function evaluate(x){return installed?.evaluate(x)??{schema:'B737_QRH_OEI_V1',source,quality:'UNAVAILABLE',failedSide:x?.side,issues:['QRH_DATA_NOT_LOADED']};}
 function runtimeContext(side,overrides={}){
  const profile=root?.B737AircraftProfileStore?.get?.();
  const actualRating=root?.B737PerformanceEngineV07?.selectedRating?.(profile?.aircraftModel);
  return {...config(side),variant:variant({...profile,...(finite(actualRating)?{ratingLbf:actualRating}:{})}),side,...overrides};
 }
 return Object.freeze({create,install,evaluate,variant,failedSide,config,runtimeContext,variants:[...variants]});
});
