'use strict';
// Only observer pressure / hidden inspector drawing. Positions, hit targets,
// histories, warnings, control events, and frozen cockpit assets stay unchanged.
const panel='panel-mosaic-lab/cockpit/desktop-bundle-5db4117e839416ef.js';
const gear='panel-mosaic-lab/cockpit/landing-gear-unified-v1.js';
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Missing steady structural paint: '+a.slice(0,100));return s.replace(a,()=>b);}
function patchPanel(s){
 return replace(s,'    observer=new win.MutationObserver(queue);\n    observer.observe(native,{childList:true,subtree:true});',
 `    observer=new win.MutationObserver(records=>{
     // Text replaced by instruments isn't a new mounting socket. Only the
     // native panel, lamp registry, or a newly mounted guard can change ownership.
     const selectors='.cockpit-light[data-cockpit-light],[data-guard-id],.owner18-guard-control';
     if(records.some(record=>{
      const nodes=[...record.addedNodes,...record.removedNodes];
      return nodes.some(n=>n.nodeType===1&&(record.target===native||
       n.matches?.(selectors)||n.querySelector?.(selectors)));
     }))queue();
    });
    observer.observe(native,{childList:true,subtree:true});`);
}
function patchGear(s){
 s=replace(s,"    if(detailPanel){drawGear();const h=detail.hydraulic;", "    if(detailPanel&&doc.body.classList.contains('side-open')){drawGear();const h=detail.hydraulic;");
 return replace(s,"      inspector.append(panel);detailPanel=panel;for(const el",`      inspector.append(panel);detailPanel=panel;
      doc.getElementById('inspectorToggle')?.addEventListener('click',()=>root.requestAnimationFrame(()=>publish()));
      for(const el`);
}
function install(bytes){
 for(const [name,update] of [[panel,patchPanel],[gear,patchGear]]){
  const next=update(String(bytes.get(name)));new Function(next);bytes.set(name,Buffer.from(next));
 }
}
module.exports={install,patchPanel,patchGear};
