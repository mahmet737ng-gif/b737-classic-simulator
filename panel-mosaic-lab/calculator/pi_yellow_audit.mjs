// QRH Rev.06, training only. Standalone chart calculations, NOT operational data.
import {createPerformance} from './performance.mjs?v=102';
const requireValue=(ok,code)=>{if(!ok)throw new RangeError(code)};
const variants=['737-500@18500','737-300W@20000','737-500@20000','737-300@20000','737-300@22000','737-300W@22000','737-500W@18500'];
const brakePages=[398,442,572,618,672,730,788];
const tag={simulation_only:true,approved:false,independent_review:false,limits_checked:false};
const finite=Number.isFinite;
export function createYellowAudit(data,{trace=false}={}){
 requireValue(data?.meta?.sources?.QRH?.sha256==='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b','SOURCE');
 const core=createPerformance(data);
 const checkVariant=v=>requireValue(variants.includes(v),'VARIANT');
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
  const page=brakePages[variants.indexOf(v)];
  return {...tag,variant:v,pages:[page],adjusted_million_ft_lb,taxi_million_ft_lb:taxi_miles,residual_million_ft_lb,total_million_ft_lb:total,quick_turnaround_checked:false,
   ...(trace?{taxi_trace:{name:'brake_total_energy',page,taxi_miles,energy_per_mile:1,adjusted_million_ft_lb,
    taxi_million_ft_lb:taxi_miles,residual_million_ft_lb,total_million_ft_lb:total}}:{})};
 }
 return {driftDown,gearCapability,taxiResidual};
}
