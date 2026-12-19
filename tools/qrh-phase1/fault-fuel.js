/* QRH ATA 28 owner adapters: actual fuel pump and crossfeed valve failure. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root?.document)root.B737QRHFuelFaults=api;})(typeof globalThis==='undefined'?null:globalThis,function(){'use strict';
 const PUMP='qrh06-fuel-pump-low-pressure', XFEED='qrh06-crossfeed-selector-inoperative';
 const FORWARD='fuel.main1FwdPump', AFT='fuel.main1AftPump';
 const nonnative=Object.freeze({
  'qrh06-fuel-filter-bypass':'No qualified engine fuel-filter differential pressure and bypass-valve model. The ECU oil filter model is not a substitute.',
  'qrh06-fuel-leak-engine':'No qualified engine fuel-line leak or matching isolation path. The tank leak owner does not represent an engine leak.',
  'qrh06-fuel-quantity-indication-inoperative':'No qualified fuel quantity channel failure adapter. The physical tank mass must remain intact.',
  'qrh06-fuel-temperature-low':'The ECU supports a temperature input only; no verified gradual cooling or downstream fuel-flow model is attached to this exercise.',
  'qrh06-inadvertent-transfer-of-fuel-into-center-tank':'No verified inbound transfer into the center tank. The normal scavenge path moves fuel in the opposite direction.'
 });
 const word=Object.freeze({
  [PUMP]:'ATA 28 · Main tank No. 1 forward boost pump. With the switch still ON and the pump supplied, the trained failure removes the forward pressure source. The aft pump can maintain engine fuel feed; the LOW PRESSURE light follows modeled pressure state.',
  [XFEED]:'ATA 28 · Crossfeed valve actuator stuck CLOSED. The valve is physically closed and the opposite-tank fuel path stays isolated. This is latent until the crew selects OPEN; the valve then remains closed and the disagreement light follows the owner.'
 });
 const supports=id=>id===PUMP||id===XFEED||Object.hasOwn(nonnative,id);
 function capability(w,subject){
  const id=typeof subject==='string'?subject:subject?.id;
  if(Object.hasOwn(nonnative,id))return {kind:'INSTRUCTOR_ONLY',reason:nonnative[id]};
  if(!supports(id))return null;
  const owner=w?.B737ISNCockpitV1;
  if(typeof owner?.getECUState!=='function'||typeof owner?.fuelTrainerAction!=='function')return {kind:'OWNER_NOT_READY',reason:'The live ATA 28 fuel owner is not ready.'};
  const command=id===PUMP?{type:'PUMP_FAILURE',id:FORWARD,active:true}:{type:'CROSSFEED_FAILURE',active:true};
  const pumpOn=p=>p?.commandedOn===true&&p.operating===true&&p.failed===false&&p.lowPressure===false;
  function observe(){
   const ecu=owner.getECUState(),system=ecu?.fuel?.system,engines=ecu?.engines;
   return {forward:system?.pumps?.[FORWARD],aft:system?.pumps?.[AFT],valve:system?.valves?.crossfeed,
    physicalCrossfeed:ecu?.fuel?.crossfeed,engine1Feed:engines?.engine1?.fuelPath,engine2Feed:engines?.engine2?.fuelPath,
    scavenge:system?.scavenge,source:system?.source};
  }
  function get(){
   const s=observe();if(s.source!=='SAME_ISN09_12_FUEL_LEDGER')return undefined;
   if(id===PUMP){
    if(!pumpOn(s.aft)||s.engine1Feed?.available!==true||s.engine2Feed?.available!==true)return undefined;
    if(pumpOn(s.forward))return false;
    if(s.forward?.failed===true&&s.forward.commandedOn===true&&s.forward.operating===false&&s.forward.lowPressure===true)return true;
    return undefined;
   }
   const v=s.valve;if(v?.position!=='CLOSED'||s.physicalCrossfeed!=='CLOSED')return undefined;
   if(v.failed===false&&v.command==='CLOSED'&&v.remainingMs===0)return false;
   if(v.failed===true&&(v.command==='CLOSED'||v.command==='OPEN'))return true;
  }
  function set(){if(get()!==false)return {accepted:false};return owner.fuelTrainerAction({...command,instructor:true});}
  return {kind:'NATIVE',get,set,observe,describe:word[id],latent:id===XFEED};
 }
 return Object.freeze({supports,capability});
});
