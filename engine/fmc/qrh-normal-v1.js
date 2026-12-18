/* Simulator-only projection of existing reviewed Calculator sources. No actuator authority. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737QrhNormalFactoryV1=api;})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const finite=Number.isFinite,source='QRH_REV06_CALCULATOR';
 const safe=fn=>{try{return fn()}catch(err){if(err instanceof RangeError)return null;throw err;}};
 const qualified=r=>r&&Array.isArray(r.quality)&&!r.quality.some(q=>/review_required|approx|estimate|partial|anomaly/i.test(q));
 function create({core,reviewed,tables,afmCore}){
  function vref(variant,massKg,flaps){
   if(![15,30,40].includes(flaps)||!finite(massKg)||massKg<=0)return null;
   const t=tables[variant+'/vref_f'+flaps];if(t?.source!=='QRH'||t.axes.length!==1||t.axes[0]!=='mass_kg')return null;
   const r=safe(()=>core.lookup(variant,t.name,{mass_kg:massKg})),speed=r?.values?.kias;
   return qualified(r)&&finite(speed)&&speed>0?{speedKt:Math.round(speed),source,variant,massKg,flaps,pages:r.pages,interpolated:r.interpolated,simulationOnly:true}:null;
  }
  function n1(variant,mode,x){
   if(!['GA','CLB'].includes(mode)||!x||!finite(x.alt_ft)||!finite(x.tat_c)||!['AUTO','OFF','HIGH'].includes(x.packs)||typeof x.engine_ai!=='boolean'||typeof x.wing_ai!=='boolean'||![1,2].includes(x.engines)||mode==='CLB'&&x.engines!==2)return null;
   const t=tables[variant+'/n1_'+mode];if(t?.source!=='QRH')return null;
   const r=safe(()=>reviewed.n1(variant,mode,x));
   return qualified(r)&&finite(r.n1_pct)&&r.n1_pct>0&&r.n1_pct<=110?{n1Pct:r.n1_pct,source,variant,mode,pages:r.pages,simulationOnly:true}:null;
  }
  function takeoff(variant,{massKg,flaps,altFt,oatC}={}){
   if(variant!=='737-300@20000'||![15,5,1].includes(flaps)||![massKg,altFt,oatC].every(finite)||massKg<=0)return null;
   const r=safe(()=>afmCore?.takeoffSpeeds(variant,{flaps,mass_kg:massKg,alt_ft:altFt,oat_c:oatC}));
   if(!r||!finite(r.vr_kt)||!finite(r.v2_kt)||r.vr_kt<=0||r.v2_kt<r.vr_kt||r.quality.some(q=>/review_required|anomaly/i.test(q)))return null;
   return {quality:'TRAINING_ESTIMATE',source:'AFM_PARTIAL_GRAPH_TRACE',variant,massKg,flaps,altFt,oatC,VR:Math.round(r.vr_kt),V2:Math.round(r.v2_kt),V1:null,pages:r.pages,simulationOnly:true,runwayLimitsChecked:false};
  }
  function turbulence(variant,{massKg,altFt}={}){
   // Printed level-cruise rows have different speed schedules. Never blend
   // the 280 KIAS FL100 point with the M.73 FL300 point across altitude.
   const name=altFt===10000?'uas_cruise_280':altFt===30000?'uas_cruise_M073':null;
   if(!name||!finite(massKg)||tables[variant+'/'+name]?.source!=='QRH')return null;
   const r=safe(()=>core.lookup(variant,name,{mass_kg:massKg,alt_ft:altFt})),n=r?.values?.n1_pct;
   return qualified(r)&&finite(n)&&n>0&&n<=110?{n1Pct:n,variant,altFt,pages:r.pages,source,simulationOnly:true}:null;
  }
  return Object.freeze({vref,n1,takeoff,turbulence});
 }
 return Object.freeze({create});
});
