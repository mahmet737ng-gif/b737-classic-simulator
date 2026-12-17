'use strict';
const vm=require('node:vm');
const sourcePath='panel-mosaic-lab/cockpit/instrument-lab/unified.js';
const bundlePrefix='/* ./instrument-lab/unified.js?';
const headerEnd=' */\ntry{\n',footer='\n}catch(error){queueMicrotask(()=>{throw error});}';
function replaceOnce(s,a,b){
 if(s.indexOf(a)<0||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Missing/ambiguous pinned analog airspeed anchor: '+a);
 return s.replace(a,b);
}
function adapt(source){
 // Preserve the rest of the pinned photo-instrument owner verbatim,
 // including runtime reset, electrical power, and aligned photo geometry.
 source=replaceOnce(source,"const fmc=snapshot?.['fmc.computed']?.value;","const fmc=snapshot?.['fmc.computed']?.value;\n      const vnavTarget=window.B737ClassicSpeedTapeEngineV1?.vnavCommandCasKt(\n        window.B737McpAFDSBridgeV1?.getOutput?.())??null;");
 source=replaceOnce(source,'const selectedCas=mcp?.powered===true','const selectedCas=vnavTarget??(mcp?.powered===true');
 source=replaceOnce(source,"mcp.speedDisplayMode==='IAS'?mcp.selectedSpeedKt:null):null;","mcp.speedDisplayMode==='IAS'?mcp.selectedSpeedKt:null):null);");
 return replaceOnce(source,'orangeBugs:Number.isFinite(selectedCas)?','orangeBugs:Number.isFinite(selectedCas)&&(vnavTarget===null||asiPowered)?');
}
function install(bytes){
 let owners=0;
 for(const [name,body] of bytes){
  if(name===sourcePath){
   const canonical=String(body);
   const source=canonical.includes('const selectedCas=vnavTarget??(')?canonical:adapt(canonical);
   new vm.Script(source,{filename:name});
   bytes.set(name,Buffer.from(source));owners++;continue;
  }
  if(!/desktop-bundle-[a-f0-9]+\.js$/.test(name))continue;
  const text=String(body),i=text.indexOf(bundlePrefix);
  if(i<0)continue;
  if(text.indexOf(bundlePrefix,i+bundlePrefix.length)>=0)throw Error('Duplicate analog airspeed owner in '+name);
  const marker=text.indexOf(headerEnd,i);
  if(marker<0)throw Error('Missing analog instrument header in '+name);
  const start=marker+headerEnd.length,end=text.indexOf(footer,start);
  if(end<0)throw Error('Missing analog instrument footer in '+name);
  const source=adapt(text.slice(start,end));new vm.Script(source,{filename:sourcePath});
  bytes.set(name,Buffer.from(text.slice(0,start)+source+text.slice(end)));owners++;
 }
 if(!owners)throw Error('No analog airspeed display owner in pinned Unified runtime');
}
module.exports={install,adapt,sourcePath};
