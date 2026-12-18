/* Keep the original action nodes and their cockpit event handlers. */
(function(doc){
 'use strict';
 const selector='#procedureTrainerOpen,[data-procedure-open],#aircraftSettingsOpen,#inspectorToggle,[data-crew-open]';
 function dockFlightControls(){
  const controls=doc.getElementById('cockpitSimControls'), rates=doc.getElementById('cockpitSimRates'), scene=doc.getElementById('scene');
  if(!controls||!rates)return;
  const buttons=[...rates.querySelectorAll('button[data-flight-rate]')];
  const restriction=doc.getElementById('cockpitSimRateRestriction');
  const normalRate=doc.getElementById('cockpitSimNormalRate');
  let observer;
  function refreshRates(){
   const owner=window.B737UnifiedFlightScenarioV1;
   const ready=typeof owner?.setRate==='function'&&typeof owner?.getRate==='function';
   const available=ready&&(typeof owner.canSetRate!=='function'||owner.canSetRate()===true);
   const rate=ready?owner.getRate():1;
   const normalLabel=rate===1?'1×':'';
   if(normalRate&&normalRate.textContent!==normalLabel)normalRate.textContent=normalLabel;
   const reason=available?'':ready?'Simulation speed can be changed only in an active solo flight.':'Simulation speed control is unavailable.';
   if(restriction&&restriction.textContent!==reason)restriction.textContent=reason;
   if(reason){
    rates.title=reason;
    rates.setAttribute('aria-describedby','cockpitSimRateRestriction');
   }else{
    rates.removeAttribute('title');
    rates.removeAttribute('aria-describedby');
   }
   for(const button of buttons){
    if(button.disabled===available)button.disabled=!available;
    if(reason)button.title=reason;else button.removeAttribute('title');
    const selected=String(rate===Number(button.dataset.flightRate));
    if(button.getAttribute('aria-pressed')!==selected)button.setAttribute('aria-pressed',selected);
   }
  }
  function dock(){
   const toggle=doc.getElementById('flightScenarioSceneToggle');
   if(!toggle)return false;
   // Move the existing node, so its original scenario listener and
   // crew/START/PAUSE interlocks remain the sole authority.
   if(toggle.parentElement!==controls)controls.insertBefore(toggle,rates);
   observer?.disconnect();
   refreshRates();
   return true;
  }
  if(!dock()&&scene){
   observer=new MutationObserver(dock);
   observer.observe(scene,{childList:true});
  }
  rates.addEventListener('click',event=>{
   const button=event.target.closest('button[data-flight-rate]');
   if(!button||button.disabled)return;
   const owner=window.B737UnifiedFlightScenarioV1;
   if(typeof owner?.canSetRate==='function'&&owner.canSetRate()!==true){refreshRates();return;}
   const requested=Number(button.dataset.flightRate);
   try{owner?.setRate?.(owner.getRate()===requested?1:requested);}
   catch(error){console.warn('Simulation speed was not changed:',error);}
   finally{refreshRates();}
  });
  window.addEventListener('b737:simulation-rate',refreshRates);
  window.addEventListener('b737:flight-scenario-loaded',refreshRates);
  window.addEventListener('b737:flight-scenario-stopped',refreshRates);
  window.addEventListener('b737:crew-enter',refreshRates);
  refreshRates();
 }
 function start(){
  const header=doc.querySelector('body > header.unified-minimal-header .header-settings');
  if(!header)return;
  dockFlightControls();
  function dock(){
   const palette=doc.getElementById('workspaceLabsMenu');
   if(!palette)return false;
   let area=doc.getElementById('workspaceCockpitActions');
   if(!area){
    area=doc.createElement('section');area.id='workspaceCockpitActions';area.setAttribute('aria-label','Cockpit tools');
    const title=doc.createElement('strong');title.textContent='COCKPIT TOOLS';area.append(title);
    const top=palette.querySelector('.workspace-lab-top');if(top)top.after(area);else palette.prepend(area);
    const hide=()=>{palette.hidden=true;doc.getElementById('workspaceLabsToggle')?.setAttribute('aria-expanded','false');};
    const dialogs=['procedureTrainerDialog','aircraftSettingsDialog','crewRoomDialog','peerRoomDialog'];
    new MutationObserver(records=>{if(records.some(r=>r.target.open&&dialogs.includes(r.target.id)))hide();})
     .observe(doc.body,{subtree:true,attributes:true,attributeFilter:['open']});
    area.addEventListener('click',event=>{if(event.target.closest('#inspectorToggle'))hide();});
   }
   for(const node of [...header.children].filter(n=>n.matches(selector))){
    area.append(node);node.hidden=false;node.removeAttribute('data-header-hidden');
    node.style.removeProperty('display');node.style.removeProperty('order');
    node.removeAttribute('aria-hidden');node.removeAttribute('tabindex');
   }
   return true;
  }
  if(!dock()){
   const ready=new MutationObserver(()=>{if(dock())ready.disconnect();});
   ready.observe(doc.body,{childList:true});
  }
  new MutationObserver(dock).observe(header,{childList:true});
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(document);
