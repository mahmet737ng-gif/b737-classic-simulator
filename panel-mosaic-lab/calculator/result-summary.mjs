// Display lookups by the quantity requested, never by whichever numeric
// intermediate happened to appear first in a result.
const formatters=new Map([
 ['distance_ft',['Landing distance','ft']],['distance_m',['Landing distance','m']],
 ['ground_min',['Ground Cooling Time','min']],['inflight_gear_down_min',['Flight Cooling Time (gear down)','min']],
 ['time_min',['Time','min']],['fuel_kg',['Fuel','kg']],['reference_fuel_kg',['Reference fuel only','kg']],
 ['air_nm',['Air distance','NM']],['kias',['Indicated airspeed','kt']],['speed_kt',['Speed','kt']],
 ['alt_ft',['Altitude','ft']],['capability_ft',['Altitude capability','ft']],
 ['cruise_fuel_flow_kg_h',['Total cruise fuel flow','kg/h']],['n1_pct',['N1','%']],
 ['delta_kg',['Weight correction','kg']],['delta_kt',['Speed correction','kt']],
 ['level_ft',['Level-off altitude','ft']],['level_kg',['Level-off weight','kg']],
 ['altitude_ft',['Altitude','ft']],['distance_nm',['Distance','NM']],
 ['ff_kg_h_eng',['Fuel flow per engine','kg/h']],['adjusted_million_ft_lb',['Adjusted brake energy per brake','M ft·lb']],
 ['million_ft_lb',['Reference brake energy per brake','M ft·lb']],
 ['pitch_deg',['Pitch','°']],['vs_fpm',['Vertical speed','ft/min']],
 ['engine_ai_penalty_ft',['Engine anti-ice altitude penalty','ft']],['engine_wing_ai_penalty_ft',['Engine and wing anti-ice altitude penalty','ft']],
 ['delta_n1_pct',['N1 correction','percentage points']],['mach',['Mach','']],
 ['total_million_ft_lb',['Total brake energy per brake','M ft·lb']]
]);
const coolingTimes=['ground_min','inflight_gear_down_min'];
const byMode={
 landing:['distance_ft','distance_m'],brake:coolingTimes,
 coolBti:coolingTimes,taxi:['total_million_ft_lb'],
 drift:['kias','speed_kt','level_ft','altitude_ft','alt_ft'],driftTime:['time_min'],
 driftRange:['time_min','fuel_kg','air_nm'],route:['time_min','fuel_kg','air_nm'],
 oeiCapability:['capability_ft','alt_ft'],oeiFuel:['cruise_fuel_flow_kg_h'],
 gear:['capability_ft','alt_ft'],maneuver:['kias'],n1:['n1_pct'],
 pmcObstacle:['delta_kg'],pmcWeight:['delta_kg'],pmcSpeed:['delta_kt']
};
const absent=new Set(['CAUTION','FUSE_PLUG_MELT_ZONE','NO_SPECIAL_PROCEDURE_TABLE','NO_PRINTED_VALUE','NO_EXACT_PRINTED_COOLING_CELL','COOLING_SOURCE_NOT_AVAILABLE',
 'AMBIGUOUS_PRINTED_BTI_BOUNDARY','NO_VERIFIED_REFERENCE_ENERGY','NO_PUBLISHED_REVERSE_EVENT_ADJUSTMENT','OUTSIDE_PUBLISHED_QRH_RANGE']);
export function resultMetrics(operation,data){
 if(data.zone_actions||absent.has(data.status))return [];
 const mode=operation.split(':')[0],flat={...data.values,...data};
 const keys=byMode[mode]||Object.keys(data.values||{});
 const row=(key,value,label,unit)=>({key,value,label:label??formatters.get(key)?.[0]??key.replaceAll('_',' '),unit:unit??formatters.get(key)?.[1]??''});
 const items=[];
 for(const k of keys){
  if(Number.isFinite(flat[k]))items.push(row(k,flat[k]));
  else if((mode==='pmcWeight'||mode==='pmcSpeed')&&flat[k]&&typeof flat[k]==='object'){
   for(const [name,value] of Object.entries(flat[k]))if(Number.isFinite(value))
    items.push(row(name,value,name.replaceAll('_',' '),mode==='pmcWeight'?'kg':'kt'));
  }
 }
 if(mode==='route'&&!Number.isFinite(flat.fuel_kg)&&Number.isFinite(flat.reference_fuel_kg))
  items.push(row('reference_fuel_kg',flat.reference_fuel_kg));
 return items;
}
