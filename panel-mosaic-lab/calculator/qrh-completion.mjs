/* Procedures read from the pinned QRH. Results are simulator-only. */
const finite=Number.isFinite;
export function brakeInputs({speed_source='corrected',mass_kg,corrected_kias,alt_ft,oat_c,brake_speed_kt,headwind_kt}){
 if(!finite(mass_kg)||mass_kg<=0)throw new RangeError('INVALID_BRAKE_WEIGHT');
 let k,alt=alt_ft,t=oat_c,step=null;
 if(speed_source==='corrected')k=corrected_kias;
 else if(speed_source==='ground'){
  k=brake_speed_kt;alt=0;t=15;
  step={title:'Use the published ground-speed entry',lines:[k+' kt ground speed → '+k+' kt table speed','Use sea level and +15°C; ignore wind.']};
 }else if(speed_source==='indicated'){
  if(!finite(brake_speed_kt)||brake_speed_kt<=0||!finite(headwind_kt))throw new RangeError('INVALID_BRAKE_SPEED_OR_WIND');
  const magnitude=Math.abs(headwind_kt),tail=headwind_kt<0;
  k=brake_speed_kt+(tail?1.5:-.5)*magnitude;
  step={title:'Correct indicated brake-on speed for wind',lines:[brake_speed_kt+(tail?' + 1.5':' − 0.5')+' × '+magnitude+' = '+k+' kt']};
 }else throw new RangeError('INVALID_BRAKE_SPEED_SOURCE');
 if(!finite(k)||k<=0||!finite(alt)||!finite(t)||(speed_source==='ground'&&(!finite(brake_speed_kt)||brake_speed_kt<=0)))throw new RangeError('INVALID_BRAKE_TABLE_INPUT');
 return {tableInput:{mass_kg,corrected_kias:k,alt_ft:alt,oat_c:t},step};
}
export function driftRange(core,variant,x){
 const {distance_source,start_kg}=x;
 if(!finite(start_kg)||start_kg<=0)throw new RangeError('INVALID_START_WEIGHT');
 const run=(name,args)=>core.lookup(variant,name,args,{trace:true});
 let wind=null,air_nm=x.air_nm;
 if(distance_source==='ground'){
  if(!finite(x.ground_nm)||!finite(x.headwind_kt)||x.ground_nm<=0)throw new RangeError('INVALID_GROUND_DISTANCE_OR_WIND');
  wind=run('drift_air_nm',{ground_nm:x.ground_nm,headwind_kt:x.headwind_kt});air_nm=wind.values.air_nm;
 }else if(distance_source!=='air'||!finite(air_nm)||air_nm<=0)throw new RangeError('INVALID_AIR_DISTANCE');
 const fuel=run('drift_fuel_only',{air_nm,start_kg}),time=run('drift_time_only',{air_nm});
 return {air_nm,fuel_kg:fuel.values.fuel_kg,time_min:time.values.time_min,includes_apu_fuel:true,variant,
  pages:[...new Set([...(wind?.pages??[]),...fuel.pages,...time.pages])],
  proof_tables:[wind?.lookup_trace,fuel.lookup_trace,time.lookup_trace].filter(Boolean),
  interpolated:!!wind?.interpolated||fuel.interpolated||time.interpolated,simulation_only:true,limits_checked:false};
}
// A reviewed cell can have a physically absent output without losing its other
// independent, unambiguous outputs. No interpolation through such a cell.
const partialPages=new Map([
 ['737-300@20000/oei_holding_flaps_up',629],
 ['737-300@22000/gear_cruise',687],
]);
export function rawWithPartial(core,table,input){
 try{return core.lookup(table.variant,table.name,input,{trace:true})}
 catch(e){
  const page=partialPages.get(table.variant+'/'+table.name);
  if(e.message!=='WITHHELD'||!page)throw e;
  const r=table.records.find(row=>row.at(-2)===page&&row.at(-1)==='printed_cell_review_required'&&table.axes.every((k,i)=>input[k]===row[i]));
  if(!r)throw e;
  const data=table.fields.map((k,i)=>[k,r[table.axes.length+i]]);
  const present=data.filter(([,v])=>finite(v)),omitted=data.filter(([,v])=>!finite(v)).map(([k])=>k);
  if(!present.length||!omitted.length)throw e;
  return {variant:table.variant,source:'QRH',values:Object.fromEntries(present),pages:[page],interpolated:false,simulation_only:true,
   withheld_fields:omitted,status:'PARTIAL_PRINTED_CELL',lookup_trace:{name:table.name,axes:table.axes,fields:present.map(([k])=>k),
    node:{kind:'cell',page,coords:{...input},values:present.map(([,v])=>v)}}};
 }
}
