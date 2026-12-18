'use strict';
// Hot, read-only instrument consumers do not need mutable diagnostic copies.
const base='panel-mosaic-lab/cockpit/';
const ehsi=base+'desktop-bundle-e95cafe23edf160f.js';
const avionics=base+'desktop-bundle-3aa8890257a17c94.js';
function once(source,from,to) {
 if(source.split(from).length!==2)throw Error('Steady display marker drift: '+from.slice(0,100));
 return source.replace(from,()=>to);
}
function patchEhsi(source) {
 return once(source,
  '   const snapshot=win.B737UnifiedAvionicsNetworkV1?.getSnapshot?.();\n   trackExpiry(snapshot);',
  '   const network=win.B737UnifiedAvionicsNetworkV1;\n   const snapshot=network?.getDisplaySnapshot?.()??network?.getSnapshot?.();\n   trackExpiry(snapshot);');
}
function patchAvionics(source) {
 const from='  electrical:()=>root.B737ISNCockpitV1?.getState?.()?.state?.electrical,';
 const to='  electrical:()=>root.B737ISNCockpitV1?.getLiveElectrical?.()??root.B737ISNCockpitV1?.getState?.()?.state?.electrical,';
 if(!source.includes(from)&&source.split(to).length===2)return source; // canonical owner already installed
 return once(source,from,to);
}
function install(bytes) {
 for(const [file,apply] of [[ehsi,patchEhsi],[avionics,patchAvionics]]){
  if(!bytes.has(file))throw Error('Missing steady display owner '+file);
  const out=apply(String(bytes.get(file)));new Function(out);bytes.set(file,Buffer.from(out));
 }
}
module.exports={install,patchEhsi,patchAvionics,ehsi,avionics};
