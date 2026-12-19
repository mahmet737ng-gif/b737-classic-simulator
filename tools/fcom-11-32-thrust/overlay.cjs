'use strict';
// FCOM SHI 11.32.2–4: one live N1 reference mode, explicit crew
// selection, and a phase-dependent reference; no additional N1 table.
const engine='engine/performance/performance-engine-v07.js';
const app='cdu-standalone-v6/app.js',cdu='cdu-standalone-v6/engine/cdu-engine.js';
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('11.32 thrust owner mismatch: '+a.slice(0,100));
 return s.replace(a,()=>b);
}
function patchPerformance(s){
 s=once(s," const parseTemp=v=>",` function confirmedPhase(){
  const network=root.B737UnifiedAvionicsNetworkV1;
  const r=network?.getSignalView?.('fmc.computed')??network?.getSignal?.('fmc.computed');
  const f=r?.quality==='VALID'?r.value:null,p=f?.flightPhase;
  return f?.operational===true&&f.failed!==true&&p?.quality==='TRAINING_OBSERVATION'&&p.onGround===false?p.phase:null;
 }
 const parseTemp=v=>`);
 const from="  let mode=request||(toga?.phase==='GA'?'GA':toga?.phase==='TO'&&!toga?.n1SelectedAfterArm?'TO':onGround===true?'TO':ctx.engines===1?'CON':manual&&manual!=='AUTO'?manual:String(f?.phase||'').includes('CRUISE')?'CRZ':onGround===false?'CLB':null);";
 s=once(s,from,`  const phase=onGround===false&&!request?confirmedPhase():null;
  const manualQualified=onGround===false&&!request&&['GA','CON','CLB','CLB-1','CLB-2','CRZ'].includes(manual)&&
   toga?.phase!=='GA'&&!(toga?.phase==='TO'&&!toga?.n1SelectedAfterArm)&&ctx.engines!==1;
  // CRZ depends on the FMC's phase state, not the plant's AIRBORNE label
  // or the MCP altitude window. A level-off during climb is not cruise.
  let mode=request||(toga?.phase==='GA'?'GA':toga?.phase==='TO'&&!toga?.n1SelectedAfterArm?'TO':
   onGround===true?'TO':ctx.engines===1?'CON':manualQualified?manual:phase==='CRUISE'?'CRZ':onGround===false?'CLB':null);`);
 s=once(s,"  if(mode==='CLB')mode=selectedClimb;","  if(mode==='CLB'&&!manualQualified)mode=selectedClimb;");
 s=once(s,"  if(r.status!=='TRAINING_TABLE'||!finite(r.n1Pct))return invalid(r.reason||'N1_TABLE_UNAVAILABLE');",
  "  if(r.status!=='TRAINING_TABLE'||!finite(r.n1Pct))return {...invalid(r.reason||'N1_TABLE_UNAVAILABLE'),selectedReferenceMode:mode};");
 s=once(s,"  return {valid:true,mode:mode==='GA'?'G/A':mode.startsWith('CLB-')?'R-CLB':mode,referencePct:",
  "  return {valid:true,mode:mode==='GA'?'G/A':mode.startsWith('CLB-')?'R-CLB':mode,selectedReferenceMode:mode,referencePct:");
 return s;
}
function patchCdu(s){
 s=once(s,"if(key==='L6'||key==='R6'){perfStore(s,{CLB_DERATE:key==='L6'?'CLB-1':'CLB-2'});return;}",
  "if(key==='L6'||key==='R6'){const mode=key==='L6'?'CLB-1':'CLB-2';perfStore(s,{CLB_DERATE:mode,N1_MANUAL_MODE:mode});return;}");
 return s;
}
function patchApp(s){
 s=once(s," if(state.fmcOnGroundVerified===false&&mode==='CLB')mode=selected.selectedClimb;",
 ` const activeReference=state.fmcOnGroundVerified===false&&state.page==='N1_LIMIT'&&chosen==='AUTO'?engine.coupledLimits?.():null;
 if(state.fmcOnGroundVerified===false&&mode==='CLB')mode=selected.selectedClimb;`);
 s=once(s," const r=mode==='TO'?evaluateTakeoffN1(selected):engine.live(mode,overrides);",
 ` const r=activeReference?(activeReference.valid?
  {...activeReference,n1Pct:activeReference.atLimitPct,status:'TRAINING_TABLE'}:
  {...activeReference,n1Pct:null,status:'UNAVAILABLE'}):
  mode==='TO'?evaluateTakeoffN1(selected):engine.live(mode,overrides);
 if(activeReference?.valid)mode=activeReference.selectedReferenceMode??activeReference.mode;`);
 s=once(s,"  const selected=mode==='CLB'?x.selectedClimb:mode;",
  "  const selected=mode==='CLB'&&core.readValue(state,'N1_MANUAL_MODE')!=='CLB'?x.selectedClimb:mode;");
 return s;
}
function install(bytes){
 for(const [path,change] of [[engine,patchPerformance],[app,patchApp],[cdu,patchCdu]]){
  const before=bytes.get(path);if(!before)throw Error('11.32 owner not found: '+path);
  const after=change(String(before));new Function(after);bytes.set(path,Buffer.from(after));
 }
}
module.exports={install,patchPerformance,patchApp,patchCdu,engine,cdu,app};
