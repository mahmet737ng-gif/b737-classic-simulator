/** Select a printed QRH weight band for the applicable variant only. */
export function maneuverLookup(core,variant,{flaps,mass_kg,rsep}){
 if(![0,1,5,10,15,25,30,40].includes(flaps)||!Number.isFinite(mass_kg)||mass_kg<=0||typeof rsep!=='boolean')throw new RangeError('MANEUVER_INPUT');
 const prefix=mass_kg<=53070?'le53070':mass_kg<=62823?'gt53070_le62823':'gt62823';
 const band=mass_kg<=53070?'At or below 53,070 kg':mass_kg<=62823?'Above 53,070 through 62,823 kg':'Above 62,823 kg';
 // A missing model-specific maneuver table must fail even when a separate VREF exists.
 const ref=core.lookup(variant,'maneuver_f'+(flaps>=30?'0':flaps)+'_'+prefix,{},{trace:true});
 const v=flaps>=30?core.lookup(variant,'vref_f'+flaps,{mass_kg},{trace:true}):null;
 // The maneuver source is visual evidence, not a second numeric result.
 const referral=v?{name:'maneuver_vref_referral',flaps,fields:[],axes:[],
    node:{kind:'cell',page:ref.pages[0],coords:{},values:[]}}:null;
 return {variant,flaps,kias:v?v.values.kias:ref.values[rsep?'rsep_kt':'no_rsep_kt'],selection:v?'VREF'+flaps:band,
  pages:v?[...new Set([...v.pages,...ref.pages])]:ref.pages,
  proof_tables:v?[referral,v.lookup_trace]:[{...ref.lookup_trace,rsep}],interpolated:!!v?.interpolated,simulation_only:true,limits_checked:false};
}
