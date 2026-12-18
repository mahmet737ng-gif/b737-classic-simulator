// Source recovery: FLYSEPEHRAN QRH Rev.06 (PDF SHA-256 below).
// Reconciled the legacy 300/20K extract against PDF 618 and read the
// three separately identified 500-series pages. No inferred table cells.
export const sourceHash='47a1b08adaa55d36f8f6ebe1a00d85b14128f467109a0b943a9138ef2f270b3b';
const sources={
 '737-500@18500':[398,'PI-QRH.11.25'],
 '737-500@20000':[572,'PI-QRH.41.25'],
 '737-300@20000':[618,'PI-QRH.51.13'],
 '737-500W@18500':[788,'PI-QRH.81.25'],
};
const cells=[[10,19,2,2.8],[12,32,3,3.2],[14,43,4,3.6],[16,53,5,4.2],[18,61,6,4.8]];
export function extendCooling(batch,qrhHash){
 if(qrhHash!==sourceHash)throw new RangeError('COOLING_SOURCE_MISMATCH');
 const tables={...batch.tables},zones={...batch.cooling_zones};
 for(const [variant,[page,folio]] of Object.entries(sources)){
  const id=variant+'/brake_cooling_a',zone=variant+'/A';
  if(Object.hasOwn(tables,id)||Object.hasOwn(zones,zone))throw new Error('DUPLICATE_COOLING_SOURCE:'+variant);
  tables[id]={variant,name:'brake_cooling_a',source:'QRH',axes:['adjusted_million_ft_lb'],fields:['ground_min','inflight_gear_down_min','bti'],max_gap:{adjusted_million_ft_lb:2},records:cells.map(r=>[...r,page,'visual_source_reread_v097'])};
  zones[zone]={pdf_page:page,printed_folio:folio,no_special_energy_max:8,no_special_bti_max:2.1,caution_energy:[18.5,23.7],fuse_energy_min:23.8,caution_bti:[4.9,6.3],fuse_bti_min:6.3,taxi_million_ft_lb_per_mile:1};
 }
 return {tables,zones};
}
// Common Category A notes, verified on these seven QRH Rev.06 pages.
const verifiedZonePages=new Set([398,442,572,618,672,730,788]);
// The one-hour and gear-extension notes are procedures, not computed cooling times.
const zoneActions={
 CAUTION:{
  label:'Caution',
  lines:['Wheel fuse plugs may melt.','Delay takeoff and inspect after one hour.','If the overheat occurs after takeoff, extend the landing gear promptly for at least 7 minutes.'],
 },
 FUSE_PLUG_MELT_ZONE:{
  label:'Fuse Plug Melt Zone',
  lines:['Clear the runway immediately.','Do not set the parking brake unless necessary.','For one hour, do not approach the landing gear or attempt to taxi.','The tires, wheels and brakes may need replacement.','If the overheat occurs after takeoff, extend the landing gear promptly for at least 12 minutes.'],
 },
};
function zoneDecision(base,status,entry,input){
 const z=base.cooling_source,axis=entry==='energy'?'energy':'bti';
 const within=z['caution_'+axis]??[];
 const match={
  NO_SPECIAL_PROCEDURE_TABLE:{operator:'<=',limit:z['no_special_'+axis+'_max']},
  CAUTION:{operator:'inclusive_range',min:within[0],max:within[1]},
  FUSE_PLUG_MELT_ZONE:{operator:'>=',limit:z['fuse_'+axis+'_min']}
 };
 const names=base.printed_zone_matches??[status];
 return {entry,input,page:z.pdf_page,folio:z.printed_folio,category:z.category,
  printed_matches:names.map(label=>({label,...match[label]})),selection:base.possible_statuses?null:status,
  basis:base.decision_basis??'PUBLISHED_QRH_ZONE',is_cooling_time:false};
}
function zoneResult(base,variant,status,entry,input){
 const z=base.cooling_source,note=zoneActions[status];
 if(!verifiedZonePages.has(z?.pdf_page)||z.category!=='A'||!note)return {...base,status};
 return {...base,status,cooling_decision:zoneDecision(base,status,entry,input),
   zone_actions:{pdf_page:z.pdf_page,printed_folio:z.printed_folio,...note},
   ...(entry==='energy'?{source_stops:[{name:'brake_cooling_a',page:z.pdf_page,energyZone:status,title:note.label+' · total energy'}]}:{})};
}
export function readCooling(core,zones,variant,category,energy,method){
 const source=zones[variant+'/'+category];
 if(!source)return {status:'COOLING_SOURCE_NOT_AVAILABLE',cooling_explanation:'No matching cooling table is loaded for this aircraft and engine.'};
 const common={cooling_source:{...source,category}};
 if(energy<=source.no_special_energy_max){
  const status='NO_SPECIAL_PROCEDURE_TABLE';
  return {...common,status,cooling_decision:zoneDecision(common,status,'energy',energy),
   cooling_explanation:'The published range requires no special procedure; no cooling time is printed.',
   ...(category==='A'?{source_stops:[{name:'brake_cooling_a',page:source.pdf_page,energyZone:status,title:'No special procedure range'}]}:{})};
 }
 if(energy>=source.fuse_energy_min)return zoneResult(common,variant,'FUSE_PLUG_MELT_ZONE','energy',energy);
 if(energy>=source.caution_energy[0]&&energy<=source.caution_energy[1])return zoneResult(common,variant,'CAUTION','energy',energy);
 const axis='adjusted_million_ft_lb',name='brake_cooling_'+category.toLowerCase();
 // Only remove binary roundoff; no rounding of a measured non-print value.
 const fp=8*Number.EPSILON*Math.max(1,Math.abs(energy));
 const at=category==='A'?(cells.find(([n])=>Math.abs(n-energy)<=fp)?.[0]??energy):energy;
 let c;
 try{c=core.lookup(variant,name,{[axis]:at},{trace:true});}
 catch(e){
  if(!(e instanceof RangeError))throw e;
  const absent=e.message==='NO_TABLE';
  const why=absent?'Matching cooling table values are not loaded.':
   e.message==='WITHHELD'?'A required source cell has not been verified.':
   category==='A'&&at>source.no_special_energy_max&&at<10?'The no-special-procedure range ends at 8 and the first numeric column is 10. No numeric result is printed in this gap.':
   category==='A'&&at>18&&at<source.caution_energy[0]?'The last numeric column is 18 and Caution begins at 18.5. No result is printed in this gap.':
   at>source.caution_energy[1]&&at<source.fuse_energy_min?'The printed Caution and Fuse Plug Melt ranges do not cover this precision. No boundary or time was inferred.':
   'No verified numeric columns bracket this value. No result was extrapolated.';
  const energyBounds=category!=='A'||absent?null:
   at>source.no_special_energy_max&&at<10?['NO_SPECIAL_PROCEDURE_TABLE',10]:
   at>18&&at<source.caution_energy[0]?[18,'CAUTION']:
   at>source.caution_energy[1]&&at<source.fuse_energy_min?['CAUTION','FUSE_PLUG_MELT_ZONE']:null;
  return {...common,status:absent?'COOLING_SOURCE_NOT_AVAILABLE':'NO_PRINTED_VALUE',cooling_explanation:why,
   ...(energyBounds?{source_stops:[{name:'brake_cooling_a',page:source.pdf_page,energyBounds,title:'No numeric value printed between these columns'}]}:{})};
 }
 const result={...common,cooling_trace:c.lookup_trace};
 if(!c.interpolated)return {...result,status:'PRINTED_CELL',...c.values};
 // An explicit educational view only between adjacent numbered A columns.
 // Do not interpolate a status/boundary, a Category B value, or a BTI reading.
 const n=c.lookup_trace.node;
 const bracket=category==='A'&&at>10&&at<18&&n.kind==='between'&&n.hi-n.lo===2&&
  [n.lower,n.upper].every(x=>x.kind==='cell'&&x.page===source.pdf_page&&
   ['ground_min','inflight_gear_down_min'].every(k=>Number.isFinite(x.values[c.lookup_trace.fields.indexOf(k)])));
 if(method==='training'&&bracket){
  const keep=c.lookup_trace.fields.map((k,i)=>[k,i]).filter(([k])=>k==='ground_min'||k==='inflight_gear_down_min');
  const prune=t=>({...t,values:keep.map(([,i])=>t.values[i]),...(t.kind==='between'?{lower:prune(t.lower),upper:prune(t.upper)}:{})});
  return {...result,status:'TRAINING_INTERPOLATION',ground_min:c.values.ground_min,inflight_gear_down_min:c.values.inflight_gear_down_min,cooling_trace:{...c.lookup_trace,fields:keep.map(([k])=>k),node:prune(n)}};
 }
 return {...result,status:'NO_EXACT_PRINTED_COOLING_CELL',
  cooling_explanation:bracket?'Total brake energy falls between two published numeric columns. Neither is the exact result for this entry.':'No verified exact cell for this entry.',
  ...(bracket?{cooling_training_available:true,cooling_columns:[n.lower,n.upper].map(x=>({
   input:x.coords[axis],ground_min:x.values[c.lookup_trace.fields.indexOf('ground_min')],
   inflight_gear_down_min:x.values[c.lookup_trace.fields.indexOf('inflight_gear_down_min')]
  }))}:{})};
}

