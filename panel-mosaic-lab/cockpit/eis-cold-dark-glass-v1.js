/* Keep passive EIS face/scale artwork visible; blank emitted light only. */
(function(){'use strict';
 const ID='eisColdDarkGlassV1';
 const feeds=['battery','dcStandby','transfer1','transfer2'];
 let piece=null,last=true;
 function refresh(){
  piece=document.querySelector('#region-main .texture-piece[data-piece="engine"]');
  if(!piece)return false;
  const state=window.B737ISNCockpitV1?.getState?.()?.state?.electrical?.bus;
  const off=!state||!feeds.some(id=>state[id]===true);
  last=off;
  piece.dataset.eisUnpowered=String(off);
  // Hydraulic EIS markers are not covered by the ATA77 readout backend.
  // Use the existing transfer-bus model as a trainer approximation.
  for(const side of [1,2])piece.dataset['eisHyd'+side]=String(state?.['transfer'+side]!==true);
  if(!document.getElementById(ID)){
   const style=document.createElement('style');style.id=ID;
   style.textContent='[data-eis-unpowered="true"] .isn-engine-gauges,[data-eis-unpowered="true"] [data-eis-readout]{visibility:hidden!important}'+
    '[data-eis-hyd1="true"] [data-gauge="hydPressure_1"],[data-eis-hyd2="true"] [data-gauge="hydPressure_2"]{visibility:hidden!important}';
   document.head.append(style);
  }
  return true;
 }
 for(const event of ['b737:cockpit-mounted','b737:electrical-network','b737:electrical-v7-state','b737:unified-ecu-observation','b737:electrical-owner-ready','b737:bus-consumer-snapshot'])window.addEventListener(event,refresh);
 document.addEventListener('DOMContentLoaded',refresh,{once:true});
 if(document.readyState!=='loading')refresh();
 window.B737EISColdDarkGlassV1=Object.freeze({refresh,snapshot:()=>({mounted:!!piece?.isConnected,unpowered:last,faces:0})});
})();
