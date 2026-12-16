// QRH Rev.06, training only. Standalone chart calculations, NOT operational data.
import {createPerformance} from './performance.mjs?v=097';
const requireValue=(ok,code)=>{if(!ok)throw new RangeError(code)};
const variants=['737-500@18500','737-300W@20000','737-400@22000','737-500@20000','737-300@20000','737-300@22000','737-300W@22000','737-500W@18500'];
const brakePages=[398,442,508,572,618,672,730,788];
const tag={simulation_only:true,approved:false,independent_review:false,limits_checked:false};
const finite=Number.isFinite;
export function createYellowAudit(data,{trace=false}={}){
 requireValue(data?.meta?.sources?.QRH?.sha256==='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b','SOURCE');
 const core=createPerformance(data); const v400='737-400@22000';
 const checkVariant=v=>requireValue(variants.includes(v),'VARIANT');
 const check400=v=>requireValue(v===v400,'NOT_APPLICABLE_TO_VARIANT');
 function driftDown(v,{start_kg,isa_delta_c}){
  checkVariant(v); const r=core.lookup(v,'oei_driftdown',{start_kg,isa_delta_c},{trace});
  return {...r,...tag,variant:v,...r.values,residual_climb_fpm:100,includes_apu_fuel:true};
 }
 function gearCapability(v,{mass_kg,isa_delta_c}){
  checkVariant(v);const r=core.lookup(v,'gear_capability',{mass_kg,isa_delta_c},{trace});
  return {...r,...tag,variant:v,...r.values,schedule_kias:mass_kg>62823?230:220,residual_climb_fpm:100,thrust:'MAX_CRUISE',interpolation_crosses_schedule_boundary:r.interpolated&&mass_kg>62000&&mass_kg<64000};
 }
 function taxiResidual(v,{adjusted_million_ft_lb,taxi_miles,residual_million_ft_lb}){
  checkVariant(v);requireValue([adjusted_million_ft_lb,taxi_miles,residual_million_ft_lb].every(x=>finite(x)&&x>=0),'INPUT');
  const total=adjusted_million_ft_lb+taxi_miles+residual_million_ft_lb; requireValue(finite(total),'OVERFLOW');
  return {...tag,variant:v,pages:[brakePages[variants.indexOf(v)]],adjusted_million_ft_lb,taxi_million_ft_lb:taxi_miles,residual_million_ft_lb,total_million_ft_lb:total,quick_turnaround_checked:false};
 }
 function v1Wind(v,{flaps,mass_kg,headwind_kt}){
  check400(v);requireValue([5,15].includes(flaps),'FLAPS');const r=core.lookup(v,'v1_wind_f'+flaps,{mass_kg,headwind_kt});return {...r,...tag,...r.values};
 }
 function v1Slope(v,{flaps,mass_kg,uphill_pct}){
  check400(v);requireValue([5,15].includes(flaps),'FLAPS');const r=core.lookup(v,'v1_slope_f'+flaps,{mass_kg,uphill_pct});return {...r,...tag,...r.values};
 }
 function clearway(v,{field_ft,clearway_ft,stopway_ft,v1_kt}){
  check400(v);requireValue([field_ft,clearway_ft,stopway_ft,v1_kt].every(finite)&&field_ft>0&&clearway_ft>=0&&stopway_ft>=0,'INPUT');
  const m=core.lookup(v,'max_clearway_v1',{field_ft});
  const effective_clearway_ft=Math.min(clearway_ft,m.values.clearway_ft);
  const diff=effective_clearway_ft-stopway_ft;
  const r=core.lookup(v,'v1_clearway',{clearway_minus_stopway_ft:diff,v1_kt});
  return {...r,...tag,field_ft,clearway_ft,stopway_ft,effective_clearway_ft,clearway_minus_stopway_ft:diff,max_clearway_ft:m.values.clearway_ft,...r.values,pages:[472]};
 }
 // Raw lookup for each printed cell, including conditions with blank neighbours.
 function clearwayDelta(v,x){check400(v);const r=core.lookup(v,'v1_clearway',x);return {...r,...tag,...r.values};}
 function trim(v,x){check400(v);const r=core.trim400(v,x,{trace});return {...r,...tag};}
 return {driftDown,gearCapability,taxiResidual,v1Wind,v1Slope,clearway,clearwayDelta,trim};
}
