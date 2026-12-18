'use strict';
// Narrow seams on owners not entirely replaced by the canonical AFDS install.
const fs=require('node:fs'),path=require('node:path');
const flightBundle='engine/afds/desktop-bundle-041e2850eaa0172a.js';
const tcasBundle='engine/instruments/desktop-bundle-3c2a43159f0a9d87.js';
const tcasPath='panel-mosaic-lab/cockpit/tcas-training-unified-v1.js';
function once(s,a,b){if(s.split(a).length!==2)throw Error('Steady runtime marker '+a.slice(0,100));return s.replace(a,()=>b);}
function patchFlightFrame(s,canonical){
 const key='  win.dispatchEvent(new CustomEvent(\'b737:simulator-telemetry\',{detail:sample}));';
 const original=s.match(/  win\.dispatchEvent\(new CustomEvent\('b737:simulator-telemetry',\{detail:sample\}\)\);[\s\S]*?\n  sendAvionics\(\);/)?.[0];
 const updated=canonical.match(/  const emit=\(\)=>\{\n   win\.dispatchEvent\(new CustomEvent\('b737:simulator-telemetry',\{detail:sample\}\)\);[\s\S]*?\n  if\(n\?\.batchFlightTelemetry\)n\.batchFlightTelemetry\(emit\);else emit\(\);/)?.[0];
 if(!original||!updated||s.split(key).length!==2)throw Error('Missing isolated flight telemetry burst');
 const out=once(s,original,updated);new Function(out);return out;
}
function patchTcasReads(s,source){
 const old="  const snapshot=win.B737UnifiedAvionicsNetworkV1?.getSnapshot?.();\n  const signal=id=>snapshot?.[id]?.quality==='VALID';";
 const current=source.match(/  const network=win\.B737UnifiedAvionicsNetworkV1,view=network\?\.getSignalView;[\s\S]*?const signal=id=[^\n]*;/)?.[0];
 if(!current)throw Error('Missing canonical TCAS signal read view');
 s=once(s,old,current);
 for(const label of ['adc1','adc2','radioAlt'])s=once(s,label+':snapshot?signal',label+':haveSignals?signal');
 new Function(s);return s;
}
function install({bytes,root}){
 const canonical=fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/flight-scenario-panel-v1.js'),'utf8');
 bytes.set(flightBundle,Buffer.from(patchFlightFrame(String(bytes.get(flightBundle)),canonical)));
 require('./needle.cjs').install(bytes);
 require('./gauge.cjs').install(bytes);
 bytes.set(tcasBundle,Buffer.from(patchTcasReads(String(bytes.get(tcasBundle)),fs.readFileSync(path.join(root,tcasPath),'utf8'))));
}
module.exports={install,patchFlightFrame,patchTcasReads};
