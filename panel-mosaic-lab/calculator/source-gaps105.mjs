/** Source-specific diagnostics, for simulator proof. Never calculate from an
 * unreadable, anomalous, inapplicable or blank cell. */
const v20='737-300@20000';
export function sourceGap20(variant,op,input,error){
 if(variant!==v20||!(error instanceof RangeError))return null;
 let page,title,text;
 if(op==='n1:MCT_OEI'&&error.message==='WITHHELD'){
  page=622;title='Engine-out N1 source anomaly';
  text='The lookup reaches a withheld source value at 18,000 ft, 240 KIAS, TAT −30°C. Both the project QRH and another applicable edition print the anomalous entry. Do not interpolate through it.';
 }else if(op==='oeiCapability'&&error.message==='OUT_OF_RANGE:isa_delta_c'&&input.mass_kg>62000&&input.mass_kg<=64000&&input.isa_delta_c>15&&input.isa_delta_c<=20){
  page=626;title='LRC altitude capability cell is blank';
  text='The 64,000 kg / ISA +20°C cell is blank in this QRH, so no altitude or anti-ice adjusted result can be calculated from it.';
 }else return null;
 return {variant,simulation_only:true,status:'QRH_SOURCE_GAP',pages:[page],
  source_stops:[{name:'chart',page,title,text}],
  calculation_steps:[{title,lines:[text]}]};
}
