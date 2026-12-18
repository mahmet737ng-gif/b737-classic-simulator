/* Display-only navigation. The same operation and reviewed row IDs go to
 * the existing calculation engines; internal values are never menu labels. */
const compactChartLabels={
 brake:'Cooling Time (Minutes)',
 coolBti:'Brake Temperature Indicator Reading',
 taxi:'Total Energy',
 driftTime:'Time Only',
 'raw:brake_reference':'Reference Brake Energy Per Brake',
 'raw:diversion_reference':'Reference Fuel and Time at Check Point',
 'raw:gear_reference':'Reference Fuel and Time at Check Point'
};
export const chartAxes=[['chart','Source table'],['reverse','Reverse thrust'],['braking','Braking'],['correction','Correction']];

export function splitChart(op){
 const parts=op.detail?.split(' / ')??[];
 if(op.id.startsWith('raw:brake_')&&parts.length===3)
  return {...op,chart:'Adjusted Brake Energy Per Brake',reverse:parts[1],braking:parts[2]};
 if(op.id.startsWith('raw:bleed_')&&parts.length===2)
  return {...op,chart:parts[0],correction:parts[1]};
 return {...op,chart:compactChartLabels[op.id]??op.detail??'Main Table'};
}

export function groupOperations(named){
 const groups=new Map();
 for(const op of [...named].sort((a,b)=>a.rank-b.rank)){
  const key=op.section+'\0'+op.heading;
  if(!groups.has(key))groups.set(key,{id:op.id,section:op.section,heading:op.heading,entries:[]});
  groups.get(key).entries.push(splitChart(op));
 }
 return [...groups.values()];
}

// A visible select is needed only if a real choice exists at that level,
// except that the top chart-type field shows its selected printed qualifier.
export function choicesAt(entries,key){
 return [...new Set(entries.map(row=>row[key]).filter(Boolean))].map(x=>[x,x]);
}

// N1 is one workflow, not a choice between a base % and an adjustment.
// The underlying correction tables stay in the data and in the Path.
export function automaticPrimary(group){
 return group.entries.find(entry=>/^n1:(CLB|GA|MCT_INITIAL|MCT_OEI)$/.test(entry.id))??null;
}
export function n1BleedInput(mode,{anti_ice,wing_ai,...inputs}){
 const ga=mode==='GA';
 return {...inputs,engine_ai:!ga&&['engine','engine_wing'].includes(anti_ice),
  wing_ai:ga?wing_ai===true:anti_ice==='engine_wing'};
}

const phaseNames={climb:'Climb',cruise:'Cruise',descent:'Descent',holding:'Holding',terminal:'Terminal area',final:'Final approach',go_around:'Go-around'};
const brakeGoals={brake:'Cooling time from brake-on speed',coolBti:'Cooling time from BTI',taxi:'Total brake energy','raw:brake_reference':'Reference brake energy'};
export const landingAxes=[['landing_flaps','Landing flaps'],['surface','Runway surface'],['braking','Braking']];
export function landingFlapInput(row,group){
 const key=row.condition.toLowerCase();
 if(['te_asym','te_disagree'].includes(group)){
  if(key.includes('15 or 25')||key.includes('15_or_25'))return '15° or 25°';
  if(key.includes('(flap lever 30)')||key==='te_asym_30')return '30°';
  if(/1\s*≤[^<]*<\s*15|1_to_15|1to14/.test(key))return '1° to below 15°';
  if(/15\s*≤[^<]*<\s*30|15_to_30|15to29/.test(key))return '15° to below 30°';
  if(/30\s*≤[^<]*<\s*40|30_to_40|30to39/.test(key))return '30° to below 40°';
  return null;
 }
 if(group==='all_flaps_up')return 'UP';
 if(group==='te_flaps_up')return [434,610].includes(row.pdf_page)?'Below 1°':'UP';
 const number=/(?:flaps\s+|_f)(15|30|40)(?=$|[_\s)])/.exec(key)?.[1]??/^(?:antiskid_v)(40)$/.exec(key)?.[1];
 if(number)return number+'°';
 if(key==='antiskid_inop'&&group==='antiskid_inop')return '40°';
 if(['jammed','le_transit','hyd_b','manual_reversion','engine_inop','stabilizer_trim'].includes(group))return '15°';
 return null;
}
export function landingAxesFor(group){
 return landingAxes.map(([key,label])=>[key,key!=='landing_flaps'?label:group==='te_asym'?'Flap lever / indicated flaps':group==='te_disagree'?'Indicated flaps':label]);
}
export function operatingInputs(group){
 const entries=group.entries;
 const primary=automaticPrimary(group)??entries.find(e=>['route:diversion','route:gear','oeiCapability','oeiFuel','gear'].includes(e.id));
 if(primary)return {entries:[primary],axes:[],defaults:{}};
 if(entries.some(e=>e.id==='brake')){
  return {axes:[['calculation','Calculate'],['reverse','Reverse thrust'],['braking','Braking']],
   defaults:{calculation:brakeGoals.brake},entries:entries.map(e=>({...e,calculation:brakeGoals[e.id]??(/^raw:brake_(none|two)_/.test(e.id)?'Adjusted brake energy':null)})).filter(e=>e.calculation)};
 }
 if(entries.some(e=>e.id==='driftRange')){
  const goals={driftRange:'Fuel and time',driftTime:'Time only','raw:drift_air_nm':'Air distance only','raw:drift_fuel_only':'Fuel only (known air distance)'};
  return {axes:[['calculation','Calculate']],defaults:{calculation:goals.driftRange},entries:entries.map(e=>({...e,calculation:goals[e.id]})).filter(e=>e.calculation)};
 }
 if(entries.every(e=>e.id.startsWith('raw:uas_'))){
  const axes=[['phase','Flight phase'],['speed_schedule','Speed schedule'],['landing_flaps','Flap setting']];
  return {axes,defaults:{},entries:entries.map(e=>{
   const [,phase,qualifier]=/^raw:uas_(go_around|climb|cruise|descent|holding|terminal|final)(?:_(.+))?$/.exec(e.id)??[];
   return {...e,phase:phaseNames[phase],speed_schedule:qualifier==='M073'?'Mach 0.73':qualifier==='280'?'280 KIAS':undefined,
    landing_flaps:qualifier==='f0'?'UP':/^f\d+$/.test(qualifier??'')?qualifier.slice(1)+'°':undefined};
  }).filter(e=>e.phase)};
 }
 if(entries.every(e=>/^raw:vref_f(?:15|30|40)$/.test(e.id)))return {
  axes:[['landing_flaps','Landing flaps']],defaults:{},entries:entries.map(e=>({...e,landing_flaps:e.id.slice(10)+'°'}))
 };
 if(entries.every(e=>/^raw:pmc_off_n1_(auto|off)$/.test(e.id)))return {
  axes:[['packs_setting','Packs']],defaults:{},entries:entries.map(e=>({...e,packs_setting:e.id.endsWith('_off')?'OFF':'AUTO'}))
 };
 // Single-source headings need no chart picker; unknown multiple paths never default silently.
 return {entries:entries.length===1?entries:[],axes:[],defaults:{}};
}
