'use strict';
// Patch the two pinned Pages owners with the same marked source as standalone.
const fs=require('node:fs'),path=require('node:path');
const coreBundle='panel-mosaic-lab/cockpit/desktop-bundle-e4da0a11b25f3c4b.js';
const panelBundle='engine/afds/desktop-bundle-041e2850eaa0172a.js';
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('18.5K QRH AEO marker mismatch: '+a);
 return s.replace(a,()=>b);
}
function chunk(src,description){
 const begin=' // BEGIN '+description,end=' // END '+description;
 const i=src.indexOf(begin),j=src.indexOf(end);
 if(i<0||j<=i||src.split(begin).length!==2||src.split(end).length!==2)throw Error('18.5K QRH source drift: '+description);
 return src.slice(i,src.indexOf('\n',j)+1);
}
function install({bytes,root=path.join(__dirname,'../..')}){
 const core=fs.readFileSync(path.join(root,'engine/flight/flight-scenario-core-v1.js'),'utf8');
 const panel=fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/flight-scenario-panel-v1.js'),'utf8');
 let s=String(bytes.get(coreBundle));
 s=once(s,' const AIRPORTS=Object.freeze({',chunk(core,'737-500/18.5K QRH AEO ENERGY ANCHOR')+' const AIRPORTS=Object.freeze({');
 s=once(s,'  const excess=thrust-drag;',chunk(core,'737-500/18.5K AEO PLANT HOOK')+'  const excess=thrust-drag;');
 s=once(s,'qrhCalibration:qrhReference,qrhThrustScale:qrhScale,','qrhCalibration:qrhReference,qrhThrustScale:qrhScale,aeoClimbCalibration:climb185,');
 new Function(s);bytes.set(coreBundle,Buffer.from(s));
 s=String(bytes.get(panelBundle));
 const adc=' function sendAvionics(){';
 s=once(s,adc,chunk(panel,'737-500/18.5K SIMULATED ADC ATMOSPHERE')+adc);
 const call='const air=scenarioAdcAirData(state.iasKt,state.altitudeFt,state.oatC);';
 s=once(s,call,'const air=scenarioAdcAirData(state.iasKt,state.altitudeFt,climb185Sat(state)??state.oatC);');
 const m='  const eo=win.B737QrhOeiV1,side=';
 s=once(s,m,chunk(panel,'SELECTED TRAINING ENGINE INSTALLATION')+m);
 new Function(s);bytes.set(panelBundle,Buffer.from(s));
}
module.exports={install,coreBundle,panelBundle};
