(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.B737QRHElectricalFaults=api;})(typeof globalThis==='undefined'?this:globalThis,function(){
 'use strict';
 const plans=Object.freeze({
  'qrh06-bus-off':{ids:['GEN1_FAILED'],verify:(a)=>a.source[1]===null&&a.source[2]==='GEN2'&&a.bus.generator1===false&&a.bus.main1===false&&a.bus.transfer1===true&&a.feed.transferSource[1]==='GENERATOR_BUS_2'&&a.lamps.busOff1===true&&a.lamps.transferBusOff1===false},
  'qrh06-loss-of-both-engine-driven-generators':{ids:['GEN1_FAILED','GEN2_FAILED'],verify:(a)=>[1,2].every(i=>a.source[i]===null&&a.bus['generator'+i]===false&&a.bus['transfer'+i]===false)&&a.bus.acStandby===true&&a.bus.dcStandby===true&&a.feed.standbyFeed==='BATTERY_AUTO_AIR'}
 });
 function supports(id){return Object.hasOwn(plans,id);}
 function capability(w,item){
  const k=item?.id||item;if(!supports(k))return null;
  const p=plans[k],o=w.B737ISNCockpitV1,core=w.B737ElectricalV7;
  if(!o?.getElectricalState||!o?.instructor||!core?.evaluate)return {kind:'OWNER_NOT_READY',reason:'The actual electrical distribution owner is unavailable.'};
  function get(){
   const s=o.getElectricalState();if(!s||s.config?.onGround!==false||s.config?.engine1Running!==true||s.config?.engine2Running!==true)return null;
   const a=core.evaluate(s);
   if(p.ids.every(id=>s.faults?.[id]===false)){
    if(a.source[1]!=='GEN1'||a.source[2]!=='GEN2'||s.config.busTransferAuto!==true||p.ids.length===2&&(s.config.standbySelector!=='AUTO'||s.config.batterySwitch!==true||a.feed.batteryAvailable!==true||s.faults.STATIC_INVERTER_FAILED!==false))return null;
    return false;
   }
   return p.ids.every(id=>s.faults?.[id]===true)&&p.verify(a) ? true : null;
  }
  function command(id,active){return o.instructor({type:'ELECTRICAL',action:{type:'FAULT',id,active,instructor:true}});}
  function set(){
   if(get()!==false)return {accepted:false};
   const touched=[];try{
    for(const id of p.ids){touched.push(id);const r=command(id,true);if(r?.accepted===false||o.getElectricalState()?.faults?.[id]!==true)throw Error('Generator failed to transition.');}
    if(get()!==true)throw Error('Electrical distribution did not match the fault.');
    return {accepted:true};
   }catch(error){for(const id of touched.reverse())if(o.getElectricalState()?.faults?.[id]===true)command(id,false);return {accepted:false,reason:error.message};}
  }
  return {kind:'NATIVE',get,set};
 }
 return Object.freeze({supports,capability});
});
