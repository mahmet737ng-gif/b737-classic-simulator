/** QRH Rev.06, simulator only. Carry each full-precision result to the next
 * stage. BTI is a readout/alternate entry, not a brake-energy correction. */
import {brakeInputs} from './qrh-completion.mjs?v=104';
import {readCooling} from './brake-cooling.mjs?v=110';
const review20='737-300@20000';
export const brakeReverseOptions=[['two','Two engine detent reverse'],['none','No reverse'],['one','One reverser (no published row)']];
export const brakeEventOptions=(v,reverse)=>{
 const all=[['rto','Rejected takeoff / Max manual'],['manual','Landing · Max manual'],['max_auto','Landing · Max auto'],['ab3','Landing · Autobrake 3'],['ab2','Landing · Autobrake 2'],['ab1','Landing · Autobrake 1']];
 return v===review20&&reverse==='two'?all.slice(2):all;
};
const chartError=e=>e instanceof RangeError&&/^(NO_TABLE|OUT_OF_RANGE|WITHHELD|GAP|EXACT_AXIS_ONLY)/.test(e.message);
const note=(title,lines)=>({title,lines});
export function calculateBrakeChain(core,audit,zones,v,x){
 const {reverse,event,taxi_miles,residual_million_ft_lb,cooling_method,category='A'}=x;
 if(!['none','one','two'].includes(reverse)||!['rto','manual','max_auto','ab3','ab2','ab1'].includes(event)||
   !['printed','training'].includes(cooling_method)||category!=='A'||
   ![taxi_miles,residual_million_ft_lb].every(n=>Number.isFinite(n)&&n>=0))throw new RangeError('INVALID_BRAKE_CONFIGURATION');
 const {tableInput,step}=brakeInputs(x);
 const cooling_source=zones[v+'/'+category],common={proof_entry_step:step,category,reverse,event,simulation_only:true,quick_turnaround_checked:false};
 let r;
 try{r=core.lookup(v,'brake_reference',tableInput,{trace:true})}
 catch(e){
  if(v!==review20||!chartError(e))throw e;
  const suspect=e.message==='WITHHELD';
  return {...common,status:'NO_VERIFIED_REFERENCE_ENERGY',pages:[617],
   source_stops:[{name:'brake_reference',page:617,title:'Reference energy unavailable',...(suspect&&tableInput.mass_kg===60000&&tableInput.oat_c===40&&tableInput.corrected_kias===140&&tableInput.alt_ft===0?{coords:tableInput}:{} )}],
   calculation_steps:[note('Stopped at the reference table',[suspect?'The selected range touches a suspect printed cell. No replacement assumed.':'No reference energy in the printed range at this combination.','No adjusted energy, BTI or cooling time calculated.'])]};
 }
 const reference_million_ft_lb=r.values.million_ft_lb;
 const kind='brake_'+reverse+'_'+event;
 let a;
 try{a=core.lookup(v,kind,{reference_million_ft_lb},{trace:true})}
 catch(e){
  if(!chartError(e))throw e;
  const notPrinted=reverse==='one'||(reverse==='two'&&v===review20&&['rto','manual'].includes(event));
  const why=notPrinted?'The source has no row for this reverse/braking combination.':e.message==='WITHHELD'?'This lookup touches a suspect printed adjustment cell.':'The reference energy falls outside the published adjustment grid.';
  const page=v===review20?618:null;
  return {...common,reference_million_ft_lb,status:'NO_PUBLISHED_REVERSE_EVENT_ADJUSTMENT',
   pages:[...new Set([...r.pages,...(page?[page]:[])])],proof_tables:[r.lookup_trace],
   source_stops:page?[{name:reverse==='two'?'brake_two_review':'brake_none_review',page,title:'Adjustment table · '+why}]:[],
   calculation_steps:[note('Stopped before adjusted energy',[why,'Reference energy is retained. No adjusted energy, BTI or cooling time calculated.'])]};
 }
 const t=audit.taxiResidual(v,{adjusted_million_ft_lb:a.values.adjusted_million_ft_lb,taxi_miles,residual_million_ft_lb});
 const cooling=readCooling(core,zones,v,category,t.total_million_ft_lb,cooling_method);
 return {...t,...common,reference_million_ft_lb,...cooling,
  proof_tables:[r.lookup_trace,a.lookup_trace],
  pages:[...new Set([...r.pages,...a.pages,...t.pages,...(cooling_source?[cooling_source.pdf_page]:[])])]};
}
