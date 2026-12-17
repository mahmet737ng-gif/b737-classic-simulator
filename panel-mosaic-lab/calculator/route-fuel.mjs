/** Simulator-only QRH checkpoint estimates. Reference fuel and time share one table;
 * apply a printed weight adjustment to fuel only, never add the separate descent time. */
const labels={gear:'Gear Down',diversion:'OEI Diversion'};
export function routeFuel(core,variant,mode,x){
 if(!Object.hasOwn(labels,mode)||!x||!['ground_nm','headwind_kt','alt_ft','mass_kg'].every(k=>Number.isFinite(x[k]))||x.ground_nm<=0||x.mass_kg<=0)throw new RangeError('ROUTE_INPUT');
 const get=(suffix,values)=>core.lookup(variant,mode+'_'+suffix,values,{trace:true});
 const conv=get('air_nm',{ground_nm:x.ground_nm,headwind_kt:x.headwind_kt});
 const air_nm=conv.values.air_nm;
 const r=get('reference',{air_nm,alt_ft:x.alt_ft});
 const {fuel_kg:reference_fuel_kg,time_min}=r.values;
 let d;
 try{d=get('adjust',{reference_kg:reference_fuel_kg,mass_kg:x.mass_kg})}
 catch(e){if(!(e instanceof RangeError)||!(/^(OUT_OF_RANGE|GAP|WITHHELD)/.test(e.message)))throw e}
 const delta_fuel_kg=d?.values.delta_kg;
 const parts=[conv,r,...(d?[d]:[])];
 const fuel_kg=reference_fuel_kg+delta_fuel_kg;
 if(d&&(!Number.isFinite(fuel_kg)||fuel_kg<=0))throw new RangeError('INVALID_ROUTE_FUEL');
 return {variant,mode,air_nm,reference_fuel_kg,time_min,...(d?{delta_fuel_kg,fuel_kg,status:'WEIGHT_ADJUSTED'}:{status:'WEIGHT_ADJUSTMENT_OUTSIDE_PRINTED_TABLE'}),pages:[...new Set(parts.flatMap(t=>t.pages))],proof_tables:parts.map(t=>t.lookup_trace),interpolated:parts.some(t=>t.interpolated),simulation_only:true,limits_checked:false};
}
