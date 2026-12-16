/* Presentation only: reconstruct the provenance of the completed calculator result,
   never derive a different answer or invent a position on a QRH chart. */
const fmt=new Intl.NumberFormat('en-US',{maximumSignificantDigits:9});
export const formatValue=v=>typeof v==='number'?fmt.format(v):v===true?'Yes':v===false?'No':String(v);
export const captions={
 reference:'Reference distance',mass:'Weight',altitude:'Pressure altitude',wind:'Wind',slope:'Runway slope',approach_speed:'Approach speed',temperature:'ISA deviation',reverse:'Reverse thrust',speedbrakes:'Speedbrakes',
 mass_kg:'Weight (kg)',start_kg:'Starting weight (kg)',alt_ft:'Pressure altitude (ft)',corrected_kias:'Corrected brake-on speed (kt)',oat_c:'OAT (°C)',tat_c:'TAT (°C)',isa_delta_c:'ISA deviation (°C)',
 adjusted_million_ft_lb:'Energy per brake (M ft·lb)',reference_million_ft_lb:'Reference energy (M ft·lb)',million_ft_lb:'Energy per brake (M ft·lb)',ground_min:'Ground cooling time (min)',inflight_min:'In-flight cooling time (min)',inflight_gear_down_min:'In-flight, gear down (min)',n1_pct:'N1 (%)',delta_n1_pct:'N1 correction (points)',distance_ft:'Landing distance (ft)',time_min:'Time (min)',cg_mac_pct:'CG (% MAC)',air_nm:'Air distance (NM)',flaps:'Flaps',kg:'Weight (kg)',trim_units:'Trim (units)'
};
export const caption=k=>captions[k]??k.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const f=formatValue;
const val=n=>n.kind==='bin'?val(n.child):n.values;

export function traceEquations(trace){
 const steps=[];
 const fields=trace.fields;
 function walk(n){
  if(n.kind==='cell')return;
  if(n.kind==='bin'){
   steps.push({title:'Select the published band',lines:[caption(n.axis)+': '+f(n.input)+' → '+f(n.x)]});walk(n.child);return;
  }
  walk(n.lower);walk(n.upper);
  const a=val(n.lower),b=val(n.upper);
  steps.push({title:'Interpolate by '+caption(n.axis),lines:fields.map((key,i)=>
   caption(key)+': '+f(a[i])+' + (('+f(n.x)+' − '+f(n.lo)+') ÷ ('+f(n.hi)+' − '+f(n.lo)+')) × ('+f(b[i])+' − '+f(a[i])+') = '+f(n.values[i]))});
 }
 if(trace?.node&&Array.isArray(fields))walk(trace.node);
 return steps;
}
export function lookupLeadin(trace, page){
 if(!trace?.node)return '';
 const picked=[];
 function walk(n){
  if(n.kind==='cell'){if(n.page===page)picked.push(n);return}
  if(n.kind==='bin'){walk(n.child);return}
  walk(n.lower);walk(n.upper);
 }
 walk(trace.node);
 if(!picked.length)return '';
 const axes=trace.axes??Object.keys(picked[0].coords);
 return axes.map(axis=>{
  const vals=[...new Set(picked.map(c=>c.coords[axis]))].filter(v=>v!=null);
  return vals.length?caption(axis)+': '+vals.map(f).join(' / '):null;
 }).filter(Boolean).join('  ·  ');
}
export function signedSum(values){
 return values.map((v,i)=>!i?f(v):v<0?'− '+f(-v):'+ '+f(v)).join(' ');
}
export function landingOperands(row,x){
 const signed=(v,p,n)=>v>=0?p:n, d=x.mass_kg-row.ref_mass_kg;
 return {
 reference:'Published for '+f(row.ref_mass_kg)+' kg',
 mass:'|'+f(d)+'| ÷ '+f(row.weight_step_kg)+' × '+f(signed(d,row.heavier,row.lighter)),
 altitude:f(x.alt_ft)+' ÷ 1,000 × '+f(row.alt),
 wind:'|'+f(x.headwind_kt)+'| ÷ 10 × '+f(signed(x.headwind_kt,row.head,row.tail)),
 slope:'|'+f(x.downhill_pct)+'| × '+f(signed(x.downhill_pct,row.downhill,row.uphill)),
 approach_speed:f(x.above_chart_speed_kt)+' ÷ '+f(row.speed_step_kt)+' × '+f(row.speed),
 temperature:'|'+f(x.isa_delta_c)+'| ÷ 10 × '+f(signed(x.isa_delta_c,row.warmer,row.colder)),
 reverse:f(x.reversers)+' operative',
 speedbrakes:'Published speedbrake correction',
 };
}

export function brakeEnergyStep(d,inputs){
 return {
 title:'Carry adjusted energy into the cooling table',
 lines:[
  'Taxi: '+f(inputs.taxi_miles)+' mi × 1 M ft·lb/mi = '+f(d.taxi_million_ft_lb)+' M ft·lb',
  'Adjusted + taxi + residual: '+signedSum([d.adjusted_million_ft_lb,d.taxi_million_ft_lb,d.residual_million_ft_lb])+' = '+f(d.total_million_ft_lb)+' M ft·lb per brake'
 ]
 };
}
