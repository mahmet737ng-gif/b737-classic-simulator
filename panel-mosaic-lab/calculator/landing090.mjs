// Standalone QRH chart calculation, offline simulator training only.
const check=(x,s)=>{if(!x)throw new RangeError(s)};
const tag={simulation_only:true,approved:false,independent_human_review:false,limits_checked:false};
const pair=(n,p,m)=>Math.abs(n)*(n>=0?p:m);
export function createLanding090(base,data,{allowProvisional=false}={}){
 check(allowProvisional===true,'TRAINING_REVIEW_OPT_IN_REQUIRED');
 check(data.meta.source_sha256===base.meta.sources.QRH.sha256,'SOURCE_MISMATCH');
 const index=new Map(data.rows.map(r=>[r.id,r]));check(index.size===data.rows.length,'DUPLICATE');
 const list=filter=>data.rows.filter(r=>Object.entries(filter??{}).every(([k,v])=>r[k]===v)).map(r=>({id:r.id,variant:r.variant,pdf_page:r.pdf_page,surface:r.surface,condition:r.condition,braking:r.braking,vref:r.vref,chart_type:r.chart_type,quality:r.quality}));
 function calculate(id,x,{trace=false}={}){
  const r=index.get(id);check(r,'NO_PRINTED_LANDING_ROW');check(x&&typeof x==='object','INPUT');
  const keys=['mass_kg','alt_ft','headwind_kt','downhill_pct','above_chart_speed_kt'];
  if(r.chart_type==='detailed')keys.push('isa_delta_c','reversers');if(r.condition.startsWith('normal_f'))keys.push('manual_speedbrakes');
  check(Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),'INPUT_KEYS_OR_UNSUPPORTED_CORRECTION');
  check(keys.filter(k=>k!=='manual_speedbrakes').every(k=>Number.isFinite(x[k])),'NONFINITE');
  check(x.mass_kg>0&&x.alt_ft>=0&&x.above_chart_speed_kt>=0,'INPUT_RANGE');
  const terms={reference:r.ref_ft,mass:pair((x.mass_kg-r.ref_mass_kg)/r.weight_step_kg,r.heavier,r.lighter),altitude:r.alt*x.alt_ft/1000,wind:pair(x.headwind_kt/10,r.head,r.tail),slope:pair(x.downhill_pct,r.downhill,r.uphill),approach_speed:r.speed*x.above_chart_speed_kt/r.speed_step_kt};
  if(r.chart_type==='detailed'){
   check([0,1,2].includes(x.reversers)&&(!r.engine_out||x.reversers<=1),'REVERSE_CONFIG');
   terms.temperature=pair(x.isa_delta_c/10,r.warmer,r.colder);terms.reverse=[r.no_rev,r.one_rev,0][x.reversers];
  }
  if(r.condition.startsWith('normal_f')){
   check(typeof x.manual_speedbrakes==='boolean','SPEEDBRAKES');
   if(x.manual_speedbrakes&&r.braking==='max_manual'){check(Number.isFinite(r.manual_speedbrake_add_ft),'NO_PRINTED_SPEEDBRAKE_CORRECTION');terms.speedbrakes=r.manual_speedbrake_add_ft;}
   else if(x.manual_speedbrakes){check(r.auto_manual_speedbrake_published,'AUTOBRAKE_MANUAL_SPEEDBRAKE_NOT_SPECIFIED');terms.speedbrakes=0;}
  }
  const distance_ft=Object.values(terms).reduce((a,b)=>a+b,0);check(Number.isFinite(distance_ft)&&distance_ft>0,'INVALID_DISTANCE');
  const landing_trace=trace?landingTrace(r,x,terms,distance_ft):null;
  return {...tag,...(landing_trace?{landing_trace}:{}),id,variant:r.variant,pdf_page:r.pdf_page,surface:r.surface,condition:r.condition,braking:r.braking,vref:r.vref,chart_type:r.chart_type,published_distance_basis:r.published_distance_basis,unfactored:r.published_distance_basis==='actual_unfactored',additional_factor_applied:false,terms_ft:terms,distance_ft,distance_m:distance_ft*.3048,quality:r.quality,unprinted_corrections:r.chart_type==='compact'?['temperature','reverse','autobrake','speedbrake']:[]};
 }
 return {list,calculate,blocked:()=>structuredClone(data.blocked)};
}

// A coefficient or source note is not itself a computed distance. Retain the
// exact printed selector and the applied terms for UI and independent review.
function landingTrace(r,x,terms,distance_ft){
 const from=(key,kind,column,sourceField,entry,divisor,more={})=>({
  key,kind,column,source_field:sourceField,coefficient_ft:sourceField?r[sourceField]:null,
  ...entry,...(divisor?{divisor}:{}),applied_ft:terms[key],...more
 });
 const signed=(key,input,value,divisor,positive,negative,more)=>from(key,'table_cell',key,value>=0?positive:negative,
  {input,value},divisor,more);
 const delta=x.mass_kg-r.ref_mass_kg;
 const entries=[
  from('reference','table_cell','reference','ref_ft',{input:'ref_mass_kg',value:r.ref_mass_kg}),
  signed('mass','mass_kg',delta,r.weight_step_kg,'heavier','lighter',{baseline_kg:r.ref_mass_kg,entered_kg:x.mass_kg}),
  from('altitude','table_cell','altitude','alt',{input:'alt_ft',value:x.alt_ft},1000),
  signed('wind','headwind_kt',x.headwind_kt,10,'head','tail'),
  signed('slope','downhill_pct',x.downhill_pct,1,'downhill','uphill'),
  from('approach_speed','table_cell','approach_speed','speed',{input:'above_chart_speed_kt',value:x.above_chart_speed_kt},r.speed_step_kt),
 ];
 if(Object.hasOwn(terms,'temperature'))entries.push(signed('temperature','isa_delta_c',x.isa_delta_c,10,'warmer','colder'));
 if(Object.hasOwn(terms,'reverse')){
  const col=x.reversers===0?'none':x.reversers===1?'one':null;
  entries.push(from('reverse',col?'table_cell':'baseline',col,col==='none'?'no_rev':col==='one'?'one_rev':null,
   {input:'reversers',value:x.reversers}));
 }
 if(Object.hasOwn(terms,'speedbrakes')){
  const column=r.braking==='max_manual'?'speedbrakes':null;
  entries.push(from('speedbrakes','printed_note',column,column?'manual_speedbrake_add_ft':null,
   {input:'manual_speedbrakes',value:x.manual_speedbrakes},
   undefined,column?{}:{source_note:'auto_manual_speedbrake_published'}));
 }
 return {id:r.id,row_key:r.id.split('/').slice(2).join('/'),page:r.pdf_page,
  selection:{variant:r.variant,surface:r.surface,condition:r.condition,braking:r.braking,vref:r.vref,chart_type:r.chart_type},
  entries,distance_ft,meters_per_foot:0.3048};
}
