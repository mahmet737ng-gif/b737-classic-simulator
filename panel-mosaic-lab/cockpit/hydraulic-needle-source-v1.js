/* Indication-only projection of the existing ATA29 training model. It is
 * not an aircraft sensor packet or an authority for steering, brakes or FCC.
 * A = ENG 1 / ELEC 2; B = ENG 2 / ELEC 1. The accumulator is a distinct
 * indication and stays unavailable until a training charge is established. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root?.document)api.mount(root);
})(typeof window==='undefined'?null:window,function(){
 'use strict';
 const KEYS={A:'eng.hyd_pressure.a',B:'eng.hyd_pressure.b',BRAKE:'fo.hyd_brake_pressure'};
 const PUMPS={'hyd-eng-1':'A','hyd-eng-2':'B','hyd-elec-2':'A','hyd-elec-1':'B'};
 const EMPTY=Object.freeze({A:null,B:null,BRAKE:null});
 const n=v=>Number.isFinite(v)&&v>=0?v:null;
 function create(core){
  let state=core.loadPreset('cold'),snapshot=EMPTY,brakeKnown=false,held=false;
  function step(input,dt){
   const {labOutput,pumps={},edp={},switches={},fire={},labFaults=[]}=input||{};
   if(labOutput){
    snapshot=Object.fromEntries(Object.entries(KEYS).map(([id,k])=>[id,n(labOutput.indications?.[k])]));
    return snapshot;
   }
   const power={A:null,B:null};
   for(const [id,bank] of Object.entries(PUMPS)){
    const sw=switches[id];
    let running=typeof pumps[id]==='boolean'?pumps[id]:null;
    if(id.startsWith('hyd-eng')){
     const x=n(edp[bank]);
     running=fire[bank]===true||x===0?false:fire[bank]===false&&x>=3000?true:null;
    }
    const supply=sw==='OFF'||running===false?false:sw==='ON'&&running===true?true:null;
    (power[bank]??=[]).push(supply);
    state.switches[id]=supply===true?'ON':'OFF';
   }
   state.env.eng1=state.env.eng2=state.env.ac1=state.env.ac2=true;
   state.faults=labFaults.filter(id=>!!core.getFault(id));
   // Qualify a bank only when both feeds are resolved, or a full feed is
   // independently verified. Do not advance it through guessed pressure.
   const known=Object.fromEntries(Object.entries(power).map(([k,p])=>[k,p.includes(true)||!p.includes(null)]));
   const previous=state,elapsed=Math.max(0,Math.min(.5,dt||0));
   state=core.step(state,elapsed);
   for(const id of ['A','B'])if(!known[id]){
    state.pressure[id]=previous.pressure[id];state.quantity[id]=previous.quantity[id];
   }
   if(!known.B)state.brakeAccumulator=previous.brakeAccumulator;
   if(known.B&&state.pressure.B>2400&&state.brakeAccumulator>=2400)brakeKnown=true;
   if(typeof input?.brakeApplied==='boolean'){
    if(input.brakeApplied&&!held&&brakeKnown&&known.A&&known.B)state=core.command(state,{type:'BRAKE',count:1});
    held=input.brakeApplied;
   }
   const out=core.evaluate(state).indications;
   snapshot={A:known.A?n(out[KEYS.A]):null,B:known.B?n(out[KEYS.B]):null,
    BRAKE:brakeKnown&&known.B?n(out[KEYS.BRAKE]):null};
   return snapshot;
  }
  function applyBrake(count){
   if(!Number.isInteger(count)||count<1||count>12)throw Error('Invalid brake press count');
   if(!brakeKnown||snapshot.A===null||snapshot.B===null)return null;
   state=core.command(state,{type:'BRAKE',count});
   snapshot={...snapshot,BRAKE:n(core.evaluate(state).indications[KEYS.BRAKE])};
   return snapshot.BRAKE;
  }
  return {step,applyBrake,get:()=>({...snapshot})};
 }
 function observations(win){
  const doc=win.document,owner=win.B737ISNCockpitV1,pack=owner?.getState?.();
  const live=owner?.getECUState?.(),lab=win.B737HydraulicLabV1;
  if(doc.getElementById('hydraulicLiveLabV1')?.open===true)return {labOutput:lab?.getOutput?.()};
  let switches;
  try{switches=doc.getElementById('overheadFrame')?.contentWindow?.B737OverheadToggles?.getState?.();}catch{}
  const fire=win.B737UnifiedFireLights?.getState?.()?.handles;
  const brake=win.B737AutobrakeUnified?.getState?.()?.inputs;
  return {switches,edp:{A:live?.engines?.engine1?.hydraulic?.engineDrivenPressurePsi,
   B:live?.engines?.engine2?.hydraulic?.engineDrivenPressurePsi},
   fire:{A:fire?.ENG1?.pulled,B:fire?.ENG2?.pulled},
   pumps:{'hyd-elec-2':pack?.state?.pumps?.['hyd.electricPumpA']?.operating,
    'hyd-elec-1':pack?.state?.pumps?.['hyd.electricPumpB']?.operating},
   labFaults:lab?.getOutput?.()?.faults||[],brakeApplied:brake?.manualBrakesApplied};
 }
 function mount(win){
  let projection,last=win.performance.now(),output=EMPTY;
  function publish(next){
   const changed=Object.keys(KEYS).some(id=>output[id]!==next[id]);
   output=next;
   if(changed)win.dispatchEvent(new win.CustomEvent('b737:hydraulic-needle-projection',{detail:{...output}}));
  }
  function update(){
   const core=win.B737ClassicHydraulicLabCoreV1;
   const now=win.performance.now(),dt=(now-last)/1000;last=now;
   if(!core)return output;
   projection??=create(core);
   publish(projection.step(observations(win),dt));
   win.B737EISNeedlesV1?.refreshHydraulics?.();
   win.B737BrakePressureGaugeMainV1?.update?.();
   return output;
  }
  win.B737HydraulicNeedleSourceV1=Object.freeze({get:()=>({...output}),update,
   applyBrake:count=>{
    if(win.document.getElementById('hydraulicLiveLabV1')?.open===true){
     win.B737HydraulicLabV1?.command?.({type:'BRAKE',count});return update().BRAKE;
    }
    const p=projection?.applyBrake(count)??null;
    publish(projection?.get()??EMPTY);return p;
   }});
  win.setInterval(update,250);
  win.addEventListener('b737:cockpit-mounted',update);
  return win.B737HydraulicNeedleSourceV1;
 }
 return {create,mount,observations};
});
