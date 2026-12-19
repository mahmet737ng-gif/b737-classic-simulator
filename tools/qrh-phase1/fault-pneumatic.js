(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(root)root.B737QRHPneumaticFaults=api;})(typeof globalThis==='undefined'?null:globalThis,function(){
'use strict';
const A='B737-300-500', B='B737-400';
const packEffects='Left pack trips and stops; right pack retains supply and the engine bleed valves do not close.';
const cases=Object.freeze({
 'bleed-trip-off':['BLEED',null,'bleed1Overlimit','bleedTrip1','Engine 1 bleed overlimit protection / pressure-regulating shutoff valve','Engine 1 bleed valve shuts; on the isolated manifold the left duct loses supply and the left pack stops. The right pack remains available.'],
 'pack-trip-off-300-500':['PACK',A,'packLOverheat','packTripL','Left air-conditioning pack overheat protection',packEffects+' Left mix valve commands full cold.'],
 'pack-737-400':['PACK',B,'packLOverheat','packTripL','Left air-conditioning pack overheat protection',packEffects+' Left pack flow-control valve closes.'],
 'duct-overheat':['DUCT',A,'ductLOverheat','ductOverheatL','Left air-conditioning duct overheat protection / mix valve','Left mix valve commands full cold. The pack remains on and engine bleed supply is not shut off.'],
 'zone-temp-737-400':['ZONE',B,'zoneFwdOverheat',null,'Forward cabin trim-air zone overheat protection','Forward trim-air modulating valve closes; control-cabin and aft trim-air valves and the two packs are not tripped.'],
 'wing-body-overheat-300-500':['UNMODELED',A,null,null,'Left wing/body bleed duct leak','Leak flow and its downstream thermal/load effects are not modeled; a detector light alone is not a qualified fault.'],
 'wing-body-overheat-737-400':['UNMODELED',B,null,null,'Left wing/body bleed duct leak','Leak flow and its downstream thermal/load effects are not modeled; a detector light alone is not a qualified fault.']
});
const find=id=>typeof id==='string'&&id.startsWith('qrh06-')&&Object.hasOwn(cases,id.slice(6))?cases[id.slice(6)]:null;
const supports=id=>!!find(id);
function capability(w,subject){
 const spec=find(typeof subject==='string'?subject:subject?.id);if(!spec)return null;
 const [type,family,key,lampKey,component,effects]=spec;
 const describe={component,effects,limits:'Discrete system model; duct pressure, temperatures and cabin-pressure transient are not asserted by this adapter.'};
 if(type==='UNMODELED')return {kind:'INSTRUCTOR_ONLY',reason:effects,describe};
 const owner=w?.B737ISNCockpitV1;
 if(!owner||!['getPneumaticState','getPneumaticOutput','getPressurizationAir','sendPneumatic'].every(k=>typeof owner[k]==='function'))
  return {kind:'OWNER_NOT_READY',reason:'The shared pneumatic system is not ready.',describe};
 const installed=owner.getPneumaticState()?.controls?.aircraftFamily;
 if(family&&installed&&installed!==family)return {kind:'WRONG_FAMILY',reason:'The pneumatic installation does not match this QRH case.',describe};
 let initiated=false;
 function get(){
  const raw=owner.getPneumaticState(),o=owner.getPneumaticOutput(),air=owner.getPressurizationAir();
  if(!raw?.inputs||!o?.bleed||!o?.duct?.L||!o?.pack?.L||!o?.pack?.R||!air||![A,B].includes(raw.controls?.aircraftFamily)||family&&raw.controls.aircraftFamily!==family)return undefined;
  const {bleed:b,duct:d,pack:p}=o,i=raw.inputs,z=o.zoneTemp400;
  const lamp=type==='ZONE'?z?.FWD?.immediate:o.lamps?.[lampKey],event=i[key];
  const supply=air.packConditionedAirAvailable===true, flows=supply&&p.L.operational===true&&p.R.operational===true;
  const bleeds=b.engine1ValveOpen===true&&b.engine2ValveOpen===true;
  const unrelated=o.lamps?.packTripR===false&&o.lamps?.bleedTrip2===false;
  if(!initiated&&(event===true||lamp===true))return true;
  if(event===false&&lamp===false){
   const start={BLEED:bleeds&&b.isolationOpen===false&&b.apuBleedValveOpen===false&&d.L.engineSource===true,PACK:bleeds&&d.L.anySupply===true,
    DUCT:bleeds&&p.L.mixValveCommand==='TEMP_SELECTOR',ZONE:z?.FWD?.trimValveClosed===false&&z?.CONT?.trimValveClosed===false&&z?.AFT?.trimValveClosed===false};
   return flows&&unrelated&&start[type]?false:undefined;
  }
  if(!(event===true&&lamp===true&&unrelated))return undefined;
  const lostLeft=p.L.operational===false&&p.L.flow==='OFF';
  const rightSurvives=p.R.operational===true&&supply&&p.R.flow===((p.R.selectedMode==='HIGH'||i.onGround===false&&i.flapsUp===true)?'HIGH':'NORMAL');
  const checked={
   BLEED:b.engine1ValveOpen===false&&b.engine2ValveOpen===true&&b.isolationOpen===false&&d.L.engineSource===false&&d.L.anySupply===false&&lostLeft&&rightSurvives,
   PACK:bleeds&&d.L.anySupply===true&&p.L.tripOff===true&&lostLeft&&rightSurvives&&(family===B?o.pack400?.L?.valveClosed===true:p.L.mixValveCommand==='FULL_COLD'),
   DUCT:bleeds&&flows&&p.L.tripOff===false&&p.L.ductOverheat===true&&p.L.mixValveCommand==='FULL_COLD',
   ZONE:flows&&z?.FWD?.trimValveClosed===true&&z?.CONT?.trimValveClosed===false&&z?.AFT?.trimValveClosed===false};
  return checked[type]?true:undefined;
 }
 function set(){if(get()!==false)return {accepted:false};initiated=true;return owner.sendPneumatic({type:'SENSOR',key,value:true});}
 return {kind:'NATIVE',get,set,describe};
}
return Object.freeze({supports,capability});
});
