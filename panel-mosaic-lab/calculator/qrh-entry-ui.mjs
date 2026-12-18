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
export const chartAxes=[['chart','Chart type'],['reverse','Reverse thrust'],['braking','Braking'],['correction','Correction']];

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
