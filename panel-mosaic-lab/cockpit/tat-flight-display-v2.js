/* FCOM SHI 7.10.9 / 10.20.5, Unified trainer. Render the TAT output
 * from the shared air-data network, not the probe-heater circuit or an
 * independent atmosphere. Photo apertures are independent of zoom/layout. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root?.document)api.install(root);
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const AC=['main1','main2','transfer1','transfer2'];
 const HOST={EIS:'#region-main .texture-piece[data-piece="engine"]',CONVENTIONAL:'#fo-owner-panel-v1'};
 function read(record,bus){
  const n=record?.value?.tatC;
  if(!AC.some(key=>bus?.[key]===true)||record?.quality!=='VALID'||!Number.isFinite(n)||n< -100||n>100)return null;
  const rounded=Math.round(Math.abs(n));
  return (n<0&&rounded!==0?'−':'+')+rounded;
 }
 function install(win){
  if(win.B737UnifiedTATDisplayV2)return win.B737UnifiedTATDisplayV2;
  const doc=win.document;
  let output=null,observer=null,queued=false,updated=null;
  function paint(){
   queued=false;
   const mode=doc.documentElement.dataset.engineIndication==='CONVENTIONAL'?'CONVENTIONAL':'EIS';
   const host=doc.querySelector(HOST[mode]);
   if(!host){
    if(output)output.hidden=true;
    const native=doc.querySelector('#region-main .region-native');
    if(native&&!observer&&win.MutationObserver){
     observer=new win.MutationObserver(()=>{if(doc.querySelector(HOST[mode]))schedule();});
     observer.observe(native,{childList:true});
    }
    return;
   }
   observer?.disconnect();observer=null;
   if(!output){
    output=doc.createElement('output');
    output.id='unifiedTatFlightDisplay';
    output.className='unified-tat-eis unified-tat-v2';
    output.setAttribute('aria-label','Total air temperature, degrees Celsius');
   }
   if(output.parentElement!==host)host.append(output);
   const record=win.B737UnifiedAvionicsNetworkV1?.getSignal?.('environment.tat');
   const bus=win.B737ISNCockpitV1?.getState?.()?.state?.electrical?.bus;
   const value=read(record,bus),source=value?String(record.value.source??record.origin??''):null;
   if(output.hidden!==!value)output.hidden=!value;
   if(output.textContent!==(value??''))output.textContent=value??'';
   if(output.dataset.source!==(source??''))output.dataset.source=source??'';
   if(output.title!==(source?'TAT · '+source:''))output.title=source?'TAT · '+source:'';
   updated={mode,value,source};
  }
  function schedule(){if(!queued){queued=true;win.requestAnimationFrame(paint);}}
  for(const name of ['b737:cockpit-mounted','b737:engine-indication-view','b737:aircraft-profile-change',
    'b737:electrical-network','b737:electrical-v7-state','b737:bus-consumer-snapshot']){
   win.addEventListener(name,schedule);
  }
  win.addEventListener('b737:avionics-data',e=>{
   if(['environment.tat','electrical.buses'].includes(e.detail?.topic))schedule();
  });
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
  win.B737UnifiedTATDisplayV2=Object.freeze({getState:()=>updated?{...updated}:null,update:schedule});
  return win.B737UnifiedTATDisplayV2;
 }
 return Object.freeze({read,install});
});
