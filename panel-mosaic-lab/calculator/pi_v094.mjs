// Source-only QRH printed chart components. Offline simulator use, not operational.
import {createLanding090} from './landing090.mjs';
import {createReviewed090} from './pi_review090.mjs?v=097';
const approvedQuality=new Set(['visual_source_reread_v092','visual_source_reread_v093','visual_source_reread_v094','native_source_reread_v090']);
export function landingGroup(condition){
 const c=condition.toLowerCase();
 if(c.startsWith('normal_f'))return 'normal';
 if(/all.flaps.up|all_up/.test(c))return 'all_flaps_up';
 if(/anti.?skid/.test(c))return 'antiskid_inop';
 if(/manual.reversion/.test(c))return 'manual_reversion';
 if(/loss of system a|^hyd_?a_/.test(c))return 'hyd_a';
 if(/loss of system b|^hyd_?b_/.test(c))return 'hyd_b';
 if(/jammed/.test(c))return 'jammed';
 if(/stabilizer.trim|^stab_/.test(c))return 'stabilizer_trim';
 if(/leading.edge.flaps.transit|^le_/.test(c))return 'le_transit';
 if(/one.engine.inoperative|engine_inop|^oei_/.test(c))return 'engine_inop';
 if(/trailing.edge.flap.asymmetry|^(te_)?asym_/.test(c))return 'te_asym';
 if(/trailing.edge.flap.disagree|^(te_)?disagree_/.test(c))return 'te_disagree';
 if(/trailing.edge.flaps.up|^te_(flaps_up|up)/.test(c))return 'te_flaps_up';
 throw new RangeError('UNKNOWN_LANDING_GROUP:'+condition);
}
export function createPerformance094(base,landing,review,drift,{trainingOnly=false,trace=false}={}){
 if(trainingOnly!==true)throw new RangeError('TRAINING_ONLY_OPT_IN_REQUIRED');
 const api=createLanding090(base,landing,{allowProvisional:true});
 // No optional source decimal repair or estimated substitution.
 const flight=createReviewed090(base,review,drift,{allowProvisional:true,normalizePrintedTime:true,normalizePrintedDecimal:false,trace});
 const checkedId=new Map(landing.rows.map(r=>[r.id,r]));
 const checked=r=>approvedQuality.has(r.quality);
 return {
  normalLandingRows:(filter={})=>api.list(filter).filter(r=>r.condition.startsWith('normal_f')&&checked(r)),
  reviewedLandingRows:(filter={})=>{
   const {group,...rest}=filter;
   return api.list(rest).filter(r=>checked(r)&&(!group||landingGroup(r.condition)===group)).map(r=>({...r,group:landingGroup(r.condition)}));
  },
  landing:(id,x)=>{
   const r=checkedId.get(id);
   if(!r||!checked(r))throw new RangeError('SOURCE_REREAD_REQUIRED');
   return {...api.calculate(id,x),group:landingGroup(r.condition),source_reread:true,operational_use:false,printed_chart_component_only:true};
  },
  // All unprinted corrections are rejected by landing090; blocked modes listed separately.
  blockedLanding:()=>api.blocked(),
  driftTime:(v,x)=>({...flight.driftTime(v,x),operational_use:false}),
  n1:flight.n1
 };
}
