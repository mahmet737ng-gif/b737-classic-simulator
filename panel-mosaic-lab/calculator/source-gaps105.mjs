/** Identify the unpublished 20K LRC chart area without fabricating an altitude. */
export function sourceGap20(variant,op,input,error){
 if(variant!=='737-300@20000'||!(error instanceof RangeError))return null;
 if(!['oeiCapability','raw:oei_lrc_capability'].includes(op)||
    error.message!=='OUT_OF_RANGE:isa_delta_c'||!(input.mass_kg>62000&&input.mass_kg<=64000&&input.isa_delta_c>15&&input.isa_delta_c<=20))return null;
 const page=626,title='Outside published QRH range';
 const text='The QRH leaves the 64,000 kg / ISA +20°C cell blank. No altitude or anti-ice adjusted result is available.';
 return {variant,simulation_only:true,status:'OUTSIDE_PUBLISHED_QRH_RANGE',pages:[page],
  source_stops:[{name:'chart',page,title,text,blankLrcCell:true}],
  calculation_steps:[{title,lines:[text]}]};
}
