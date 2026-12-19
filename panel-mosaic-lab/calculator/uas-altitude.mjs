const scheduleCode = /^uas_(climb|cruise|descent)_(280|M073)$/;
const scheduleName = {280:'280 KIAS',M073:'Mach 0.73'};
const number = new Intl.NumberFormat('en-US',{maximumFractionDigits:4});
const display = x=>number.format(x);
function altitudes(table){
 const i=table?.axes?.indexOf('alt_ft');
 return i>=0?[...new Set(table.records.map(row=>row[i]).filter(Number.isFinite))].sort((a,b)=>a-b):[];
}
export function uasAltitudeEvidence(table,tables){
 const selected=scheduleCode.exec(table?.name??'');
 if(!selected)return null;
 const [,phase,speed]=selected,other=speed==='280'?'M073':'280';
 const evidence=[table,tables[table.variant+'/uas_'+phase+'_'+other]]
  .filter(Boolean).map(t=>({schedule:scheduleName[scheduleCode.exec(t.name)[2]],rows:altitudes(t)}));
 const describe=({schedule,rows})=>schedule+': '+rows.map(display).join(' / ')+' ft';
 return {phase,selected:evidence[0],choices:evidence.map(describe).join(' · ')};
}
export function uasAltitudeError(table,tables,altitude){
 const evidence=uasAltitudeEvidence(table,tables);
 if(!evidence||!Number.isFinite(altitude))return null;
 const {selected,choices}=evidence;
 const bracket=selected.rows.includes(altitude)||selected.rows.some(a=>a<altitude)&&selected.rows.some(a=>a>altitude);
 return bracket?
  'No verified pressure-altitude cells bracket '+display(altitude)+' ft for this weight and '+selected.schedule+'. Blank cells are not interpolated.':
  'No same-speed pressure-altitude bracket for '+display(altitude)+' ft. Printed rows: '+choices+'. Different speed schedules are not combined.';
}
export function withUasAltitudePath(result){
 const trace=result?.lookup_trace;
 if(!scheduleCode.test(trace?.name??''))return result;
 const rows=new Map();
 function visit(n){
  if(!n||n.kind==='cell')return;
  if(n.kind==='bin'){visit(n.child);return;}
  if(n.axis==='alt_ft')rows.set(n.lo+'/'+n.hi, n);
  visit(n.lower);visit(n.upper);
 }
 visit(trace.node);
 if(!rows.size)return result;
 const unique=[...rows.values()];
 const lines=unique.map(({x,lo,hi})=>display(x)+' ft: ('+display(x)+' − '+display(lo)+') ÷ ('+display(hi)+' − '+display(lo)+') = '+display((x-lo)/(hi-lo)));
 return {...result,uas_altitude_interpolation:true,calculation_steps:[...(result.calculation_steps??[]),{title:'Same-speed pressure-altitude interpolation factor',lines}]};
}
