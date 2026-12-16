/* Keep the original action nodes and their cockpit event handlers. */
(function(doc){
 'use strict';
 const selector='#procedureTrainerOpen,[data-procedure-open],#aircraftSettingsOpen,#inspectorToggle,[data-crew-open]';
 function start(){
  const header=doc.querySelector('body > header.unified-minimal-header .header-settings');
  if(!header)return;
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
