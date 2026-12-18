/* Right CDU electrical training gate. MRG p.183 names Electronic Bus 1 AC
 * but does not verify its EP-FSI feeder wiring. The live trainer's generator
 * proxy is not proof of CDU loss when Electrical V7 confirms AUTO transfer
 * (FCOM 6.20.4). This exception affects only the right CDU: no new bus, no
 * fictitious sensor power and no changes to the FMC/route or CAPT CDU. */
(function(win){'use strict';
 function resolveAvailability({received,hasObservation=false,directCut=false,breakerOpen=false,automaticTransfer=false,generator1}={}){
  if(directCut)return {loss:true,reason:'ELECTRONIC_BUS_1_INTERRUPTED'};
  if(breakerOpen)return {loss:true,reason:'CDU_FO_BREAKER_OPEN'};
  if(received==='NOT_INSTALLED')return {loss:true,reason:'CDU_NOT_INSTALLED'};
  if(automaticTransfer)return {loss:false,reason:'AUTO_TRANSFER_AVAILABLE'};
  if(received==='OFF'||!hasObservation&&generator1===false)
   return {loss:true,reason:'NO_TRAINER_FEED'};
  return {loss:false,reason:'NO_CONFIRMED_LOSS'};
 }
 if(typeof module==='object'&&module.exports)module.exports={resolveAvailability};
 if(!win)return;
 const API=()=>win.B737UnifiedBusFailureInjectionV1?.live;
 let receivedState=null,eventRegistered=false,ownedOff=false,current={loss:false,reason:'NOT_OBSERVED'};
 function receiveElectricalAvailability(state){
  if(!['NORMAL','OFF','UNKNOWN','DEGRADED','NOT_INSTALLED'].includes(state))return false;
  const changed=!eventRegistered||state!==receivedState;
  eventRegistered=true;receivedState=state;refresh();return changed;
 }
 function refresh(){
  const frame=win.document?.getElementById('cduFrameFO');
  if(!frame)return;
  const aperture=frame.closest?.('.cdu-frame-window')||frame.parentElement;
  const station=frame.closest?.('.cdu-station');
  if(!aperture||!station)return;
  const owner=win.B737ISNCockpitV1,live=win.B737UnifiedBusConsumerLiveV1;
  const ep=live?.getBus?.('electronic1','115VAC'),tp=live?.getBus?.('transfer1','115VAC');
  const scenario=API()?.get(),cuts=scenario?.active===true?scenario.offBusKeys??[]:[];
  let electrical=null;
  try{
   const source=owner?.getElectricalState?.();
   if(source?.schema==='b737-electrical/7'&&win.B737ElectricalV7?.evaluate)
    electrical=win.B737ElectricalV7.evaluate(source);
   else electrical=owner?.getState?.()?.state?.electrical;
  }catch(_){}
  const b=electrical?.bus,transfer=electrical?.feed?.transferSource?.[1];
  const automaticTransfer=b?.generator1===false&&b?.transfer1===true&&
   transfer==='GENERATOR_BUS_2'&&tp?.powered!==false&&!cuts.includes('transfer1@115VAC');
  const directCut=cuts.includes('electronic1@115VAC')||ep?.basis==='INJECTED_BUS_FAILURE_TRAINING';
  const breakerOpen=win.B737UnifiedCB?.available?.('fmc.CDU_FO')===false;
  current=resolveAvailability({received:receivedState,hasObservation:eventRegistered,
   directCut,breakerOpen,automaticTransfer,generator1:cuts.length?b?.generator1:undefined});
  station.dataset.busInjectionPower=current.loss?'OFF':'UNINJECTED';
  station.dataset.cduElectricalReason=current.reason;
  // A true feed outage blocks the iframe and blanks only its CRT, not the
  // original physical faceplate. An available alternate is a training
  // proxy, so do not mark it as a verified installation-specific feed.
  aperture.style.removeProperty('filter');
  const pointer=current.loss?'none':'';
  if(aperture.style.pointerEvents!==pointer)aperture.style.pointerEvents=pointer;
  const status=win.document.getElementById('cduStatus');
  if(status){
   status.dataset.injectedPower=String(current.loss);
   status.title=current.loss?'FO CDU unavailable: '+current.reason:'';
  }
  const fmc=win.B737FmcSystemsBridgeV1;
  if(typeof fmc?.setVerifiedFeed==='function'&&ownedOff!==current.loss){
   ownedOff=current.loss;
   fmc.setVerifiedFeed('CDU_FO',ownedOff?'ABSENT':'UNKNOWN');
  }
 }
 for(const e of ['b737:bus-failure-injection-changed','b737:electrical-owner-ready',
  'b737:cockpit-mounted','b737:electrical-v7-state','b737:electrical-network','b737:cb-state-change'])
  win.addEventListener(e,refresh);
 if(win.document.readyState==='loading')win.document.addEventListener('DOMContentLoaded',refresh,{once:true});
 else refresh();
 win.B737UnifiedCduBusFailureGateV1=Object.freeze({refresh,receiveElectricalAvailability,
  powered:()=>!current.loss,getState:()=>({...current})});
})(typeof window==='undefined'?null:window);
