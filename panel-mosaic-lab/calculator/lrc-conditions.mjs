/** Simulator-only combinations explicitly specified in QRH Rev.06 (no inferred inputs). */
const notes={
 '737-500@18500':419,'737-300W@20000':463,'737-500@20000':593,
 '737-300@20000':639,'737-300@22000':693,'737-300W@22000':751,'737-500W@18500':809,
};
const proof=(r,v)=>({
 pages:r.pages,method_pdf_page:notes[v],
 proof_tables:[r.lookup_trace],
 simulation_only:true,approved:false,limits_checked:false,interpolated:r.interpolated
});
export function oeiLrcCapability(core,v,{mass_kg,isa_delta_c,anti_ice}){
 if(!Object.hasOwn(notes,v)||!['off','engine','engine_wing'].includes(anti_ice))throw new RangeError('LRC_INPUT');
 const r=core.lookup(v,'oei_lrc_capability',{mass_kg,isa_delta_c},{trace:true});
 const {alt_ft,engine_ai_penalty_ft,engine_wing_ai_penalty_ft}=r.values;
 const penaltyField=anti_ice==='engine'?'engine_ai_penalty_ft':anti_ice==='engine_wing'?'engine_wing_ai_penalty_ft':null;
 const penalty_ft=anti_ice==='engine'?engine_ai_penalty_ft:anti_ice==='engine_wing'?engine_wing_ai_penalty_ft:0;
 const capability_ft=alt_ft-penalty_ft;
 return {variant:v,...proof(r,v),values:{capability_ft,base_capability_ft:alt_ft,anti_ice_penalty_ft:penalty_ft},
  calculation_steps:[{title:'Apply the printed anti-ice altitude penalty',lines:[alt_ft+' − '+penalty_ft+' = '+capability_ft+' ft · QRH PDF '+notes[v]]}],
  method_trace:{name:'oei_lrc_anti_ice',page:r.pages[0],method_page:notes[v],anti_ice,lookup_field:penaltyField,base_alt_ft:alt_ft,penalty_ft,capability_ft},
  below_sea_level:capability_ft<0,anti_ice};
}
export function oeiLrcControl(core,v,{mass_kg,alt_ft,apu_allowance}){
 if(!Object.hasOwn(notes,v)||typeof apu_allowance!=='boolean')throw new RangeError('LRC_INPUT');
 const r=core.lookup(v,'oei_lrc',{mass_kg,alt_ft},{trace:true});
 const apu_allowance_kg_h=apu_allowance?90:0;
 const cruise_fuel_flow_kg_h=r.values.ff_kg_h_eng+apu_allowance_kg_h;
 return {variant:v,...proof(r,v),values:{...r.values,apu_allowance_kg_h,cruise_fuel_flow_kg_h},
  method_trace:{name:'oei_lrc_apu_allowance',page:notes[v],apu_allowance,published_kg_h:90,applied_kg_h:apu_allowance_kg_h,
   engine_kg_h:r.values.ff_kg_h_eng,total_kg_h:cruise_fuel_flow_kg_h},
  calculation_steps:[{title:'Apply the published APU fuel allowance',lines:[r.values.ff_kg_h_eng+' + '+apu_allowance_kg_h+' = '+cruise_fuel_flow_kg_h+' kg/h · QRH PDF '+notes[v]]}],apu_allowance};
}