/** Strict printed-cell Category A lookup from the brake temperature indicator.
 * The QRH overlaps at 6.3; for 300/20K only, training treats the boundary as Caution. */
export function readCoolingBTI(tables,zones,variant,bti){
 if(!Number.isFinite(bti)||bti<0)throw new RangeError('INVALID_BRAKE_TEMPERATURE_INDICATOR');
 const z=zones[variant+'/A'],table=tables[variant+'/brake_cooling_a'];
 if(!z||!table)return {status:'COOLING_SOURCE_NOT_AVAILABLE',bti,cooling_explanation:'No matching Category A BTI table is loaded for this aircraft and engine.'};
 const pages=[z.pdf_page],base={bti,pages,cooling_source:{...z,category:'A'},simulation_only:true};
 if(bti<=z.no_special_bti_max)return {...base,status:'NO_SPECIAL_PROCEDURE_TABLE',
  cooling_decision:zoneDecision(base,'NO_SPECIAL_PROCEDURE_TABLE','bti',bti),cooling_explanation:'The published range requires no special procedure; no cooling time is printed.',source_stops:[{name:'brake_cooling_bti_a',page:z.pdf_page,btiStatus:'NO_SPECIAL_PROCEDURE_TABLE',title:'No special procedure range'}]};
 const [lo,hi]=z.caution_bti;
 if(bti>=lo&&bti<=hi&&bti>=z.fuse_bti_min){
  const source_stops=[{name:'brake_cooling_bti_a',page:z.pdf_page,btiBoundary:true,title:'BTI '+bti+' is printed in both zones'}];
  const printed_zone_matches=['CAUTION','FUSE_PLUG_MELT_ZONE'];
  // Calculator policy for this simulator/variant, not a QRH precedence claim.
  if(variant==='737-300@20000'&&z.pdf_page===618)return zoneResult({...base,
    decision_basis:'SIMULATOR_CAUTION_AT_BTI_BOUNDARY',printed_zone_matches,
    source_stops:source_stops.map(s=>({...s,selectedZone:'CAUTION'}))},variant,'CAUTION','bti',bti);
  const overlap={...base,possible_statuses:printed_zone_matches,printed_zone_matches};
  return {...overlap,status:'AMBIGUOUS_PRINTED_BTI_BOUNDARY',
   cooling_decision:zoneDecision(overlap,null,'bti',bti),source_stops};
 }
 if(bti>=z.fuse_bti_min)return zoneResult({...base,source_stops:[{name:'brake_cooling_bti_a',page:z.pdf_page,btiStatus:'FUSE_PLUG_MELT_ZONE',title:'Fuse plug melt range'}]},variant,'FUSE_PLUG_MELT_ZONE','bti',bti);
 if(bti>=lo&&bti<=hi)return zoneResult({...base,source_stops:[{name:'brake_cooling_bti_a',page:z.pdf_page,btiStatus:'CAUTION',title:'Caution range'}]},variant,'CAUTION','bti',bti);
 const row=table.records.find(r=>r[3]===bti);
 if(!row){
  const list=table.records.filter(r=>r[4]===z.pdf_page&&[r[1],r[2],r[3]].every(Number.isFinite)).sort((a,b)=>a[3]-b[3]);
  const index=list.findIndex(r=>r[3]>bti),bracket=index>0?[list[index-1],list[index]]:null;
  const btiBounds=bracket?bracket.map(r=>r[3]):bti>z.no_special_bti_max&&bti<2.8?['NO_SPECIAL_PROCEDURE_TABLE',2.8]:
   bti>4.8&&bti<lo?[4.8,'CAUTION']:null;
  return {...base,status:'NO_EXACT_PRINTED_COOLING_CELL',
   cooling_explanation:bracket?'This BTI reading falls between two published numeric columns. No BTI interpolation was performed.':'This BTI reading matches neither a numeric column nor a published zone.',
   ...(btiBounds?{source_stops:[{name:'brake_cooling_bti_a',page:z.pdf_page,btiBounds,title:'No exact result printed for this BTI'}]}:{}),
   ...(bracket?{cooling_columns:bracket.map(r=>({input:r[3],ground_min:r[1],inflight_gear_down_min:r[2]}))}:{})};
 }
 const [matching_energy_column,ground_min,inflight_gear_down_min]=row;
 const values={ground_min,inflight_gear_down_min};
 return {...base,...values,status:'PRINTED_CELL',
   matching_energy_column,lookup_trace:{name:'brake_cooling_bti_a',axes:['bti'],fields:Object.keys(values),node:{kind:'cell',page:z.pdf_page,coords:{bti},values:Object.values(values)}}};
}
